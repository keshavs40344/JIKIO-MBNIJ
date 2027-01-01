import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import crypto from "node:crypto";
import { createApp } from "../src/server/app.js";
import { FoundationRepository } from "../src/database/repository.js";
import { TokenService } from "../src/auth/token.service.js";
import { SessionManager } from "../src/auth/session-manager.js";
import { PasswordService } from "../src/auth/password.service.js";
import { SafeStorageService, LocalProtectedStorageProvider } from "../src/storage/storage.service.js";
import { AuditLogger } from "../src/audit/audit-logger.js";
import { UserRole, VerificationStatus } from "../src/types/auth.js";
import { ProductModerationStatus, TaxVerificationStatus } from "../src/types/marketplace.js";

async function issueToken(repo: FoundationRepository, tokenService: TokenService, userId: string, email: string, role: UserRole, sellerId?: string | null) {
  const sessionId = crypto.randomUUID();
  await repo.createSession({
    id: sessionId,
    userId,
    tokenHash: TokenService.hashToken(sessionId),
    expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    ipHash: "test",
    userAgent: "vitest",
    createdAt: new Date(),
  });
  return tokenService.signAccessToken({ userId, email, role, sessionId, sellerId: sellerId ?? null });
}

describe("Phase 2: Wired Express routes for Agents 1–4", () => {
  let repo: FoundationRepository;
  let tokenService: TokenService;
  let app: any;
  let cust1Token: string;
  let cust2Token: string;
  let sellerToken: string;
  let ownerToken: string;
  let variantId: string;
  let productSlug: string;

  beforeEach(async () => {
    repo = new FoundationRepository();
    tokenService = new TokenService("test-jwt-secret-min-32-chars-phase2-wiring", "15m");
    const sessionManager = new SessionManager(repo);
    const storageService = new SafeStorageService(new LocalProtectedStorageProvider());
    const auditLogger = new AuditLogger(repo);

    app = createApp({
      repo,
      tokenService,
      sessionManager,
      storageService,
      auditLogger,
      allowSimulatedCheckout: true,
    });

    const pw = await PasswordService.hash("TestPass2026!#");
    const now = new Date();
    await repo.createUser({ id: "u_cust1", email: "c1@test.local", phone: "+919000000001", passwordHash: pw, role: UserRole.CUSTOMER, isActive: true, isMfaEnabled: false, createdAt: now, updatedAt: now });
    await repo.createUser({ id: "u_cust2", email: "c2@test.local", phone: "+919000000002", passwordHash: pw, role: UserRole.CUSTOMER, isActive: true, isMfaEnabled: false, createdAt: now, updatedAt: now });
    await repo.createUser({ id: "u_seller1", email: "s1@test.local", phone: "+919000000003", passwordHash: pw, role: UserRole.APPROVED_SELLER, isActive: true, isMfaEnabled: false, createdAt: now, updatedAt: now });
    await repo.createUser({ id: "u_owner1", email: "o1@test.local", phone: "+919000000004", passwordHash: pw, role: UserRole.SUPER_ADMIN, isActive: true, isMfaEnabled: false, createdAt: now, updatedAt: now });

    const seller = await repo.createSellerProfile({
      id: "seller_icm_test",
      userId: "u_seller1",
      storeName: "ICM Madhubani Test",
      storeSlug: "icm-madhubani-test",
      businessGstin: "10AAAAA0000A1Z5",
      registeredAddress: "Madhubani, Bihar",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: now,
      updatedAt: now,
    });

    productSlug = "mithila-tussar-saree-test";
    const created = await repo.createProduct(
      {
        id: "prod_icm_test",
        sellerId: seller.id,
        categoryId: "cat_ethnic",
        title: "Mithila Tussar Saree",
        slug: productSlug,
        description: "Handpainted Mithila saree",
        fabricMaterial: "Tussar Silk",
        occasion: "Festive",
        fit: "Free Size",
        careInstructions: "Dry clean only",
        moderationStatus: ProductModerationStatus.APPROVED,
        images: [],
        isActive: true,
        marketplaceListed: true,
        storeListed: true,
        taxVerificationStatus: TaxVerificationStatus.DRAFT,
        proposedHsn: "5007",
        proposedGstRate: 0.05,
        createdAt: now,
        updatedAt: now,
      },
      [
        {
          sku: "ICM-TEST-001",
          colorName: "Ivory",
          colorHex: "#FAF5EC",
          sizeName: "Free Size",
          mrp: 15000,
          price: 12500,
          availableStock: 5,
          reservedStock: 0,
        },
      ]
    );
    await repo.recordTaxDecision(created.product.id, {
      status: TaxVerificationStatus.APPROVED,
      approvedGstRate: 0.05,
      adminUserId: "u_owner1",
      reason: "Approved synthetic fixture",
    });
    variantId = created.variants[0].id;

    cust1Token = await issueToken(repo, tokenService, "u_cust1", "c1@test.local", UserRole.CUSTOMER);
    cust2Token = await issueToken(repo, tokenService, "u_cust2", "c2@test.local", UserRole.CUSTOMER);
    sellerToken = await issueToken(repo, tokenService, "u_seller1", "s1@test.local", UserRole.APPROVED_SELLER, seller.id);
    ownerToken = await issueToken(repo, tokenService, "u_owner1", "o1@test.local", UserRole.SUPER_ADMIN);
  });

  it("wires idempotent checkout, product fit, support case isolation, and paise-exact CSV statement", async () => {
    // Agent 2: Fit endpoint (real missing-measurement safe contract)
    const fitRes = await request(app).get(`/api/v1/products/${productSlug}/fit?unit=in`);
    expect(fitRes.status).toBe(200);
    expect(fitRes.body.data.available).toBe(false);
    expect(fitRes.body.data.unit).toBe("in");

    // Agent 1: Idempotent checkout (create -> replay -> conflict -> cross-account isolated)
    const payload = {
      items: [{ variantId, quantity: 1 }],
      shippingAddress: {
        recipientName: "Test Buyer",
        street: "100 Heritage Lane",
        city: "Patna",
        state: "Bihar",
        postalCode: "800001",
        country: "India",
        phone: "9876543210",
      },
      paymentMethod: "DEMO",
    };

    const first = await request(app)
      .post("/api/v1/checkout/create-order")
      .set("Authorization", `Bearer ${cust1Token}`)
      .set("Idempotency-Key", "dc031a77-317c-45cf-a74f-13945d2f1132")
      .send(payload);
    expect(first.status).toBe(201);
    const orderId = first.body.data.id;
    const orderItemId = first.body.data.subOrders[0].items[0].id;

    const replay = await request(app)
      .post("/api/v1/checkout/create-order")
      .set("Authorization", `Bearer ${cust1Token}`)
      .set("Idempotency-Key", "dc031a77-317c-45cf-a74f-13945d2f1132")
      .send(payload);
    expect(replay.status).toBe(200);
    expect(replay.body.idempotentReplay).toBe(true);
    expect(replay.body.data.id).toBe(orderId);

    const conflict = await request(app)
      .post("/api/v1/checkout/create-order")
      .set("Authorization", `Bearer ${cust1Token}`)
      .set("Idempotency-Key", "dc031a77-317c-45cf-a74f-13945d2f1132")
      .send({ ...payload, items: [{ variantId, quantity: 2 }] });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");

    // Agent 3: Contextual actions -> case creation -> private note isolation -> owner conflict/approval
    const actionsRes = await request(app)
      .get(`/api/v1/customer/orders/${orderId}/support-actions`)
      .set("Authorization", `Bearer ${cust1Token}`);
    expect(actionsRes.status).toBe(200);
    expect(actionsRes.body.data[0].actions.find((a: any) => a.issueType === "CANCELLATION_REQUEST").allowed).toBe(true);

    const caseRes = await request(app)
      .post(`/api/v1/customer/orders/${orderId}/cases`)
      .set("Authorization", `Bearer ${cust1Token}`)
      .send({
        orderItemId,
        quantity: 1,
        issueType: "CANCELLATION_REQUEST",
        description: "Ordered wrong colour by mistake.",
        idempotencyKey: "case-http-1",
      });
    expect(caseRes.status).toBe(201);
    const caseId = caseRes.body.data.id;

    const noteRes = await request(app)
      .post(`/api/v1/seller/cases/${caseId}/messages`)
      .set("Authorization", `Bearer ${sellerToken}`)
      .send({ body: "INTERNAL: warehouse hold checked", visibility: "INTERNAL_STAFF_ONLY" });
    expect(noteRes.status).toBe(201);
    const latestVersion = noteRes.body.data.version;

    const custCase = await request(app)
      .get(`/api/v1/customer/cases/${caseId}`)
      .set("Authorization", `Bearer ${cust1Token}`);
    expect(custCase.status).toBe(200);
    expect(custCase.body.data.messages.some((m: any) => m.body.includes("INTERNAL:"))).toBe(false);

    const otherCust = await request(app)
      .get(`/api/v1/customer/cases/${caseId}`)
      .set("Authorization", `Bearer ${cust2Token}`);
    expect(otherCust.status).toBe(404);

    const stale = await request(app)
      .patch(`/api/v1/admin/cases/${caseId}/decision`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ expectedVersion: 1, decision: "APPROVED", reason: "Stale check" });
    expect(stale.status).toBe(409);

    const approved = await request(app)
      .patch(`/api/v1/admin/cases/${caseId}/decision`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ expectedVersion: latestVersion, decision: "APPROVED", reason: "Confirmed pre-dispatch cancellation" });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe("RESOLVED_APPROVED");

    // Agent 4: Paise-exact seller statement & formula-safe CSV export
    const stmtRes = await request(app)
      .get("/api/v1/seller/settlements/statement")
      .set("Authorization", `Bearer ${sellerToken}`);
    expect(stmtRes.status).toBe(200);
    expect(stmtRes.body.data.currency).toBe("INR");
    expect(stmtRes.body.data.unexplainedDifferencePaise).toBe(0);
    expect(stmtRes.body.data.closingBalancePaise).toBeGreaterThan(0);

    const csvRes = await request(app)
      .get("/api/v1/seller/settlements/export.csv")
      .set("Authorization", `Bearer ${sellerToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers["cache-control"]).toBe("private, no-store");
    expect(csvRes.headers["content-type"]).toContain("text/csv");
    expect(csvRes.text).toContain("EntryID,OccurredAt,Type,DeltaINR,Currency,Note");
  });
});
