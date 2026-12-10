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
import { UserRole, VerificationStatus } from "../src/types/auth.js";
import {
  FulfilmentStatus,
  OrderPaymentStatus,
  ProductModerationStatus,
  TaxVerificationStatus,
} from "../src/types/marketplace.js";

describe("IMPL-01E Complete Production Security, API Hardening & Business Logic Audit", () => {
  const originalEnv = { ...process.env };
  let repo: FoundationRepository;
  let tokenService: TokenService;
  let sessionManager: SessionManager;
  let storageService: SafeStorageService;
  let auditLogger: AuditLogger;
  let app: any;

  let customerToken: string;
  let customerUserId: string;
  let sellerAToken: string;
  let sellerAProfileId: string;
  let sellerBToken: string;
  let sellerBProfileId: string;
  let applicantToken: string;
  let adminToken: string;
  let adminUserId: string;
  let moderatorToken: string;

  let approvedProductId: string;
  let approvedVariantAId: string;
  let approvedVariantBId: string;

  const validAddress = {
    recipientName: "Kavya Jha",
    street: "22 Mithila Enclave",
    city: "Madhubani",
    state: "Bihar",
    postalCode: "847211",
    country: "India",
    phone: "+919876543210",
  };

  beforeEach(async () => {
    process.env = { ...originalEnv };
    repo = new FoundationRepository();
    tokenService = new TokenService("test-jwt-secret-min-32-chars-impl01e-audit", "15m");
    sessionManager = new SessionManager(repo);
    storageService = new SafeStorageService(new LocalProtectedStorageProvider());
    auditLogger = new AuditLogger(repo);

    app = createApp({
      repo,
      tokenService,
      sessionManager,
      storageService,
      auditLogger,
      rateLimitStore: new InMemoryRateLimitStore(),
      mfaGuard: new MfaChallengeGuard(),
    });

    const pwdHash = await PasswordService.hash("AuditPass2026!");

    async function mint(id: string, email: string, role: UserRole, sellerId?: string): Promise<string> {
      await repo.createUser({
        id,
        email,
        passwordHash: pwdHash,
        role,
        isActive: true,
        isMfaEnabled: role === UserRole.SUPER_ADMIN,
        mfaSecret: role === UserRole.SUPER_ADMIN ? MfaService.generateTotpSecret() : null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const sess = `sess_${id}`;
      await repo.createSession({
        id: sess,
        userId: id,
        tokenHash: `hash_${sess}`,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        createdAt: new Date(),
      });
      return tokenService.signAccessToken({
        userId: id,
        email,
        role,
        sessionId: sess,
        sellerId: sellerId ?? null,
      });
    }

    customerUserId = "e_cust_1";
    customerToken = await mint(customerUserId, "e.cust@example.com", UserRole.CUSTOMER);

    const profA = await repo.createSellerProfile({
      id: "e_prof_a",
      userId: "e_seller_a",
      storeName: "Audit Loom A",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    sellerAProfileId = profA.id;
    sellerAToken = await mint("e_seller_a", "e.sellera@example.com", UserRole.APPROVED_SELLER, profA.id);

    const profB = await repo.createSellerProfile({
      id: "e_prof_b",
      userId: "e_seller_b",
      storeName: "Audit Loom B",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    sellerBProfileId = profB.id;
    sellerBToken = await mint("e_seller_b", "e.sellerb@example.com", UserRole.APPROVED_SELLER, profB.id);

    applicantToken = await mint("e_applicant", "e.app@example.com", UserRole.SELLER_APPLICANT);
    adminUserId = "e_admin";
    adminToken = await mint(adminUserId, "e.admin@example.com", UserRole.SUPER_ADMIN);
    moderatorToken = await mint("e_mod", "e.mod@example.com", UserRole.CATALOG_MODERATOR);

    const created = await repo.createProduct(
      {
        id: "e_prod_1",
        sellerId: sellerAProfileId,
        categoryId: "cat_ethnic",
        title: "Mithila Painted Tussar Saree",
        slug: "mithila-painted-tussar-saree-audit",
        description: "Handpainted ceremonial saree.",
        fabricMaterial: "Pure Silk",
        occasion: "Festive",
        fit: "Draped",
        careInstructions: "Dry clean only",
        moderationStatus: ProductModerationStatus.APPROVED,
        images: ["/assets/campaigns/campaign-sarees.jpg"],
        isActive: true,
        proposedHsn: "5007",
        proposedGstRate: 0.05,
        taxVerificationStatus: TaxVerificationStatus.APPROVED,
        approvedTaxConfig: {
          id: "e_tax_cfg_1",
          productId: "e_prod_1",
          hsnCode: "5007",
          approvedGstRate: 0.05,
          taxCategory: "Handloom Pure Silk",
          effectiveFrom: new Date(Date.now() - 86400000),
          approvedByUserId: adminUserId,
          approvedAt: new Date(),
          version: 1,
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      [
        {
          sku: "E-TUSSAR-A",
          colorName: "Crimson",
          colorHex: "#8A252C",
          sizeName: "FS",
          price: 10000,
          mrp: 12000,
          availableStock: 5,
          reservedStock: 0,
        },
        {
          sku: "E-TUSSAR-B",
          colorName: "Gold",
          colorHex: "#C49752",
          sizeName: "FS",
          price: 12000,
          mrp: 14000,
          availableStock: 1,
          reservedStock: 0,
        },
      ]
    );
    approvedProductId = created.product.id;
    approvedVariantAId = created.variants[0].id;
    approvedVariantBId = created.variants[1].id;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  // --------------------------------------------------------------------------
  // 1. SECURITY HEADERS, CACHE CONTROL, CORS/ORIGIN DEFENSE & READINESS
  // --------------------------------------------------------------------------
  it("enforces security headers, API no-store cache headers, CORS/Origin CSRF defense, and readiness check", async () => {
    const readyRes = await request(app).get("/api/v1/ready");
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.status).toBe("ready");
    expect(readyRes.headers["x-content-type-options"]).toBe("nosniff");
    expect(readyRes.headers["x-frame-options"]).toBe("DENY");
    expect(readyRes.headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(readyRes.headers["content-security-policy"]).toContain("object-src 'none'");
    expect(readyRes.headers["content-security-policy"]).toContain("frame-ancestors 'none'");

    const profileRes = await request(app)
      .get("/api/v1/customer/profile")
      .set("Authorization", `Bearer ${customerToken}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.headers["cache-control"]).toContain("no-store");

    // Disallowed cross-origin state-changing request must be blocked with 403 CORS_ORIGIN_DENIED
    const csrfAttempt = await request(app)
      .post("/api/v1/checkout/create-order")
      .set("Origin", "https://evil-phishing-site.example")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ items: [{ variantId: approvedVariantAId, quantity: 1 }], shippingAddress: validAddress });
    expect(csrfAttempt.status).toBe(403);
    expect(csrfAttempt.body.error.code).toBe("CORS_ORIGIN_DENIED");
    expect(csrfAttempt.headers["access-control-allow-origin"]).toBeUndefined();
  });

  // --------------------------------------------------------------------------
  // 2. PROTOTYPE POLLUTION, MALFORMED JSON & PAGINATION/QUERY BOUNDS
  // --------------------------------------------------------------------------
  it("blocks prototype pollution, malformed JSON, and clamps pagination bounds", async () => {
    const protoBodyAttempt = await request(app)
      .post("/api/v1/cart/reprice")
      .set("Content-Type", "application/json")
      .send('{"__proto__": {"polluted": true}, "items": []}');
    expect(protoBodyAttempt.status).toBe(400);
    expect(protoBodyAttempt.body.error.code).toBe("INVALID_PAYLOAD_STRUCTURE");

    const protoQueryAttempt = await request(app)
      .get("/api/v1/products?constructor[prototype][x]=1");
    expect(protoQueryAttempt.status).toBe(400);
    expect(protoQueryAttempt.body.error.code).toBe("INVALID_QUERY_STRUCTURE");

    const malformedJson = await request(app)
      .post("/api/v1/cart/reprice")
      .set("Content-Type", "application/json")
      .send("{invalid-json");
    expect(malformedJson.status).toBe(400);
    expect(malformedJson.body.error.code).toBe("MALFORMED_JSON");

    // Large audit log limit must clamp safely to <= 200 without crashing
    for (let i = 0; i < 5; i++) {
      await auditLogger.logSecurityEvent({
        actorId: adminUserId,
        actorRole: UserRole.SUPER_ADMIN,
        action: "TEST_BOUND_EVT",
        targetType: "System",
        targetId: null,
      });
    }
    const auditBounded = await request(app)
      .get("/api/v1/admin/audit-logs?limit=999999")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(auditBounded.status).toBe(200);
    expect(auditBounded.body.data.length).toBeLessThanOrEqual(200);
  });

  // --------------------------------------------------------------------------
  // 3. NEGATIVE/FRACTIONAL QUANTITY EXPLOIT, ATOMIC ROLLBACK & IDEMPOTENCY
  // --------------------------------------------------------------------------
  it("blocks negative/fractional quantities, guarantees atomic multi-item stock rollback, and enforces checkout idempotency", async () => {
    const negReprice = await request(app)
      .post("/api/v1/cart/reprice")
      .send({ items: [{ variantId: approvedVariantAId, quantity: -5 }] });
    expect(negReprice.status).toBe(200);
    expect(negReprice.body.data.isValidForCheckout).toBe(false);
    expect(negReprice.body.data.totalAmount).toBe(0);

    const negCheckout = await request(app)
      .post("/api/v1/checkout/create-order")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ items: [{ variantId: approvedVariantAId, quantity: -5 }], shippingAddress: validAddress });
    expect(negCheckout.status).toBe(400);
    expect((await repo.findVariantById(approvedVariantAId))?.availableStock).toBe(5);

    const fracCheckout = await request(app)
      .post("/api/v1/checkout/create-order")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ items: [{ variantId: approvedVariantAId, quantity: 0.5 }], shippingAddress: validAddress });
    expect(fracCheckout.status).toBe(400);

    // Atomic rollback if second item cannot be reserved
    await expect(
      repo.createCustomerOrder(customerUserId, "e.cust@example.com", [
        { variantId: approvedVariantAId, quantity: 2 },
        { variantId: approvedVariantBId, quantity: 3 }, // Only 1 available
      ], validAddress)
    ).rejects.toThrow();
    expect((await repo.findVariantById(approvedVariantAId))?.availableStock).toBe(5);

    // Idempotent checkout replay returns identical order without deducting stock twice
    const idemKey = `idem-${crypto.randomUUID()}`;
    const firstOrder = await request(app)
      .post("/api/v1/checkout/create-order")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", idemKey)
      .send({ items: [{ variantId: approvedVariantAId, quantity: 1 }], shippingAddress: validAddress });
    expect(firstOrder.status).toBe(201);
    expect((await repo.findVariantById(approvedVariantAId))?.availableStock).toBe(4);

    const retryOrder = await request(app)
      .post("/api/v1/checkout/create-order")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", idemKey)
      .send({ items: [{ variantId: approvedVariantAId, quantity: 1 }], shippingAddress: validAddress });
    expect(retryOrder.status).toBe(200);
    expect(retryOrder.body.idempotentReplay).toBe(true);
    expect(retryOrder.body.data.id).toBe(firstOrder.body.data.id);
    expect((await repo.findVariantById(approvedVariantAId))?.availableStock).toBe(4);
  });

  // --------------------------------------------------------------------------
  // 4. ORDER FULFILMENT STATE MACHINE, OWNERSHIP & CANCEL LEDGER SAFETY
  // --------------------------------------------------------------------------
  it("enforces seller sub-order ownership, monotonic fulfilment transitions, and accurate cancel ledger behavior", async () => {
    const orderRes = await request(app)
      .post("/api/v1/checkout/create-order")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ items: [{ variantId: approvedVariantAId, quantity: 1 }], shippingAddress: validAddress });
    const order = orderRes.body.data;
    const subOrderId = order.subOrders[0].id;

    // Cross-seller fulfil & cancel blocked (404 NOT_FOUND)
    const crossFulfill = await request(app)
      .put(`/api/v1/seller/orders/${subOrderId}/fulfill`)
      .set("Authorization", `Bearer ${sellerBToken}`)
      .send({ status: FulfilmentStatus.DISPATCHED });
    expect(crossFulfill.status).toBe(404);

    const crossCancel = await request(app)
      .post(`/api/v1/seller/sub-orders/${subOrderId}/cancel`)
      .set("Authorization", `Bearer ${sellerBToken}`)
      .send({ reason: "Unauthorized" });
    expect(crossCancel.status).toBe(404);

    // Invalid status string rejected
    const badStatus = await request(app)
      .put(`/api/v1/seller/orders/${subOrderId}/fulfill`)
      .set("Authorization", `Bearer ${sellerAToken}`)
      .send({ status: "FAKE_STATUS" });
    expect(badStatus.status).toBe(400);

    // Valid monotonic transitions: PLACED -> DISPATCHED -> DELIVERED
    const dispatchRes = await request(app)
      .put(`/api/v1/seller/orders/${subOrderId}/fulfill`)
      .set("Authorization", `Bearer ${sellerAToken}`)
      .send({ status: FulfilmentStatus.DISPATCHED, trackingNumber: "TRK101" });
    expect(dispatchRes.status).toBe(200);

    const deliverRes = await request(app)
      .put(`/api/v1/seller/orders/${subOrderId}/fulfill`)
      .set("Authorization", `Bearer ${sellerAToken}`)
      .send({ status: FulfilmentStatus.DELIVERED });
    expect(deliverRes.status).toBe(200);

    // Rollback from DELIVERED -> PLACED blocked
    const rollbackRes = await request(app)
      .put(`/api/v1/seller/orders/${subOrderId}/fulfill`)
      .set("Authorization", `Bearer ${sellerAToken}`)
      .send({ status: FulfilmentStatus.PLACED });
    expect(rollbackRes.status).toBe(400);

    // Cancelling an unpaid PENDING order must restore stock WITHOUT posting a negative ledger debit
    const pendingOrder = await repo.createCustomerOrder(
      customerUserId,
      "e.cust@example.com",
      [{ variantId: approvedVariantBId, quantity: 1 }],
      validAddress,
      OrderPaymentStatus.PENDING
    );
    const pendingSubId = pendingOrder.subOrders[0].id;
    const balBefore = await repo.getSellerBalance(sellerAProfileId);

    const cancelPending = await request(app)
      .post(`/api/v1/seller/sub-orders/${pendingSubId}/cancel`)
      .set("Authorization", `Bearer ${sellerAToken}`)
      .send({ reason: "Out of loom material" });
    expect(cancelPending.status).toBe(200);
    expect(await repo.getSellerBalance(sellerAProfileId)).toBe(balBefore);
    expect((await repo.findVariantById(approvedVariantBId))?.availableStock).toBe(1);
  });

  // --------------------------------------------------------------------------
  // 5. PRIVILEGE ESCALATION, ROLE GATING & PROFILE PERSISTENCE
  // --------------------------------------------------------------------------
  it("blocks product approval spoofing, non-authorized order/payment access, and persists safe profile updates", async () => {
    // Seller cannot spoof moderationStatus/taxVerificationStatus via PUT
    const spoofProd = await request(app)
      .put(`/api/v1/seller/products/${approvedProductId}`)
      .set("Authorization", `Bearer ${sellerAToken}`)
      .send({ moderationStatus: ProductModerationStatus.APPROVED, title: "Updated Sari" });
    expect(spoofProd.status).toBe(403);

    // Unapproved seller applicant cannot create products or access seller settlements
    expect(
      (await request(app).get("/api/v1/seller/settlements").set("Authorization", `Bearer ${applicantToken}`)).status
    ).toBe(403);

    // Non-customer governance roles blocked from customer order endpoint & payment initiation
    const orderRes = await request(app)
      .post("/api/v1/checkout/create-order")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ items: [{ variantId: approvedVariantAId, quantity: 1 }], shippingAddress: validAddress });
    const paidOrderId = orderRes.body.data.id;

    expect(
      (await request(app).get(`/api/v1/customer/orders/${paidOrderId}`).set("Authorization", `Bearer ${moderatorToken}`)).status
    ).toBe(403);

    // Initiating payment on already-PAID order fails cleanly
    const doublePay = await request(app)
      .post("/api/v1/payments/paytm/initiate")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ orderId: paidOrderId });
    expect(doublePay.status).toBe(400);
    expect(doublePay.body.error.code).toBe("ORDER_ALREADY_PAID");

    // Customer profile phone update persists cleanly; role mass-assignment fails
    const updateProf = await request(app)
      .put("/api/v1/customer/profile")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ phone: "+919900112233" });
    expect(updateProf.status).toBe(200);
    expect((await repo.findUserById(customerUserId))?.phone).toBe("+919900112233");

    const escalateProf = await request(app)
      .put("/api/v1/customer/profile")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ role: UserRole.SUPER_ADMIN });
    expect(escalateProf.status).toBe(400);
  });
});
