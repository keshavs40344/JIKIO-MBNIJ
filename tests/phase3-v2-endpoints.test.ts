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

describe("Phase 3 (v2): Durable schema APIs, recommendations, compare, metrics & reconciliation", () => {
  let repo: FoundationRepository;
  let tokenService: TokenService;
  let app: any;
  let custToken: string;
  let ownerToken: string;
  let p1Id: string;
  let p2Id: string;

  beforeEach(async () => {
    repo = new FoundationRepository();
    tokenService = new TokenService("test-jwt-secret-min-32-chars-phase3-v2-suite", "15m");
    app = createApp({
      repo,
      tokenService,
      sessionManager: new SessionManager(repo),
      storageService: new SafeStorageService(new LocalProtectedStorageProvider()),
      auditLogger: new AuditLogger(repo),
      allowSimulatedCheckout: true,
    });

    const pw = await PasswordService.hash("TestPass2026!#");
    const now = new Date();
    await repo.createUser({ id: "v2_cust", email: "c@v2.local", phone: "+919000000011", passwordHash: pw, role: UserRole.CUSTOMER, isActive: true, isMfaEnabled: false, createdAt: now, updatedAt: now });
    await repo.createUser({ id: "v2_seller_u", email: "s@v2.local", phone: "+919000000012", passwordHash: pw, role: UserRole.APPROVED_SELLER, isActive: true, isMfaEnabled: false, createdAt: now, updatedAt: now });
    await repo.createUser({ id: "v2_owner", email: "o@v2.local", phone: "+919000000013", passwordHash: pw, role: UserRole.SUPER_ADMIN, isActive: true, isMfaEnabled: false, createdAt: now, updatedAt: now });

    const seller = await repo.createSellerProfile({
      id: "v2_seller",
      userId: "v2_seller_u",
      storeName: "ICM Madhubani v2",
      storeSlug: "icm-madhubani-v2",
      businessGstin: "10AAAAA0000A1Z5",
      registeredAddress: "Madhubani, Bihar",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: now,
      updatedAt: now,
    });

    const p1 = await repo.createProduct(
      {
        id: "v2_p1",
        sellerId: seller.id,
        categoryId: "cat_ethnic",
        title: "Mithila Tussar Saree",
        slug: "mithila-tussar-v2",
        description: "Handpainted saree",
        fabricMaterial: "Tussar Silk",
        occasion: "Festive",
        fit: "Free Size",
        careInstructions: "Dry clean",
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
      [{ sku: "V2-SKU-1", colorName: "Ivory", colorHex: "#FAF5EC", sizeName: "Free Size", mrp: 15000, price: 12500, availableStock: 2, reservedStock: 0 }]
    );
    const p2 = await repo.createProduct(
      {
        id: "v2_p2",
        sellerId: seller.id,
        categoryId: "cat_ethnic",
        title: "Banarasi Tussar Dupatta",
        slug: "banarasi-tussar-v2",
        description: "Matching tussar silk weave",
        fabricMaterial: "Tussar Silk",
        occasion: "Festive",
        fit: "Free Size",
        careInstructions: "Dry clean",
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
      [{ sku: "V2-SKU-2", colorName: "Gold", colorHex: "#D4AF37", sizeName: "Free Size", mrp: 6000, price: 4800, availableStock: 4, reservedStock: 0 }]
    );

    await repo.recordTaxDecision(p1.product.id, { status: TaxVerificationStatus.APPROVED, approvedGstRate: 0.05, adminUserId: "v2_owner", reason: "OK" });
    await repo.recordTaxDecision(p2.product.id, { status: TaxVerificationStatus.APPROVED, approvedGstRate: 0.05, adminUserId: "v2_owner", reason: "OK" });

    p1Id = p1.product.id;
    p2Id = p2.product.id;
    custToken = await issueToken(repo, tokenService, "v2_cust", "c@v2.local", UserRole.CUSTOMER);
    ownerToken = await issueToken(repo, tokenService, "v2_owner", "o@v2.local", UserRole.SUPER_ADMIN);
  });

  it("enforces owner access boundaries and serves v2 discovery, metrics, discrepancy, and reconciliation APIs", async () => {
    // Unauthorized customer blocked from owner v2 endpoints
    expect((await request(app).get("/api/v1/admin/commerce/stock-discrepancy").set("Authorization", `Bearer ${custToken}`)).status).toBe(403);
    expect((await request(app).get("/api/v1/admin/cases/metrics").set("Authorization", `Bearer ${custToken}`)).status).toBe(403);
    expect((await request(app).get("/api/v1/admin/finance/reconciliation").set("Authorization", `Bearer ${custToken}`)).status).toBe(403);

    // Agent 1 v2: Stock discrepancy report (read-only)
    const disc = await request(app).get("/api/v1/admin/commerce/stock-discrepancy").set("Authorization", `Bearer ${ownerToken}`);
    expect(disc.status).toBe(200);
    expect(disc.body.data.scannedVariants).toBeGreaterThanOrEqual(2);
    expect(disc.body.data.discrepancies).toHaveLength(0);

    // Agent 2 v2: Deterministic recommendations & compare
    const recs = await request(app).get("/api/v1/products/mithila-tussar-v2/recommendations");
    expect(recs.status).toBe(200);
    expect(recs.body.data.length).toBeGreaterThanOrEqual(1);
    expect(recs.body.data.length).toBeLessThanOrEqual(3);
    expect(recs.body.data.some((r: any) => r.product.id === p2Id)).toBe(true);
    expect(recs.body.data[0].reason).toContain("Tussar Silk");

    const cmp = await request(app).post("/api/v1/products/compare").send({ productIds: [p1Id, p2Id] });
    expect(cmp.status).toBe(200);
    expect(cmp.body.data.count).toBe(2);

    const dupCmp = await request(app).post("/api/v1/products/compare").send({ productIds: [p1Id, p1Id] });
    expect(dupCmp.status).toBe(400);

    // Agent 3 v2: Metrics return null for insufficient response/resolution data (no fabricated SLA)
    const metrics = await request(app).get("/api/v1/admin/cases/metrics").set("Authorization", `Bearer ${ownerToken}`);
    expect(metrics.status).toBe(200);
    expect(metrics.body.data.totalCases).toBe(0);
    expect(metrics.body.data.avgFirstResponseMs).toBeNull();
    expect(metrics.body.data.avgResolutionMs).toBeNull();

    // Agent 4 v2: Owner reconciliation desk
    const recon = await request(app).get("/api/v1/admin/finance/reconciliation").set("Authorization", `Bearer ${ownerToken}`);
    expect(recon.status).toBe(200);
    expect(recon.body.data.sellerCount).toBeGreaterThanOrEqual(1);
    expect(recon.body.data.balanced).toBe(true);
  });
});
