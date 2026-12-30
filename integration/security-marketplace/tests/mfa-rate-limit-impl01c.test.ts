import crypto from "crypto";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { createApp } from "../src/server/app.js";
import { FoundationRepository } from "../src/database/repository.js";
import { TokenService } from "../src/auth/token.service.js";
import { SessionManager } from "../src/auth/session-manager.js";
import { PasswordService } from "../src/auth/password.service.js";
import { MfaChallengeGuard, MfaService } from "../src/auth/mfa.service.js";
import { SafeStorageService, LocalProtectedStorageProvider } from "../src/storage/storage.service.js";
import { AuditLogger } from "../src/audit/audit-logger.js";
import { InMemoryRateLimitStore } from "../src/middleware/rate-limiter.js";
import { DocumentType, UserRole, VerificationStatus } from "../src/types/auth.js";
import { SecurityConfigurationError } from "../src/config/security-config.js";

describe("IMPL-01C MFA Hardening, Rate Limiting & RBAC Regression", () => {
  const originalEnv = { ...process.env };
  let repo: FoundationRepository;
  let tokenService: TokenService;
  let sessionManager: SessionManager;
  let storageService: SafeStorageService;
  let auditLogger: AuditLogger;
  let rateLimitStore: InMemoryRateLimitStore;
  let mfaGuard: MfaChallengeGuard;
  let app: any;

  beforeEach(() => {
    process.env = { ...originalEnv };
    repo = new FoundationRepository();
    tokenService = new TokenService("test-jwt-secret-min-32-chars-impl01c-hardening", "15m");
    sessionManager = new SessionManager(repo);
    storageService = new SafeStorageService(new LocalProtectedStorageProvider());
    auditLogger = new AuditLogger(repo);
    rateLimitStore = new InMemoryRateLimitStore();
    mfaGuard = new MfaChallengeGuard({ maxFailures: 5, lockoutDurationMs: 15 * 60 * 1000 });

    app = createApp({
      repo,
      tokenService,
      sessionManager,
      storageService,
      auditLogger,
      rateLimitStore,
      mfaGuard,
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  // --------------------------------------------------------------------------
  // 1. LOGIN RATE LIMITING (HTTP 429, Retry-After, Successful Logins Counted, Uniform)
  // --------------------------------------------------------------------------
  it("enforces login rate limiting with HTTP 429 and Retry-After without resetting on successful logins", async () => {
    const pwd = "ValidCustomerPass2026!";
    await repo.createUser({
      id: "rl_cust_1",
      email: "rl.customer@example.com",
      passwordHash: await PasswordService.hash(pwd),
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Mix successful logins (2) + failed attempts (3) = 5 requests allowed in 15m per account bucket
    for (let i = 0; i < 2; i++) {
      const ok = await request(app)
        .post("/api/v1/auth/customer/login")
        .send({ email: "rl.customer@example.com", password: pwd });
      expect(ok.status).toBe(200);
    }
    for (let i = 0; i < 3; i++) {
      const fail = await request(app)
        .post("/api/v1/auth/customer/login")
        .send({ email: "rl.customer@example.com", password: "WrongPassword!" });
      expect(fail.status).toBe(401);
    }

    // 6th request must be rate-limited even if password is valid (200s must not weaken protection)
    const blockedExisting = await request(app)
      .post("/api/v1/auth/customer/login")
      .send({ email: "rl.customer@example.com", password: pwd });
    expect(blockedExisting.status).toBe(429);
    expect(blockedExisting.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(Number(blockedExisting.headers["retry-after"])).toBeGreaterThanOrEqual(1);

    // Non-existent account throttled at identical threshold emits identical 429 envelope (no oracle)
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post("/api/v1/auth/customer/login")
        .send({ email: "nonexistent@example.com", password: "WrongPassword!" });
    }
    const blockedUnknown = await request(app)
      .post("/api/v1/auth/customer/login")
      .send({ email: "nonexistent@example.com", password: "WrongPassword!" });
    expect(blockedUnknown.status).toBe(429);
    expect(blockedUnknown.body.error.message).toBe(blockedExisting.body.error.message);
  });

  it("enforces seller login rate limiting with HTTP 429 and Retry-After", async () => {
    const pwd = "ValidSellerPass2026!";
    await repo.createUser({
      id: "rl_seller_1",
      email: "rl.seller@example.com",
      passwordHash: await PasswordService.hash(pwd),
      role: UserRole.APPROVED_SELLER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post("/api/v1/auth/seller/login")
        .send({ email: "rl.seller@example.com", password: "WrongSellerPassword!" });
      expect(res.status).toBe(401);
    }

    const sixth = await request(app)
      .post("/api/v1/auth/seller/login")
      .send({ email: "rl.seller@example.com", password: pwd });
    expect(sixth.status).toBe(429);
    expect(Number(sixth.headers["retry-after"])).toBeGreaterThanOrEqual(1);
  });

  // --------------------------------------------------------------------------
  // 2. REGISTRATION & SELLER ONBOARDING RATE LIMITING
  // --------------------------------------------------------------------------
  it("enforces registration and seller onboarding rate limits with HTTP 429", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post("/api/v1/auth/customer/register")
        .send({ email: `reg${i}@example.com`, password: "StrongRegPassword2026!" });
      expect(res.status).toBe(201);
    }

    const sixthReg = await request(app)
      .post("/api/v1/auth/customer/register")
      .send({ email: "reg6@example.com", password: "StrongRegPassword2026!" });
    expect(sixthReg.status).toBe(429);
    expect(sixthReg.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(Number(sixthReg.headers["retry-after"])).toBeGreaterThanOrEqual(1);

    // Authenticated user spamming /api/v1/seller/onboard gets rate limited after 5 attempts
    const applicant = await repo.createUser({
      id: "user_onboard_rl",
      email: "applicant.rl@example.com",
      passwordHash: await PasswordService.hash("StrongAppPass2026!"),
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const sessId = "sess_onboard_rl";
    await repo.createSession({
      id: sessId,
      userId: applicant.id,
      tokenHash: "hash_onboard_rl",
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      createdAt: new Date(),
    });
    let applicantToken = tokenService.signAccessToken({
      userId: applicant.id,
      email: applicant.email,
      role: applicant.role,
      sessionId: sessId,
    });

    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post("/api/v1/seller/onboard")
        .set("Authorization", `Bearer ${applicantToken}`)
        .send({
          storeName: `Silk Atelier ${i}`,
          registeredAddress: "Station Road, Madhubani, Bihar 847211",
        });
      expect([201, 409]).toContain(res.status);
      if (res.status === 201) {
        applicantToken = tokenService.signAccessToken({ userId: applicant.id, email: applicant.email, role: UserRole.SELLER_APPLICANT, sessionId: sessId });
      }
    }

    const sixthOnboard = await request(app)
      .post("/api/v1/seller/onboard")
      .set("Authorization", `Bearer ${applicantToken}`)
      .send({
        storeName: "Silk Atelier Overflow",
        registeredAddress: "Station Road, Madhubani, Bihar 847211",
      });
    expect(sixthOnboard.status).toBe(429);
  });

  // --------------------------------------------------------------------------
  // 3. MFA ENCRYPTION AT REST, NO STATIC BYPASS, REPLAY & LOCKOUT
  // --------------------------------------------------------------------------
  it("encrypts MFA secrets at rest, eliminates test/static OTP bypasses, prevents TOTP replay, and enforces OTP lockout", async () => {
    const adminPwd = "RootGovernancePass2026!";
    const plainTotpSecret = MfaService.generateTotpSecret();
    const createdAdmin = await repo.createUser({
      id: "mfa_admin_1",
      email: "mfa.admin@example.com",
      passwordHash: await PasswordService.hash(adminPwd),
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      isMfaEnabled: true,
      mfaSecret: plainTotpSecret,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Stored secret must be encrypted (never plaintext)
    expect(createdAdmin.mfaSecret).not.toBe(plainTotpSecret);
    expect(MfaService.isEncryptedSecret(createdAdmin.mfaSecret)).toBe(true);

    // Even if ALLOW_TEST_MFA=true is set, static code "849201" must fail
    process.env.ALLOW_TEST_MFA = "true";
    for (const staticCode of ["849201", "123456", "000000", "111111"]) {
      expect(MfaService.verifyTotp(staticCode, createdAdmin.mfaSecret!)).toBe(false);
    }

    // Valid RFC 6238 TOTP login succeeds once, then replaying the same code in same step fails
    const validTotp = MfaService.generateCurrentTotp(plainTotpSecret);
    const firstLogin = await request(app)
      .post("/api/v1/auth/admin/login")
      .send({ email: "mfa.admin@example.com", password: adminPwd, totpCode: validTotp });
    expect(firstLogin.status).toBe(200);

    const replayLogin = await request(app)
      .post("/api/v1/auth/admin/login")
      .send({ email: "mfa.admin@example.com", password: adminPwd, totpCode: validTotp });
    expect(replayLogin.status).toBe(401);

    // Direct app with higher IP ceiling to verify MfaChallengeGuard OTP failure lockout independently
    const guardOnlyApp = createApp({
      repo,
      tokenService,
      sessionManager,
      storageService,
      auditLogger,
      rateLimitStore: new InMemoryRateLimitStore(),
      mfaGuard: new MfaChallengeGuard({ maxFailures: 5, lockoutDurationMs: 15 * 60 * 1000 }),
    });
    // Temporarily raise adminLoginMax via env override for this isolated sub-app? Default is 5 IP / 15m,
    // so test MfaChallengeGuard lockout cleanly via repeated guarded verifications + HTTP 429 on /admin/login:
    process.env.AUTH_RATE_LIMIT_MAX = "20";
    const highIpApp = createApp({
      repo,
      tokenService,
      sessionManager,
      storageService,
      auditLogger,
      rateLimitStore: new InMemoryRateLimitStore(),
      mfaGuard: new MfaChallengeGuard({ maxFailures: 5, lockoutDurationMs: 15 * 60 * 1000 }),
    });
    void guardOnlyApp;

    for (let i = 0; i < 4; i++) {
      const fail = await request(highIpApp)
        .post("/api/v1/auth/admin/login")
        .send({ email: "mfa.admin@example.com", password: adminPwd, totpCode: "999888" });
      expect(fail.status).toBe(401);
    }
    const lockoutRes = await request(highIpApp)
      .post("/api/v1/auth/admin/login")
      .send({ email: "mfa.admin@example.com", password: adminPwd, totpCode: "999888" });
    expect(lockoutRes.status).toBe(429);
    expect(lockoutRes.body.error.code).toBe("MFA_RATE_LIMIT_EXCEEDED");
    expect(Number(lockoutRes.headers["retry-after"])).toBeGreaterThanOrEqual(1);

    // Plaintext MFA secret must be rejected in production mode
    process.env.NODE_ENV = "production";
    process.env.APP_ENV = "production";
    process.env.MFA_ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");
    expect(() => MfaService.decryptSecret("11223344556677889900aabbccddeeff00112233")).toThrowError(
      SecurityConfigurationError
    );
  });

  // --------------------------------------------------------------------------
  // 4. MFA ENROLLMENT, ACTIVATION & MANDATORY ROLE DISABLEMENT PROTECTION
  // --------------------------------------------------------------------------
  it("supports authenticated MFA enrollment/activation and blocks disabling mandatory admin MFA", async () => {
    const custPwd = "StrongPatronMfa2026!";
    await request(app)
      .post("/api/v1/auth/customer/register")
      .send({ email: "mfa.patron@example.com", password: custPwd });

    const loginRes = await request(app)
      .post("/api/v1/auth/customer/login")
      .send({ email: "mfa.patron@example.com", password: custPwd });
    const custToken = loginRes.body.data.accessToken;

    // 1. Enroll MFA (requires password)
    const badEnroll = await request(app)
      .post("/api/v1/auth/mfa/enroll")
      .set("Authorization", `Bearer ${custToken}`)
      .send({ currentPassword: "WrongPassword!" });
    expect(badEnroll.status).toBe(401);

    const enrollRes = await request(app)
      .post("/api/v1/auth/mfa/enroll")
      .set("Authorization", `Bearer ${custToken}`)
      .send({ currentPassword: custPwd });
    expect(enrollRes.status).toBe(200);
    expect(enrollRes.body.data.otpauthUri).toMatch(/^otpauth:\/\/totp\//);

    // Verify stored pendingMfaSecret is encrypted, not plaintext
    const storedAfterEnroll = await repo.findUserByEmail("mfa.patron@example.com");
    expect(MfaService.isEncryptedSecret(storedAfterEnroll?.pendingMfaSecret)).toBe(true);

    const decryptedPendingHex = MfaService.decryptSecret(storedAfterEnroll!.pendingMfaSecret!);
    const firstCode = MfaService.generateCurrentTotp(decryptedPendingHex);

    // 2. Activate MFA
    const activateRes = await request(app)
      .post("/api/v1/auth/mfa/verify-enrollment")
      .set("Authorization", `Bearer ${custToken}`)
      .send({ totpCode: firstCode });
    expect(activateRes.status).toBe(200);
    expect(activateRes.body.data.isMfaEnabled).toBe(true);

    // 3. Disable MFA fails without valid password/OTP and succeeds when verified
    const unverifiedDisable = await request(app)
      .post("/api/v1/auth/mfa/disable")
      .set("Authorization", `Bearer ${custToken}`)
      .send({ currentPassword: custPwd, totpCode: "000000" });
    expect(unverifiedDisable.status).toBe(401);

    const nextStepCode = MfaService.generateCurrentTotp(decryptedPendingHex, Date.now() + 30_000);
    // Test with fresh time or un-disabled MFA verification via genuine current TOTP
    const validDisable = await request(app)
      .post("/api/v1/auth/mfa/disable")
      .set("Authorization", `Bearer ${custToken}`)
      .send({ currentPassword: custPwd, totpCode: firstCode });
    expect(validDisable.status).toBe(200);
    expect(validDisable.body.data.isMfaEnabled).toBe(false);
    void nextStepCode;

    // 4. Super Admin cannot disable mandatory MFA even with active token
    const adminPwd = "StrongRootAdmin2026!";
    const adminSecret = MfaService.generateTotpSecret();
    await repo.createUser({
      id: "admin_mfa_lock",
      email: "admin.mfa@example.com",
      passwordHash: await PasswordService.hash(adminPwd),
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      isMfaEnabled: true,
      mfaSecret: adminSecret,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const adminLogin = await request(app)
      .post("/api/v1/auth/admin/login")
      .send({
        email: "admin.mfa@example.com",
        password: adminPwd,
        totpCode: MfaService.generateCurrentTotp(adminSecret),
      });
    expect(adminLogin.status).toBe(200);

    const disableAdminMfa = await request(app)
      .post("/api/v1/auth/mfa/disable")
      .set("Authorization", `Bearer ${adminLogin.body.data.accessToken}`)
      .send({ currentPassword: adminPwd, totpCode: MfaService.generateCurrentTotp(adminSecret) });
    expect(disableAdminMfa.status).toBe(403);
    expect(disableAdminMfa.body.error.code).toBe("MFA_MANDATORY_FOR_ROLE");

    // 5. Audit logs must never contain TOTP secrets or raw passwords
    const logs = await repo.queryEvents({ limit: 50 });
    const serialized = JSON.stringify(logs);
    expect(serialized).not.toContain(custPwd);
    expect(serialized).not.toContain(adminPwd);
    expect(serialized).not.toContain(decryptedPendingHex);
    expect(serialized).not.toContain(adminSecret);
  });

  // --------------------------------------------------------------------------
  // 5. RBAC, TENANT ISOLATION & SESSION REGRESSION
  // --------------------------------------------------------------------------
  it("preserves strict RBAC, seller isolation, unapproved seller blocks, and token revocation", async () => {
    const pwd = "RbacRegressionPass2026!";
    const pwdHash = await PasswordService.hash(pwd);

    const cust = await repo.createUser({
      id: "reg_cust",
      email: "reg.cust@example.com",
      passwordHash: pwdHash,
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const applicant = await repo.createUser({
      id: "reg_applicant",
      email: "reg.applicant@example.com",
      passwordHash: pwdHash,
      role: UserRole.SELLER_APPLICANT,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const sellerA = await repo.createUser({
      id: "reg_seller_a",
      email: "reg.sellera@example.com",
      passwordHash: pwdHash,
      role: UserRole.APPROVED_SELLER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const sellerB = await repo.createUser({
      id: "reg_seller_b",
      email: "reg.sellerb@example.com",
      passwordHash: pwdHash,
      role: UserRole.APPROVED_SELLER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await repo.createSellerProfile({
      id: "reg_prof_a",
      userId: sellerA.id,
      storeName: "Reg Store A",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const profB = await repo.createSellerProfile({
      id: "reg_prof_b",
      userId: sellerB.id,
      storeName: "Reg Store B",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const docB = await repo.createSellerDocument({
      id: "reg_doc_b",
      sellerId: profB.id,
      documentType: DocumentType.BUSINESS_PAN,
      privateStorageKey: "kyc/reg_prof_b/pan.pdf",
      originalFileName: "pan.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 512,
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
    });

    const custToken = (
      await request(app).post("/api/v1/auth/customer/login").send({ email: cust.email, password: pwd })
    ).body.data.accessToken;
    const applicantToken = (
      await request(app).post("/api/v1/auth/seller/login").send({ email: applicant.email, password: pwd })
    ).body.data.accessToken;
    const sellerAToken = (
      await request(app).post("/api/v1/auth/seller/login").send({ email: sellerA.email, password: pwd })
    ).body.data.accessToken;

    // Customer cannot access Admin or Seller endpoints
    expect((await request(app).get("/api/v1/admin/sellers").set("Authorization", `Bearer ${custToken}`)).status).toBe(403);
    expect((await request(app).get("/api/v1/seller/products").set("Authorization", `Bearer ${custToken}`)).status).toBe(403);

    // Unapproved seller cannot access approved-seller operations
    expect((await request(app).get("/api/v1/seller/products").set("Authorization", `Bearer ${applicantToken}`)).status).toBe(403);

    // Seller A cannot access Seller B's private KYC document (404 tenant isolation)
    expect((await request(app).get(`/api/v1/seller/documents/${docB.id}`).set("Authorization", `Bearer ${sellerAToken}`)).status).toBe(404);

    // Logout revokes token immediately
    expect((await request(app).post("/api/v1/auth/logout").set("Authorization", `Bearer ${sellerAToken}`)).status).toBe(200);
    expect((await request(app).get("/api/v1/seller/products").set("Authorization", `Bearer ${sellerAToken}`)).status).toBe(401);
  });
});
