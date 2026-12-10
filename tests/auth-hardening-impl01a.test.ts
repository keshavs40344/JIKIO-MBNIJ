import fs from "fs";
import path from "path";
import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../src/server/app.js";
import { FoundationRepository } from "../src/database/repository.js";
import { TokenService } from "../src/auth/token.service.js";
import { SessionManager } from "../src/auth/session-manager.js";
import { PasswordService } from "../src/auth/password.service.js";
import { SafeStorageService, LocalProtectedStorageProvider } from "../src/storage/storage.service.js";
import { AuditLogger } from "../src/audit/audit-logger.js";
import { MfaService } from "../src/auth/mfa.service.js";
import { UserRole, VerificationStatus } from "../src/types/auth.js";

describe("IMPL-01A Authentication Exposure Audit & Hardening", () => {
  let repo: FoundationRepository;
  let tokenService: TokenService;
  let sessionManager: SessionManager;
  let storageService: SafeStorageService;
  let auditLogger: AuditLogger;
  let app: any;

  beforeEach(() => {
    repo = new FoundationRepository();
    tokenService = new TokenService("test-jwt-secret-min-32-chars-impl01a-hardening", "15m");
    sessionManager = new SessionManager(repo);
    storageService = new SafeStorageService(new LocalProtectedStorageProvider());
    auditLogger = new AuditLogger(repo);

    app = createApp({
      repo,
      tokenService,
      sessionManager,
      storageService,
      auditLogger,
    });
  });

  it("rejects malformed administrative credentials without server errors", async () => {
    for (const payload of [
      { email: { invalid: true }, password: "test" },
      { email: "admin@example.com", password: 123 },
      { email: "", password: "" },
    ]) {
      const response = await request(app).post("/api/v1/auth/admin/login").send(payload);
      expect(response.status).toBe(401);
    }
  });

  it("rejects malformed customer registration and login inputs", async () => {
    const register = "/api/v1/auth/customer/register";
    const login = "/api/v1/auth/customer/login";
    expect((await request(app).post(register).send({ email: "invalid", password: "TestPassword123!" })).status).toBe(400);
    expect((await request(app).post(register).send({ email: "buyer@example.com", password: 12345678 })).status).toBe(400);
    expect((await request(app).post(login).send({ email: {}, password: "TestPassword123!" })).status).toBe(401);
    expect((await request(app).post(login).send({ email: "buyer@example.com", password: {} })).status).toBe(401);
  });

  it("normalizes customer email and stores a bcrypt hash rather than plaintext", async () => {
    const password = "CustomerTestPassword123!";
    const registered = await request(app).post("/api/v1/auth/customer/register").send({ email: "  Buyer@example.com  ", password });
    expect(registered.status).toBe(201);
    const user = await repo.findUserByEmail("buyer@example.com");
    expect(user).toBeTruthy();
    expect(user!.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(user!.passwordHash).not.toBe(password);
    expect(await PasswordService.verify(password, user!.passwordHash)).toBe(true);
    const loggedIn = await request(app).post("/api/v1/auth/customer/login").send({ email: " BUYER@example.com ", password });
    expect(loggedIn.status).toBe(200);
  });

  // --------------------------------------------------------------------------
  // 1. FRONTEND STATIC SECURITY REGRESSION
  // --------------------------------------------------------------------------
  it("contains zero hardcoded demo credentials, auto-logins, or MFA codes in public frontend files", () => {
    const publicDir = path.resolve(process.cwd(), "public");
    const appJs = fs.readFileSync(path.join(publicDir, "app.js"), "utf8");
    const indexHtml = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");

    const forbiddenPatterns = [
      /Pass2026/i,
      /SuperAdminPass/i,
      /WeaverPass/i,
      /PatronPass/i,
      /setupInitialPatronSession/,
      /@vespera\.local/i,
      /@banaras\.local/i,
      /patron@icm-madhubani\.local/i,
      /totpCode:\s*['"]123456['"]/,
      /icm_patron_token['"]?\s*,\s*state/,
    ];

    for (const pattern of forbiddenPatterns) {
      expect(appJs).not.toMatch(pattern);
      expect(indexHtml).not.toMatch(pattern);
    }

    // Explicit interactive auth gates & logout controls must exist
    expect(indexHtml).toContain('id="customer-auth-gate"');
    expect(indexHtml).toContain('id="seller-auth-gate"');
    expect(indexHtml).toContain('id="admin-auth-gate"');
    expect(appJs).toContain("function customerLogout");
    expect(appJs).toContain("function sellerLogout");
    expect(appJs).toContain("function adminLogout");
    expect(appJs).toContain("/api/v1/auth/seller/login");
  });

  // --------------------------------------------------------------------------
  // 2. CUSTOMER LOGIN ROLE SEPARATION
  // --------------------------------------------------------------------------
  it("blocks privileged/MFA accounts from POST /api/v1/auth/customer/login", async () => {
    const password = "StrongAdminPass2026!#";
    const mfaSecret = MfaService.generateTotpSecret();
    await repo.createUser({
      id: "admin_sep_1",
      email: "admin.sep@example.com",
      passwordHash: await PasswordService.hash(password),
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      isMfaEnabled: true,
      mfaSecret,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await request(app)
      .post("/api/v1/auth/customer/login")
      .send({ email: "admin.sep@example.com", password });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("ROLE_LOGIN_RESTRICTED");
  });

  it("blocks deactivated customer accounts from logging in", async () => {
    const password = "DisabledCustomerPass1!";
    await repo.createUser({
      id: "cust_disabled_1",
      email: "disabled.cust@example.com",
      passwordHash: await PasswordService.hash(password),
      role: UserRole.CUSTOMER,
      isActive: false,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await request(app)
      .post("/api/v1/auth/customer/login")
      .send({ email: "disabled.cust@example.com", password });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ACCOUNT_DISABLED");
  });

  // --------------------------------------------------------------------------
  // 3. SELLER LOGIN ENDPOINT ROLE SEPARATION
  // --------------------------------------------------------------------------
  it("revokes seller sessions on suspension and blocks both login routes until reapproval", async () => {
    const password = "SellerLifecycle123!";
    const user = await repo.createUser({
      id: "seller_lifecycle_user", email: "lifecycle@example.com",
      passwordHash: await PasswordService.hash(password), role: UserRole.APPROVED_SELLER,
      isActive: true, isMfaEnabled: false, createdAt: new Date(), updatedAt: new Date(),
    });
    const seller = await repo.createSellerProfile({
      id: "seller_lifecycle_profile", userId: user.id, storeName: "Lifecycle Test Store",
      verificationStatus: VerificationStatus.APPROVED, createdAt: new Date(), updatedAt: new Date(),
    });
    const credentials = { email: user.email, password };
    const login = await request(app).post("/api/v1/auth/seller/login").send(credentials);
    expect(login.status).toBe(200);
    const token = login.body.data.accessToken;
    await repo.updateSellerStatus(seller.id, VerificationStatus.SUSPENDED, "test-reviewer");
    expect((await repo.findUserByEmail(user.email))?.role).toBe(UserRole.SELLER_APPLICANT);
    expect((await sessionManager.validateSession(tokenService.verifyAccessToken(token).sessionId, user.id)).valid).toBe(false);
    for (const portal of ["customer", "seller"]) {
      const blocked = await request(app).post("/api/v1/auth/" + portal + "/login").send(credentials);
      expect(blocked.status).toBe(403);
      expect(blocked.body.error.code).toBe("SELLER_SUSPENDED");
    }
    await repo.updateSellerStatus(seller.id, VerificationStatus.APPROVED, "test-reviewer");
    expect((await request(app).post("/api/v1/auth/seller/login").send(credentials)).status).toBe(200);
    expect((await sessionManager.validateSession(tokenService.verifyAccessToken(token).sessionId, user.id)).valid).toBe(false);
  });

  it("rejects malformed seller login inputs", async () => {
    const endpoint = "/api/v1/auth/seller/login";
    expect((await request(app).post(endpoint).send({ email: {}, password: "TestPassword123!" })).status).toBe(401);
    expect((await request(app).post(endpoint).send({ email: "seller@example.com", password: 12345678 })).status).toBe(401);
  });

  it("POST /api/v1/auth/seller/login allows APPROVED_SELLER and rejects CUSTOMER and SUPER_ADMIN", async () => {
    const pwd = "ValidRolePassword123!";
    const pwdHash = await PasswordService.hash(pwd);

    const custUser = await repo.createUser({
      id: "cust_only_1",
      email: "buyer@example.com",
      passwordHash: pwdHash,
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const sellerUser = await repo.createUser({
      id: "seller_user_1",
      email: "atelier@example.com",
      passwordHash: pwdHash,
      role: UserRole.APPROVED_SELLER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const sellerProfile = await repo.createSellerProfile({
      id: "seller_prof_1",
      userId: sellerUser.id,
      storeName: "Mithila Looms",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await repo.createUser({
      id: "admin_only_1",
      email: "owner@example.com",
      passwordHash: pwdHash,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      isMfaEnabled: true,
      mfaSecret: MfaService.generateTotpSecret(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const custAttempt = await request(app)
      .post("/api/v1/auth/seller/login")
      .send({ email: custUser.email, password: pwd });
    expect(custAttempt.status).toBe(403);
    expect(custAttempt.body.error.code).toBe("SELLER_ROLE_REQUIRED");

    const adminAttempt = await request(app)
      .post("/api/v1/auth/seller/login")
      .send({ email: "owner@example.com", password: pwd });
    expect(adminAttempt.status).toBe(403);
    expect(adminAttempt.body.error.code).toBe("ROLE_LOGIN_RESTRICTED");

    const sellerSuccess = await request(app)
      .post("/api/v1/auth/seller/login")
      .send({ email: "  " + sellerUser.email.toUpperCase() + "  ", password: pwd });
    expect(sellerSuccess.status).toBe(200);
    expect(sellerSuccess.body.data.accessToken).toBeDefined();
    expect(sellerSuccess.body.data.user.role).toBe(UserRole.APPROVED_SELLER);
    expect(sellerSuccess.body.data.user.sellerId).toBe(sellerProfile.id);
  });

  // --------------------------------------------------------------------------
  // 4. ADMIN LOGIN STATIC MFA BYPASS REMOVAL
  // --------------------------------------------------------------------------
  it("POST /api/v1/auth/admin/login rejects static 123456 bypass and accepts genuine RFC 6238 TOTP", async () => {
    const adminPwd = "RootGovernancePass99!";
    const mfaSecret = MfaService.generateTotpSecret();
    await repo.createUser({
      id: "super_admin_mfa",
      email: "root@example.com",
      passwordHash: await PasswordService.hash(adminPwd),
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      isMfaEnabled: true,
      mfaSecret,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const staticAttempt = await request(app)
      .post("/api/v1/auth/admin/login")
      .send({ email: "root@example.com", password: adminPwd, totpCode: "123456" });
    expect(staticAttempt.status).toBe(401);
    expect(staticAttempt.body.error.message).toMatch(/Invalid.*MFA/i);

    const realTotp = MfaService.generateCurrentTotp(mfaSecret);
    const validLogin = await request(app)
      .post("/api/v1/auth/admin/login")
      .send({ email: "root@example.com", password: adminPwd, totpCode: realTotp });
    expect(validLogin.status).toBe(200);
    expect(validLogin.body.data.accessToken).toBeDefined();
    expect(validLogin.body.data.user.role).toBe(UserRole.SUPER_ADMIN);
  });

  // --------------------------------------------------------------------------
  // 5. PROTECTED ROUTE RBAC & LOGOUT REVOCATION
  // --------------------------------------------------------------------------
  it("enforces RBAC on seller PATCH endpoints, admin endpoints, and revokes tokens on logout", async () => {
    const pwd = "SecureTestPass2026!";
    const pwdHash = await PasswordService.hash(pwd);

    const cust = await repo.createUser({
      id: "cust_rbac",
      email: "cust.rbac@example.com",
      passwordHash: pwdHash,
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const sellerUser = await repo.createUser({
      id: "sel_rbac",
      email: "seller.rbac@example.com",
      passwordHash: pwdHash,
      role: UserRole.APPROVED_SELLER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const sellerProfile = await repo.createSellerProfile({
      id: "seller_rbac_prof",
      userId: sellerUser.id,
      storeName: "Kalamkari Works",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const sellerLogin = await request(app)
      .post("/api/v1/auth/seller/login")
      .send({ email: sellerUser.email, password: pwd });
    expect(sellerLogin.status).toBe(200);
    const sellerToken = sellerLogin.body.data.accessToken;

    const createProdRes = await request(app)
      .post("/api/v1/seller/products")
      .set("Authorization", `Bearer ${sellerToken}`)
      .send({
        title: "Madhubani Tussar Stole",
        categoryId: "cat_ethnic",
        description: "Handpainted pure silk stole.",
        proposedHsn: "5007",
        proposedGstRate: 0.05,
        variants: [
          {
            sku: "MAD-STOLE-01",
            colorName: "Ivory",
            colorHex: "#F5F0E6",
            sizeName: "Free Size",
            price: 3200,
            mrp: 4000,
            availableStock: 10,
            reservedStock: 0,
          },
        ],
      });
    expect(createProdRes.status).toBe(201);
    const createdProductId = createProdRes.body.data.product.id;
    const createdVariantId = createProdRes.body.data.variants[0].id;

    // Unauthenticated & Customer requests to seller/admin routes must be denied
    expect((await request(app).get("/api/v1/seller/products")).status).toBe(401);
    expect((await request(app).get("/api/v1/admin/sellers")).status).toBe(401);

    const custLogin = await request(app)
      .post("/api/v1/auth/customer/login")
      .send({ email: cust.email, password: pwd });
    const custToken = custLogin.body.data.accessToken;

    const custToggleAttempt = await request(app)
      .patch(`/api/v1/seller/products/${createdProductId}/status`)
      .set("Authorization", `Bearer ${custToken}`)
      .send({ isActive: false });
    expect(custToggleAttempt.status).toBe(403);

    const custStockAttempt = await request(app)
      .patch(`/api/v1/seller/variants/${createdVariantId}/stock`)
      .set("Authorization", `Bearer ${custToken}`)
      .send({ availableStock: 99 });
    expect(custStockAttempt.status).toBe(403);

    // Authenticated seller succeeds, cannot access admin, and token dies on logout
    const sellerProducts = await request(app)
      .get("/api/v1/seller/products")
      .set("Authorization", `Bearer ${sellerToken}`);
    expect(sellerProducts.status).toBe(200);
    expect(sellerProducts.body.data.length).toBe(1);

    // A different approved seller must not see or mutate this seller's inventory.
    const otherSeller = await repo.createUser({
      id: "sel_rbac_other", email: "other.rbac@example.com", passwordHash: pwdHash,
      role: UserRole.APPROVED_SELLER, isActive: true, isMfaEnabled: false,
      createdAt: new Date(), updatedAt: new Date(),
    });
    await repo.createSellerProfile({
      id: "seller_rbac_other_prof", userId: otherSeller.id, storeName: "Other Store",
      verificationStatus: VerificationStatus.APPROVED, createdAt: new Date(), updatedAt: new Date(),
    });
    const otherLogin = await request(app).post("/api/v1/auth/seller/login")
      .send({ email: otherSeller.email, password: pwd });
    expect(otherLogin.status).toBe(200);
    const otherAuth = "Bearer " + otherLogin.body.data.accessToken;
    const otherProducts = await request(app).get("/api/v1/seller/products").set("Authorization", otherAuth);
    expect(otherProducts.status).toBe(200);
    expect(otherProducts.body.data).toHaveLength(0);
    const otherToggle = await request(app).patch(`/api/v1/seller/products/${createdProductId}/status`)
      .set("Authorization", otherAuth).send({ isActive: false });
    expect([403, 404]).toContain(otherToggle.status);
    const otherStock = await request(app).patch(`/api/v1/seller/variants/${createdVariantId}/stock`)
      .set("Authorization", otherAuth).send({ availableStock: 99 });
    expect([403, 404]).toContain(otherStock.status);
    expect((await repo.findVariantById(createdVariantId))?.availableStock).toBe(10);
    expect((await repo.findProductById(createdProductId))?.isActive).toBe(true);

    const sellerAdminAttempt = await request(app)
      .get("/api/v1/admin/sellers")
      .set("Authorization", `Bearer ${sellerToken}`);
    expect(sellerAdminAttempt.status).toBe(403);

    const logoutRes = await request(app)
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${sellerToken}`);
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app)
      .get("/api/v1/seller/products")
      .set("Authorization", `Bearer ${sellerToken}`);
    expect(afterLogout.status).toBe(401);
  });
});
