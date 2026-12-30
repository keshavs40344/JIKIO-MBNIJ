import { execFileSync } from "child_process";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import request from "supertest";
import { PrismaClient } from "@prisma/client";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaMarketplaceRepository } from "../src/database/prisma-repository.js";
import { FoundationRepository } from "../src/database/repository.js";
import { exportFoundationSnapshot, migrateSnapshotToPrisma } from "../src/database/legacy-migrator.js";
import { createApp } from "../src/server/app.js";
import { TokenService } from "../src/auth/token.service.js";
import { PasswordService } from "../src/auth/password.service.js";
import { MfaService } from "../src/auth/mfa.service.js";
import { LocalProtectedStorageProvider, SafeStorageService } from "../src/storage/storage.service.js";
import {
  DocumentType,
  UserRole,
  VerificationStatus,
} from "../src/types/auth.js";
import {
  CodCollectionStatus,
  OrderPaymentStatus,
  ProductModerationStatus,
  TaxVerificationStatus,
} from "../src/types/marketplace.js";

const REAL_PG_URL = (process.env.TEST_DATABASE_URL || "").trim();
const HAS_REAL_POSTGRES =
  Boolean(REAL_PG_URL) &&
  (REAL_PG_URL.startsWith("postgresql://") || REAL_PG_URL.startsWith("postgres://")) &&
  !REAL_PG_URL.includes("placeholder");

if (!HAS_REAL_POSTGRES) {
  console.warn(
    "[IMPL-02B SKIPPED] Real PostgreSQL verification skipped: no PostgreSQL server or TEST_DATABASE_URL configured in this environment."
  );
}

/**
 * Genuine PostgreSQL integration test suite (NO mocked PrismaClient delegates).
 * Executes only when TEST_DATABASE_URL points to a live isolated PostgreSQL instance.
 */
describe.skipIf(!HAS_REAL_POSTGRES)("IMPL-02B Real PostgreSQL Integration & Migration Verification", () => {
  let prisma: PrismaClient;
  let repo: PrismaMarketplaceRepository;
  let kycDir: string;

  const strongSecrets = {
    JWT_SECRET: crypto.randomBytes(32).toString("hex"),
    INTEGRATIONS_MASTER_KEY: crypto.randomBytes(32).toString("hex"),
    STORAGE_SIGNING_SECRET: crypto.randomBytes(32).toString("hex"),
  };

  beforeAll(async () => {
    kycDir = fs.mkdtempSync(path.join(os.tmpdir(), "impl02b-realpg-kyc-"));

    // Run real versioned SQL migration deployment twice to confirm repeatability against isolated test DB
    const REAL_DIRECT_PG_URL = (
      process.env.TEST_DIRECT_DATABASE_URL || REAL_PG_URL.replace("-pooler.", ".")
    ).trim();
    const execEnv = {
      ...process.env,
      DATABASE_URL: REAL_PG_URL,
      DIRECT_URL: REAL_DIRECT_PG_URL,
    };
    execFileSync("npx", ["prisma", "migrate", "deploy"], {
      env: execEnv,
      stdio: "pipe",
      shell: process.platform === "win32",
    });
    execFileSync("npx", ["prisma", "migrate", "deploy"], {
      env: execEnv,
      stdio: "pipe",
      shell: process.platform === "win32",
    });

    prisma = new PrismaClient({ datasources: { db: { url: REAL_PG_URL } } });
    await prisma.$connect();
    repo = new PrismaMarketplaceRepository({ prisma });
    await repo.initialize();
  }, 150_000);

  afterAll(async () => {
    if (repo) {
      await repo.disconnect();
    } else if (prisma) {
      await prisma.$disconnect();
    }
    if (kycDir) {
      fs.rmSync(kycDir, { recursive: true, force: true });
    }
  });

  it("verifies migrated PostgreSQL tables, indexes, enums, RESTRICT foreign keys, and _prisma_migrations history", async () => {
    const tables: { table_name: string }[] = await prisma.$queryRaw`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;
    `;
    const tableNames = tables.map((t) => t.table_name);
    for (const expectedTable of [
      "User",
      "CustomerProfile",
      "SellerProfile",
      "SellerDocument",
      "Category",
      "Product",
      "ProductVariant",
      "Inventory",
      "InventoryMovement",
      "Cart",
      "CartItem",
      "CustomerOrder",
      "FulfilmentSubOrder",
      "PaymentTransaction",
      "CodCollection",
      "SettlementLedger",
      "SellerSettlement",
      "SecurityAuditEvent",
      "_prisma_migrations",
    ]) {
      expect(tableNames).toContain(expectedTable);
    }

    const migrations: { migration_name: string; finished_at: Date | null }[] = await prisma.$queryRaw`
      SELECT migration_name, finished_at FROM "_prisma_migrations" ORDER BY started_at ASC;
    `;
    expect(migrations.length).toBeGreaterThanOrEqual(1);
    expect(migrations.every((m) => m.finished_at !== null)).toBe(true);

    const indexes: { indexname: string }[] = await prisma.$queryRaw`
      SELECT indexname FROM pg_indexes WHERE schemaname = 'public';
    `;
    expect(indexes.length).toBeGreaterThanOrEqual(50);

    const restrictConstraints: { conname: string }[] = await prisma.$queryRaw`
      SELECT conname FROM pg_constraint WHERE contype = 'f' AND confdeltype = 'r';
    `;
    expect(restrictConstraints.length).toBeGreaterThanOrEqual(30);
  });

  it("enforces real PostgreSQL concurrent checkout serialization, idempotent replay, rollback, COD lifecycle, and restart persistence", async () => {
    const sellerUserId = `pg_seller_u_${crypto.randomUUID().slice(0, 8)}`;
    const sellerProfileId = `pg_seller_p_${crypto.randomUUID().slice(0, 8)}`;
    const custUserId = `pg_cust_u_${crypto.randomUUID().slice(0, 8)}`;
    const adminUserId = `pg_admin_u_${crypto.randomUUID().slice(0, 8)}`;

    const passHash = await PasswordService.hash("RealPgPass2026!#");
    const rawTotp = MfaService.generateTotpSecret();

    await repo.createUser({
      id: sellerUserId,
      email: `${sellerUserId}@example.com`,
      passwordHash: passHash,
      role: UserRole.APPROVED_SELLER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await repo.createUser({
      id: custUserId,
      email: `${custUserId}@example.com`,
      passwordHash: passHash,
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await repo.createUser({
      id: adminUserId,
      email: `${adminUserId}@example.com`,
      passwordHash: passHash,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      isMfaEnabled: true,
      mfaSecret: MfaService.encryptSecret(rawTotp),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const seller = await repo.createSellerProfile({
      id: sellerProfileId,
      userId: sellerUserId,
      storeName: "Real PG Madhubani Weaves",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await repo.createSellerDocument({
      id: `doc_${crypto.randomUUID().slice(0, 8)}`,
      sellerId: seller.id,
      documentType: DocumentType.GST_CERTIFICATE,
      privateStorageKey: `kyc/${seller.id}/real-pg.pdf`,
      originalFileName: "real-pg.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 2048,
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
    });

    const createdProd = await repo.createProduct(
      {
        id: `prod_${crypto.randomUUID().slice(0, 8)}`,
        sellerId: seller.id,
        categoryId: "cat_women",
        title: "Real PG Tussar Saree",
        slug: `real-pg-saree-${crypto.randomUUID().slice(0, 8)}`,
        description: "Persisted in real PostgreSQL",
        fabricMaterial: "Silk",
        occasion: "Festive",
        fit: "Free",
        careInstructions: "Dry clean",
        moderationStatus: ProductModerationStatus.APPROVED,
        images: ["/pg.jpg"],
        isActive: true,
        proposedHsn: "5007",
        proposedGstRate: 0.05,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      [
        { sku: `PG-LAST-${crypto.randomUUID().slice(0, 6)}`, colorName: "Red", colorHex: "#DC2626", sizeName: "Free", mrp: 5000, price: 4000, availableStock: 1, reservedStock: 0 },
        { sku: `PG-MULTI-${crypto.randomUUID().slice(0, 6)}`, colorName: "Gold", colorHex: "#D97706", sizeName: "Free", mrp: 5000, price: 4000, availableStock: 4, reservedStock: 0 },
      ]
    );
    await repo.recordTaxDecision(createdProd.product.id, {
      status: TaxVerificationStatus.APPROVED,
      approvedGstRate: 0.05,
      adminUserId,
    });

    const lastUnit = createdProd.variants[0];
    const multiUnit = createdProd.variants[1];
    const addr = {
      recipientName: "PG Buyer",
      street: "Gandhi Chowk",
      city: "Madhubani",
      state: "Bihar",
      postalCode: "847211",
      country: "India",
      phone: "9876543210",
    };

    // Persistent Cart round-trip
    await repo.upsertCustomerCart(custUserId, [{ variantId: multiUnit.id, quantity: 2 }]);
    expect(await repo.getCustomerCart(custUserId)).toEqual([{ variantId: multiUnit.id, quantity: 2 }]);
    await repo.clearCustomerCart(custUserId);

    // Concurrent race against real PostgreSQL Serializable locks on final 1 unit
    const [raceA, raceB] = await Promise.allSettled([
      repo.createCustomerOrder(custUserId, `${custUserId}@example.com`, [{ variantId: lastUnit.id, quantity: 1 }], addr),
      repo.createCustomerOrder(custUserId, `${custUserId}@example.com`, [{ variantId: lastUnit.id, quantity: 1 }], addr),
    ]);
    const fulfilledCount = [raceA, raceB].filter((r) => r.status === "fulfilled").length;
    expect(
      fulfilledCount,
      `raceA=${raceA.status}:${raceA.status === "rejected" ? raceA.reason?.message : "ok"} | raceB=${raceB.status}:${raceB.status === "rejected" ? raceB.reason?.message : "ok"}`
    ).toBe(1);
    expect([raceA, raceB].filter((r) => r.status === "rejected").length).toBe(1);
    expect((await repo.findVariantById(lastUnit.id))?.availableStock).toBe(0);

    // Multi-item rollback against real PG
    await expect(
      repo.createCustomerOrder(
        custUserId,
        `${custUserId}@example.com`,
        [{ variantId: multiUnit.id, quantity: 1 }, { variantId: lastUnit.id, quantity: 1 }],
        addr
      )
    ).rejects.toThrow();
    expect((await repo.findVariantById(multiUnit.id))?.availableStock).toBe(4);

    // COD collection lifecycle + idempotent duplicate remittance
    const codOrder = await repo.createCustomerOrder(
      custUserId,
      `${custUserId}@example.com`,
      [{ variantId: multiUnit.id, quantity: 1 }],
      addr,
      OrderPaymentStatus.PENDING,
      { paymentMethod: "COD", idempotencyKey: `pg-cod-${crypto.randomUUID()}` }
    );
    const rem1 = await repo.updateCodCollectionStatus(codOrder.id, CodCollectionStatus.REMITTED_TO_PLATFORM, { collectedAmount: codOrder.totalAmount });
    const rem2 = await repo.updateCodCollectionStatus(codOrder.id, CodCollectionStatus.REMITTED_TO_PLATFORM, { collectedAmount: codOrder.totalAmount });
    expect(rem1.isDuplicate).toBe(false);
    expect(rem2.isDuplicate).toBe(true);

    // Checkout idempotency against real PostgreSQL unique constraint
    const stockBeforeIdem = (await repo.findVariantById(multiUnit.id))!.availableStock;
    const sharedIdemKey = `pg-idem-${crypto.randomUUID()}`;
    const idem1 = await repo.createCustomerOrder(
      custUserId,
      `${custUserId}@example.com`,
      [{ variantId: multiUnit.id, quantity: 1 }],
      addr,
      OrderPaymentStatus.PAID,
      { idempotencyKey: sharedIdemKey }
    );
    const idem2 = await repo.createCustomerOrder(
      custUserId,
      `${custUserId}@example.com`,
      [{ variantId: multiUnit.id, quantity: 1 }],
      addr,
      OrderPaymentStatus.PAID,
      { idempotencyKey: sharedIdemKey }
    );
    expect(idem2.id).toBe(idem1.id);
    expect((await repo.findVariantById(multiUnit.id))?.availableStock).toBe(stockBeforeIdem - 1);

    // Restart persistence via brand-new PrismaClient & Repository + HTTP /api/v1/ready + DB outage recovery
    await repo.disconnect();

    const rebootedPrisma = new PrismaClient({ datasources: { db: { url: REAL_PG_URL } } });
    await rebootedPrisma.$connect();
    const rebootedRepo = new PrismaMarketplaceRepository({ prisma: rebootedPrisma });
    await rebootedRepo.initialize();

    const adminAfterRestart = await rebootedRepo.findUserById(adminUserId);
    expect(MfaService.decryptSecret(adminAfterRestart!.mfaSecret!)).toBe(rawTotp);
    expect(await rebootedRepo.getSellerBalance(seller.id)).toBeGreaterThan(0);

    const tokenService = new TokenService(strongSecrets.JWT_SECRET, "15m");
    const storageService = new SafeStorageService(new LocalProtectedStorageProvider(kycDir, strongSecrets.STORAGE_SIGNING_SECRET));
    const app = createApp({ repo: rebootedRepo, tokenService, storageService });
    expect((await request(app).get("/api/v1/ready")).status).toBe(200);

    // Simulate unreachable DB client cleanly
    const brokenPrisma = new PrismaClient({
      datasources: { db: { url: "postgresql://bad:bad@127.0.0.1:59999/unreachable?connect_timeout=1&pool_timeout=2" } },
    });
    const degradedApp = createApp({
      repo: new PrismaMarketplaceRepository({ prisma: brokenPrisma }),
      tokenService,
      storageService,
    });
    expect((await request(degradedApp).get("/api/v1/ready")).status).toBe(503);
    await brokenPrisma.$disconnect();

    // Legacy migrator dry-run, real import, and idempotent repeatability against real PG
    const legacyRepo = new FoundationRepository();
    const migUserId = `pg_mig_u_${crypto.randomUUID().slice(0, 8)}`;
    await legacyRepo.createUser({
      id: migUserId,
      email: `${migUserId}@example.com`,
      passwordHash: passHash,
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const snap = exportFoundationSnapshot(legacyRepo);
    const migDry = await migrateSnapshotToPrisma(snap, rebootedRepo, { dryRun: true });
    expect(migDry.dryRun).toBe(true);
    expect(migDry.entityCounts.users.inserted).toBe(1);
    expect(await rebootedRepo.findUserById(migUserId)).toBeNull();

    const mig1 = await migrateSnapshotToPrisma(snap, rebootedRepo);
    expect(mig1.entityCounts.users.inserted).toBe(1);
    const mig2 = await migrateSnapshotToPrisma(snap, rebootedRepo);
    expect(mig2.entityCounts.categories.inserted).toBe(0);
    expect(mig2.entityCounts.users.inserted).toBe(0);
    expect(mig2.entityCounts.users.skippedDuplicate).toBe(1);

    await rebootedRepo.disconnect();
  }, 180_000);
});
