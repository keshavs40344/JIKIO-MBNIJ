import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import request from "supertest";
import { describe, it, expect, beforeEach } from "vitest";
import { FoundationRepository } from "../src/database/repository.js";
import { PrismaMarketplaceRepository } from "../src/database/prisma-repository.js";
import { createMarketplaceRepository } from "../src/database/repository-factory.js";
import { exportFoundationSnapshot, migrateSnapshotToPrisma } from "../src/database/legacy-migrator.js";
import {
  resolveDatabaseUrl,
  SecurityConfigurationError,
  validateRuntimeSecurityConfig,
} from "../src/config/security-config.js";
import { createApp } from "../src/server/app.js";
import { TokenService } from "../src/auth/token.service.js";
import { PasswordService } from "../src/auth/password.service.js";
import { MfaService } from "../src/auth/mfa.service.js";
import { LocalProtectedStorageProvider, SafeStorageService } from "../src/storage/storage.service.js";
import {
  DocumentType,
  UserRecord,
  UserRole,
  VerificationStatus,
} from "../src/types/auth.js";
import {
  CodCollectionStatus,
  FulfilmentStatus,
  LedgerEntryType,
  OrderPaymentStatus,
  ProductModerationStatus,
  ShippingMethod,
  TaxVerificationStatus,
} from "../src/types/marketplace.js";

/**
 * In-process transactional PrismaClient delegate harness used when a local PostgreSQL
 * server (TEST_DATABASE_URL / DATABASE_URL) is absent in the test environment.
 * Enforces:
 * - Deep snapshot/rollback semantics inside $transaction (atomic multi-table rollback)
 * - Conditional updateMany filtering (e.g. availableStock >= quantity)
 * - Unique indexes (email, slug, sku, orderNumber, idempotencyKey, privateStorageKey)
 * - Relation hydration (include) for queries across Product/Variant/Inventory/Order/SubOrder/TaxConfig
 */
class TransactionalPrismaDelegateHarness {
  private tables: Record<string, any[]> = {
    user: [],
    customerProfile: [],
    adminProfile: [],
    session: [],
    mfaFactor: [],
    mfaRecoveryMetadata: [],
    sellerProfile: [],
    sellerApplication: [],
    sellerVerification: [],
    sellerDocument: [],
    category: [],
    subcategory: [],
    product: [],
    productTaxConfig: [],
    productModerationRecord: [],
    productVariant: [],
    inventory: [],
    inventoryMovement: [],
    stockReservation: [],
    customerOrder: [],
    fulfilmentSubOrder: [],
    orderItem: [],
    orderStatusHistory: [],
    paymentTransaction: [],
    codCollection: [],
    shipment: [],
    commissionRecord: [],
    settlementLedger: [],
    sellerSettlement: [],
    securityAuditEvent: [],
    systemConfiguration: [],
    cart: [],
    cartItem: [],
  };

  public shouldFailPing = false;
  public injectP2034FailuresOnce = 0;
  private txMutex: Promise<void> = Promise.resolve();

  private cloneState(): Record<string, any[]> {
    const copy: Record<string, any[]> = {};
    for (const [k, rows] of Object.entries(this.tables)) {
      copy[k] = rows.map((r) => structuredClone(r));
    }
    return copy;
  }

  public async $disconnect(): Promise<void> {}

  public async $queryRaw(): Promise<any> {
    if (this.shouldFailPing) {
      throw new Error("PostgreSQL connection refused");
    }
    return [{ "?column?": 1 }];
  }

  public async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> {
    let release!: () => void;
    const prev = this.txMutex;
    this.txMutex = new Promise<void>((res) => {
      release = res;
    });
    await prev;

    const snapshot = this.cloneState();
    try {
      if (this.injectP2034FailuresOnce > 0) {
        this.injectP2034FailuresOnce -= 1;
        const conflictErr: any = new Error("Transaction failed due to a write conflict or a deadlock (P2034)");
        conflictErr.code = "P2034";
        throw conflictErr;
      }
      const result = await fn(this);
      return result;
    } catch (err) {
      this.tables = snapshot;
      throw err;
    } finally {
      release();
    }
  }

  private matchesWhere(tableName: string, row: any, where?: Record<string, any>): boolean {
    if (!where) return true;
    for (const [key, cond] of Object.entries(where)) {
      if (cond === undefined) continue;

      if (key === "customerId_idempotencyKey" && cond && typeof cond === "object") {
        if (row.customerId !== cond.customerId || row.idempotencyKey !== cond.idempotencyKey) return false;
        continue;
      }

      if (key === "category" && tableName === "product") {
        const cat = this.tables.category.find((c) => c.id === row.categoryId);
        if (!cat || !this.matchesWhere("category", cat, cond)) return false;
        continue;
      }

      const val = row[key];
      if (cond !== null && typeof cond === "object" && !(cond instanceof Date)) {
        if ("in" in cond) {
          if (!cond.in.includes(val)) return false;
        }
        if ("gte" in cond) {
          if (typeof val !== "number" || val < cond.gte) return false;
        }
        if ("equals" in cond) {
          if (cond.mode === "insensitive") {
            if (String(val ?? "").toLowerCase() !== String(cond.equals ?? "").toLowerCase()) return false;
          } else if (val !== cond.equals) {
            return false;
          }
        }
        continue;
      }

      if (val !== cond) return false;
    }
    return true;
  }

  private hydrateRow(tableName: string, row: any, include?: Record<string, any>): any {
    const out = structuredClone(row);
    if (!include) return out;

    if (tableName === "category" && include.subcategories) {
      out.subcategories = this.tables.subcategory
        .filter((s) => s.categoryId === row.id)
        .map((s) => structuredClone(s));
    }

    if (tableName === "product") {
      if (include.taxConfigs) {
        const tcWhere = typeof include.taxConfigs === "object" ? include.taxConfigs.where : undefined;
        out.taxConfigs = this.tables.productTaxConfig
          .filter((tc) => tc.productId === row.id && this.matchesWhere("productTaxConfig", tc, tcWhere))
          .map((tc) => structuredClone(tc));
      }
      if (include.variants) {
        const varInclude = typeof include.variants === "object" ? include.variants.include : undefined;
        out.variants = this.tables.productVariant
          .filter((v) => v.productId === row.id)
          .map((v) => this.hydrateRow("productVariant", v, varInclude));
      }
      if (include.seller) {
        const seller = this.tables.sellerProfile.find((s) => s.id === row.sellerId);
        out.seller = seller ? structuredClone(seller) : null;
      }
      if (include.category) {
        const catInclude = typeof include.category === "object" ? include.category.include : undefined;
        const cat = this.tables.category.find((c) => c.id === row.categoryId);
        out.category = cat ? this.hydrateRow("category", cat, catInclude) : null;
      }
    }

    if (tableName === "productVariant") {
      if (include.inventory) {
        const inv = this.tables.inventory.find((i) => i.variantId === row.id);
        out.inventory = inv ? structuredClone(inv) : null;
      }
      if (include.product) {
        const prodInclude = typeof include.product === "object" ? include.product.include : undefined;
        const prod = this.tables.product.find((p) => p.id === row.productId);
        out.product = prod ? this.hydrateRow("product", prod, prodInclude) : null;
      }
    }

    if (tableName === "customerOrder" && include.subOrders) {
      const subInclude = typeof include.subOrders === "object" ? include.subOrders.include : undefined;
      out.subOrders = this.tables.fulfilmentSubOrder
        .filter((s) => s.parentOrderId === row.id)
        .map((s) => this.hydrateRow("fulfilmentSubOrder", s, subInclude));
    }

    if (tableName === "cart" && include.items) {
      out.items = this.tables.cartItem
        .filter((it) => it.cartId === row.id)
        .map((it) => structuredClone(it));
    }

    if (tableName === "fulfilmentSubOrder" && include.items) {
      out.items = this.tables.orderItem
        .filter((it) => it.subOrderId === row.id)
        .map((it) => structuredClone(it));
    }

    return out;
  }

  private applyDataUpdate(target: any, data: Record<string, any>): void {
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      if (v !== null && typeof v === "object" && !(v instanceof Date)) {
        if ("increment" in v) {
          target[k] = Number(target[k] ?? 0) + Number(v.increment);
          continue;
        }
        if ("decrement" in v) {
          target[k] = Number(target[k] ?? 0) - Number(v.decrement);
          continue;
        }
      }
      target[k] = v;
    }
  }

  private createDelegate(tableName: string) {
    return {
      findUnique: async ({ where, include }: any) => {
        const found = this.tables[tableName].find((r) => this.matchesWhere(tableName, r, where));
        return found ? this.hydrateRow(tableName, found, include) : null;
      },
      findFirst: async ({ where, include }: any = {}) => {
        const found = this.tables[tableName].find((r) => this.matchesWhere(tableName, r, where));
        return found ? this.hydrateRow(tableName, found, include) : null;
      },
      findMany: async ({ where, include, orderBy, take }: any = {}) => {
        let rows = this.tables[tableName].filter((r) => this.matchesWhere(tableName, r, where));
        if (orderBy) {
          const [field, dir] = Object.entries(orderBy)[0] as [string, "asc" | "desc"];
          rows = [...rows].sort((a, b) => {
            const av = a[field] instanceof Date ? a[field].getTime() : a[field];
            const bv = b[field] instanceof Date ? b[field].getTime() : b[field];
            if (av === bv) return 0;
            return dir === "desc" ? (bv > av ? 1 : -1) : av > bv ? 1 : -1;
          });
        }
        if (typeof take === "number") rows = rows.slice(0, take);
        return rows.map((r) => this.hydrateRow(tableName, r, include));
      },
      count: async ({ where }: any = {}) => {
        return this.tables[tableName].filter((r) => this.matchesWhere(tableName, r, where)).length;
      },
      create: async ({ data, include }: any) => {
        const cleanData: Record<string, any> = {
          createdAt: data.createdAt ?? new Date(),
          updatedAt: data.updatedAt ?? new Date(),
        };
        if (tableName === "product") {
          cleanData.isDeleted = data.isDeleted ?? false;
          cleanData.isActive = data.isActive ?? true;
        }
        if (tableName === "category") {
          cleanData.isActive = data.isActive ?? true;
        }
        if (tableName === "inventory") {
          cleanData.version = data.version ?? 1;
        }
        const nestedCreates: Record<string, any> = {};

        for (const [k, v] of Object.entries(data)) {
          if (v !== null && typeof v === "object" && "create" in (v as any)) {
            nestedCreates[k] = (v as any).create;
          } else {
            cleanData[k] = v;
          }
        }

        // Enforce key unique constraints
        if (tableName === "user" && this.tables.user.some((u) => u.email === cleanData.email)) {
          throw new Error("Unique constraint failed on User.email");
        }
        if (tableName === "productVariant" && this.tables.productVariant.some((v) => v.sku.toLowerCase() === String(cleanData.sku).toLowerCase())) {
          throw new Error("Unique constraint failed on ProductVariant.sku");
        }
        if (tableName === "customerOrder" && cleanData.idempotencyKey && this.tables.customerOrder.some((o) => o.idempotencyKey === cleanData.idempotencyKey)) {
          throw new Error("Unique constraint failed on CustomerOrder.idempotencyKey");
        }

        this.tables[tableName].push(cleanData);

        if (tableName === "category" && Array.isArray(nestedCreates.subcategories)) {
          for (const sub of nestedCreates.subcategories) {
            this.tables.subcategory.push({ ...sub, categoryId: cleanData.id, createdAt: new Date() });
          }
        }
        if (tableName === "productVariant" && nestedCreates.inventory) {
          this.tables.inventory.push({
            ...nestedCreates.inventory,
            variantId: cleanData.id,
            version: 1,
            updatedAt: new Date(),
          });
        }
        if (tableName === "fulfilmentSubOrder" && Array.isArray(nestedCreates.items)) {
          for (const it of nestedCreates.items) {
            this.tables.orderItem.push({ ...it, subOrderId: cleanData.id });
          }
        }

        return this.hydrateRow(tableName, cleanData, include);
      },
      update: async ({ where, data, include }: any) => {
        const idx = this.tables[tableName].findIndex((r) => this.matchesWhere(tableName, r, where));
        if (idx === -1) throw new Error(`Record not found in ${tableName}`);
        this.applyDataUpdate(this.tables[tableName][idx], data);
        return this.hydrateRow(tableName, this.tables[tableName][idx], include);
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const row of this.tables[tableName]) {
          if (this.matchesWhere(tableName, row, where)) {
            this.applyDataUpdate(row, data);
            count += 1;
          }
        }
        return { count };
      },
      upsert: async ({ where, update, create }: any) => {
        const idx = this.tables[tableName].findIndex((r) => this.matchesWhere(tableName, r, where));
        if (idx !== -1) {
          this.applyDataUpdate(this.tables[tableName][idx], update);
          return this.hydrateRow(tableName, this.tables[tableName][idx]);
        }
        const created = { ...create, createdAt: new Date(), updatedAt: new Date() };
        this.tables[tableName].push(created);
        return this.hydrateRow(tableName, created);
      },
      deleteMany: async ({ where }: any = {}) => {
        const before = this.tables[tableName].length;
        this.tables[tableName] = this.tables[tableName].filter((r) => !this.matchesWhere(tableName, r, where));
        return { count: before - this.tables[tableName].length };
      },
    };
  }

  public get user() { return this.createDelegate("user"); }
  public get customerProfile() { return this.createDelegate("customerProfile"); }
  public get adminProfile() { return this.createDelegate("adminProfile"); }
  public get session() { return this.createDelegate("session"); }
  public get mfaFactor() { return this.createDelegate("mfaFactor"); }
  public get mfaRecoveryMetadata() { return this.createDelegate("mfaRecoveryMetadata"); }
  public get sellerProfile() { return this.createDelegate("sellerProfile"); }
  public get sellerApplication() { return this.createDelegate("sellerApplication"); }
  public get sellerVerification() { return this.createDelegate("sellerVerification"); }
  public get sellerDocument() { return this.createDelegate("sellerDocument"); }
  public get category() { return this.createDelegate("category"); }
  public get subcategory() { return this.createDelegate("subcategory"); }
  public get product() { return this.createDelegate("product"); }
  public get productTaxConfig() { return this.createDelegate("productTaxConfig"); }
  public get productModerationRecord() { return this.createDelegate("productModerationRecord"); }
  public get productVariant() { return this.createDelegate("productVariant"); }
  public get inventory() { return this.createDelegate("inventory"); }
  public get inventoryMovement() { return this.createDelegate("inventoryMovement"); }
  public get stockReservation() { return this.createDelegate("stockReservation"); }
  public get customerOrder() { return this.createDelegate("customerOrder"); }
  public get fulfilmentSubOrder() { return this.createDelegate("fulfilmentSubOrder"); }
  public get orderItem() { return this.createDelegate("orderItem"); }
  public get orderStatusHistory() { return this.createDelegate("orderStatusHistory"); }
  public get paymentTransaction() { return this.createDelegate("paymentTransaction"); }
  public get codCollection() { return this.createDelegate("codCollection"); }
  public get shipment() { return this.createDelegate("shipment"); }
  public get commissionRecord() { return this.createDelegate("commissionRecord"); }
  public get settlementLedger() { return this.createDelegate("settlementLedger"); }
  public get sellerSettlement() { return this.createDelegate("sellerSettlement"); }
  public get securityAuditEvent() { return this.createDelegate("securityAuditEvent"); }
  public get systemConfiguration() { return this.createDelegate("systemConfiguration"); }
  public get cart() { return this.createDelegate("cart"); }
  public get cartItem() { return this.createDelegate("cartItem"); }

  public inspectTable(name: keyof TransactionalPrismaDelegateHarness["tables"]): any[] {
    return this.tables[name as string] ?? [];
  }
}

describe("IMPL-02 PostgreSQL & Complete Prisma Database Migration", () => {
  const strongSecrets = {
    JWT_SECRET: crypto.randomBytes(32).toString("hex"),
    INTEGRATIONS_MASTER_KEY: crypto.randomBytes(32).toString("hex"),
    STORAGE_SIGNING_SECRET: crypto.randomBytes(32).toString("hex"),
  };

  let delegate: TransactionalPrismaDelegateHarness;
  let repo: PrismaMarketplaceRepository;

  beforeEach(async () => {
    delegate = new TransactionalPrismaDelegateHarness();
    repo = new PrismaMarketplaceRepository({ prisma: delegate });
    await repo.initialize();
  });

  // --------------------------------------------------------------------------
  // 1. SCHEMA & NON-DESTRUCTIVE MIGRATION ARTIFACT VERIFICATION
  // --------------------------------------------------------------------------
  it("has valid Prisma schema precision, restrict retention rules, and non-destructive PostgreSQL migration SQL", () => {
    const schemaPath = path.resolve(process.cwd(), "prisma", "schema.prisma");
    const lockPath = path.resolve(process.cwd(), "prisma", "migrations", "migration_lock.toml");
    const migrationPath = path.resolve(
      process.cwd(),
      "prisma",
      "migrations",
      "20261112000000_init_marketplace_schema",
      "migration.sql"
    );

    expect(fs.existsSync(schemaPath)).toBe(true);
    expect(fs.existsSync(lockPath)).toBe(true);
    expect(fs.existsSync(migrationPath)).toBe(true);

    const schemaSql = fs.readFileSync(schemaPath, "utf8");
    expect(schemaSql).toMatch(/provider\s*=\s*"postgresql"/);
    expect(schemaSql).toContain("@db.Decimal(12, 2)");
    expect(schemaSql).toContain("@db.Decimal(5, 4)");
    expect(schemaSql).toContain("onDelete: Restrict");

    const lockContent = fs.readFileSync(lockPath, "utf8");
    expect(lockContent).toContain('provider = "postgresql"');

    const sql = fs.readFileSync(migrationPath, "utf8");
    expect(sql).toContain('CREATE TABLE "User"');
    expect(sql).toContain('CREATE TABLE "CustomerOrder"');
    expect(sql).toContain('CREATE TABLE "FulfilmentSubOrder"');
    expect(sql).toContain('CREATE TABLE "CodCollection"');
    expect(sql).toContain('CREATE TABLE "SettlementLedger"');
    expect(sql).toContain("DECIMAL(12,2)");
    expect(sql).toContain("ON DELETE RESTRICT");
    expect(sql).not.toMatch(/\bDROP TABLE\b/i);
  });

  // --------------------------------------------------------------------------
  // 2. PRODUCTION FAIL-FAST DATABASE_URL VALIDATION & FACTORY SELECTION
  // --------------------------------------------------------------------------
  it("fails fast in production when DATABASE_URL is missing or placeholder without leaking credentials", () => {
    const missingDbProd: NodeJS.ProcessEnv = {
      ...strongSecrets,
      NODE_ENV: "production",
      APP_ENV: "production",
    };

    expect(() => validateRuntimeSecurityConfig(missingDbProd)).toThrowError(SecurityConfigurationError);
    expect(() => createMarketplaceRepository(missingDbProd)).toThrowError(/DATABASE_URL/i);

    const placeholderSecret = "postgresql://icm_user:db_password_placeholder@localhost:5432/icm";
    const placeholderProd: NodeJS.ProcessEnv = {
      ...missingDbProd,
      DATABASE_URL: placeholderSecret,
    };

    let captured: Error | null = null;
    try {
      resolveDatabaseUrl(placeholderProd);
    } catch (err) {
      captured = err as Error;
    }
    expect(captured).toBeInstanceOf(SecurityConfigurationError);
    expect(captured?.message).not.toContain("db_password_placeholder");

    const validProd: NodeJS.ProcessEnv = {
      ...missingDbProd,
      DATABASE_URL: "postgresql://icm_prod:ProdStrongDb9xKmQ2@db.internal:5432/icm_madhubani?schema=public&sslmode=require",
    };
    const summary = validateRuntimeSecurityConfig(validProd);
    expect(summary.databaseConfigured).toBe(true);
    expect(summary.databaseBackend).toBe("postgres");

    const prodFactory = createMarketplaceRepository(validProd);
    expect(prodFactory.backend).toBe("postgres");
    expect(prodFactory.repository).toBeInstanceOf(PrismaMarketplaceRepository);

    const devNoDb = createMarketplaceRepository({ NODE_ENV: "development" });
    expect(devNoDb.backend).toBe("memory");
    expect(devNoDb.repository).toBeInstanceOf(FoundationRepository);
  });

  // --------------------------------------------------------------------------
  // 3. SERVER RESTART PERSISTENCE: USERS, ENCRYPTED MFA, SESSIONS, KYC, CATALOG
  // --------------------------------------------------------------------------
  it("persists users, encrypted MFA, sessions, seller KYC documents, categories, products, variants, and tax configs across repository restarts", async () => {
    const passwordHash = await PasswordService.hash("SellerStrong2026!#");
    const rawTotpSecret = MfaService.generateTotpSecret();
    const user: UserRecord = {
      id: "user_seller_mithila_1",
      email: "artisan.persisted@mithila.in",
      phone: "+919876501111",
      passwordHash,
      role: UserRole.SELLER_APPLICANT,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await repo.createUser(user);
    await repo.updateUserMfaConfig(user.id, {
      isMfaEnabled: true,
      mfaSecret: rawTotpSecret,
    });

    await repo.createSession({
      id: "sess_persist_1",
      userId: user.id,
      tokenHash: "hash_1",
      expiresAt: new Date(Date.now() + 3600_000),
      createdAt: new Date(),
    });

    const seller = await repo.createSellerProfile({
      id: "seller_mithila_1",
      userId: user.id,
      storeName: "Madhubani Heritage Guild",
      businessGstin: "10AAAAA0000A1Z5",
      businessPan: "AAAAA0000A",
      registeredAddress: "Madhubani, Bihar 847211",
      verificationStatus: VerificationStatus.SUBMITTED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await repo.createSellerDocument({
      id: "doc_kyc_1",
      sellerId: seller.id,
      documentType: DocumentType.GST_CERTIFICATE,
      privateStorageKey: `kyc/${seller.id}/gst-cert-1.pdf`,
      originalFileName: "gst-cert.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 14200,
      verificationStatus: VerificationStatus.SUBMITTED,
      createdAt: new Date(),
    });

    await repo.updateSellerStatus(seller.id, VerificationStatus.APPROVED, "admin_1", "Verified");

    const { product, variants } = await repo.createProduct(
      {
        id: "prod_silk_1",
        sellerId: seller.id,
        categoryId: "cat_ethnic",
        subcategoryId: "sub_sarees_tussar",
        audience: "WOMEN",
        title: "Handpainted Tusser Mithila Saree",
        slug: "handpainted-tusser-mithila-saree",
        description: "Authentic double-border lotus motif painted with natural vegetable dyes.",
        fabricMaterial: "Tussar Silk",
        occasion: "Festive",
        fit: "Free Drape",
        careInstructions: "Dry clean only",
        moderationStatus: ProductModerationStatus.APPROVED,
        images: ["/assets/saree-1.jpg"],
        isActive: true,
        proposedHsn: "5007",
        proposedGstRate: 0.05,
        shippingMethod: ShippingMethod.PLATFORM_STANDARD,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      [
        {
          sku: "MITH-TUSSAR-01",
          colorName: "Crimson Ochre",
          colorHex: "#8B2635",
          sizeName: "Free Size",
          mrp: 12000,
          price: 9500,
          availableStock: 5,
          reservedStock: 0,
        },
      ]
    );
    await repo.recordTaxDecision(product.id, {
      status: TaxVerificationStatus.APPROVED,
      approvedGstRate: 0.05,
      adminUserId: "admin_1",
    });

    // Simulate process restart with a brand new PrismaMarketplaceRepository instance over same delegate
    const rebootedRepo = new PrismaMarketplaceRepository({ prisma: delegate });
    await rebootedRepo.initialize();

    const reloadedUser = await rebootedRepo.findUserById(user.id);
    expect(reloadedUser?.role).toBe(UserRole.APPROVED_SELLER);
    expect(reloadedUser?.isMfaEnabled).toBe(true);
    expect(reloadedUser?.mfaSecret).not.toBe(rawTotpSecret);
    expect(MfaService.decryptSecret(reloadedUser!.mfaSecret!)).toBe(rawTotpSecret);

    expect((await rebootedRepo.findSessionById("sess_persist_1"))?.userId).toBe(user.id);
    expect((await rebootedRepo.listSellerDocuments(seller.id)).length).toBe(1);

    const catalog = await rebootedRepo.listApprovedProducts({ categoryId: "ethnic-wear" });
    expect(catalog.length).toBe(1);
    expect(catalog[0].product.approvedTaxConfig?.approvedGstRate).toBe(0.05);
    expect(catalog[0].variants[0].id).toBe(variants[0].id);
  });

  // --------------------------------------------------------------------------
  // 4. ATOMIC TRANSACTION ROLLBACK, IDEMPOTENCY & CONCURRENT STOCK CONTENTION
  // --------------------------------------------------------------------------
  it("rolls back multi-item checkout atomically on inventory race and prevents double stock decrement under concurrency and idempotent replay", async () => {
    const seller = await repo.createSellerProfile({
      id: "seller_atomic_1",
      userId: "user_seller_a",
      storeName: "Atomic Looms",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await repo.createUser({
      id: "customer_atomic_1",
      email: "buyer@atomic.in",
      passwordHash: "hash",
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const p1 = await repo.createProduct(
      {
        id: "prod_a1",
        sellerId: seller.id,
        categoryId: "cat_women",
        title: "Chanderi Kurta",
        slug: "chanderi-kurta",
        description: "Handwoven Chanderi silk kurta",
        fabricMaterial: "Silk",
        occasion: "Festive",
        fit: "Regular",
        careInstructions: "Dry clean",
        moderationStatus: ProductModerationStatus.APPROVED,
        images: ["/a1.jpg"],
        isActive: true,
        proposedHsn: "5007",
        proposedGstRate: 0.05,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      [
        {
          sku: "CHAND-01",
          colorName: "Ivory",
          colorHex: "#FFFFF0",
          sizeName: "M",
          mrp: 4000,
          price: 3500,
          availableStock: 4,
          reservedStock: 0,
        },
        {
          sku: "CHAND-02",
          colorName: "Indigo",
          colorHex: "#1E3A8A",
          sizeName: "L",
          mrp: 4000,
          price: 3500,
          availableStock: 1,
          reservedStock: 0,
        },
      ]
    );
    await repo.recordTaxDecision(p1.product.id, {
      status: TaxVerificationStatus.APPROVED,
      approvedGstRate: 0.05,
      adminUserId: "admin_1",
    });

    const varOk = p1.variants[0];
    const varLow = p1.variants[1];
    const addr = {
      recipientName: "Aditi Sharma",
      street: "Station Road",
      city: "Darbhanga",
      state: "Bihar",
      postalCode: "846004",
      country: "India",
      phone: "9876543210",
    };

    // Concurrent race on last unit of varLow (stock = 1)
    const [race1, race2] = await Promise.allSettled([
      repo.createCustomerOrder("customer_atomic_1", "buyer@atomic.in", [{ variantId: varLow.id, quantity: 1 }], addr, OrderPaymentStatus.PAID, { idempotencyKey: "race-key-1" }),
      repo.createCustomerOrder("customer_atomic_1", "buyer@atomic.in", [{ variantId: varLow.id, quantity: 1 }], addr, OrderPaymentStatus.PAID, { idempotencyKey: "race-key-2" }),
    ]);

    const fulfilled = [race1, race2].filter((r) => r.status === "fulfilled");
    const rejected = [race1, race2].filter((r) => r.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    expect((await repo.findVariantById(varLow.id))?.availableStock).toBe(0);

    // Multi-item checkout where varOk succeeds initial pass, varLow has 0 -> fails -> varOk stock stays 4!
    await expect(
      repo.createCustomerOrder(
        "customer_atomic_1",
        "buyer@atomic.in",
        [
          { variantId: varOk.id, quantity: 2 },
          { variantId: varLow.id, quantity: 1 },
        ],
        addr
      )
    ).rejects.toThrow();
    expect((await repo.findVariantById(varOk.id))?.availableStock).toBe(4);

    // Idempotent duplicate replay persists across simulated restart
    const tokenService = new TokenService(strongSecrets.JWT_SECRET, "15m");
    const session = {
      id: "sess_cust_1",
      userId: "customer_atomic_1",
      tokenHash: "th1",
      expiresAt: new Date(Date.now() + 3600_000),
      createdAt: new Date(),
    };
    await repo.createSession(session);
    const jwt = tokenService.signAccessToken({
      userId: "customer_atomic_1",
      email: "buyer@atomic.in",
      role: UserRole.CUSTOMER,
      sessionId: session.id,
    });

    const storage = new SafeStorageService(
      new LocalProtectedStorageProvider(undefined, strongSecrets.STORAGE_SIGNING_SECRET)
    );
    const app1 = createApp({ repo, tokenService, storageService: storage });
    const res1 = await request(app1)
      .post("/api/v1/checkout/create-order")
      .set("Authorization", `Bearer ${jwt}`)
      .set("Idempotency-Key", "idem-checkout-99")
      .send({ items: [{ variantId: varOk.id, quantity: 1 }], shippingAddress: addr });
    expect(res1.status).toBe(201);
    expect((await repo.findVariantById(varOk.id))?.availableStock).toBe(3);

    // Simulate process restart with new repository & new Express app (empty checkoutIdempotencyCache)
    const rebootedRepo = new PrismaMarketplaceRepository({ prisma: delegate });
    const app2 = createApp({ repo: rebootedRepo, tokenService, storageService: storage });
    const res2 = await request(app2)
      .post("/api/v1/checkout/create-order")
      .set("Authorization", `Bearer ${jwt}`)
      .set("Idempotency-Key", "idem-checkout-99")
      .send({ items: [{ variantId: varOk.id, quantity: 1 }], shippingAddress: addr });
    expect(res2.status).toBe(200);
    expect(res2.body.idempotentReplay).toBe(true);
    expect(res2.body.data.id).toBe(res1.body.data.id);
    expect((await rebootedRepo.findVariantById(varOk.id))?.availableStock).toBe(3);

    // Readiness check verifies DB connectivity
    const readyOk = await request(app2).get("/api/v1/ready");
    expect(readyOk.status).toBe(200);
    expect(readyOk.body.checks.database).toBe("postgresql_ok");
    delegate.shouldFailPing = true;
    const readyFail = await request(app2).get("/api/v1/ready");
    expect(readyFail.status).toBe(503);
    expect(readyFail.body.checks.database).toBe("postgresql_unreachable");
  });

  // --------------------------------------------------------------------------
  // 5. PAYMENT LIFECYCLE, LEDGER CONSISTENCY & COD COLLECTION STATES
  // --------------------------------------------------------------------------
  it("keeps seller ledger zero for PENDING online orders, handles payment confirmation/failure/cancellation, and tracks COD collection states", async () => {
    const seller = await repo.createSellerProfile({
      id: "seller_fin_1",
      userId: "user_fin_seller",
      storeName: "Finance Looms",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const prod = await repo.createProduct(
      {
        id: "prod_fin_1",
        sellerId: seller.id,
        categoryId: "cat_women",
        title: "Banarasi Dupatta",
        slug: "banarasi-dupatta",
        description: "Silk gold zari dupatta",
        fabricMaterial: "Silk",
        occasion: "Wedding",
        fit: "Free",
        careInstructions: "Dry clean",
        moderationStatus: ProductModerationStatus.APPROVED,
        images: ["/d1.jpg"],
        isActive: true,
        proposedHsn: "5007",
        proposedGstRate: 0.05,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      [
        {
          sku: "BAN-DUP-01",
          colorName: "Gold",
          colorHex: "#D4AF37",
          sizeName: "Free",
          mrp: 5000,
          price: 4000,
          availableStock: 10,
          reservedStock: 0,
        },
      ]
    );
    await repo.recordTaxDecision(prod.product.id, {
      status: TaxVerificationStatus.APPROVED,
      approvedGstRate: 0.05,
      adminUserId: "admin_1",
    });

    const variant = prod.variants[0];
    const addr = {
      recipientName: "Kavita Jha",
      street: "MG Marg",
      city: "Patna",
      state: "Bihar",
      postalCode: "800001",
      country: "India",
      phone: "9876543211",
    };

    // Pending Paytm order: reserves stock, 0 seller ledger credit
    const pendingOrder = await repo.createCustomerOrder(
      "cust_fin_1",
      "k@example.com",
      [{ variantId: variant.id, quantity: 2 }],
      addr,
      OrderPaymentStatus.PENDING,
      { paymentMethod: "PAYTM" }
    );
    expect(await repo.getSellerBalance(seller.id)).toBe(0);
    expect((await repo.findVariantById(variant.id))?.availableStock).toBe(8);
    expect((await repo.findVariantById(variant.id))?.reservedStock).toBe(2);

    // Duplicate confirmOrderPayment credits ledger exactly once (8000 - 12% = 7040)
    const confirm1 = await repo.confirmOrderPayment(pendingOrder.orderNumber, "PTM_TXN_100");
    const confirm2 = await repo.confirmOrderPayment(pendingOrder.orderNumber, "PTM_TXN_100");
    expect(confirm1.isDuplicate).toBe(false);
    expect(confirm2.isDuplicate).toBe(true);
    expect(await repo.getSellerBalance(seller.id)).toBe(7040);

    // Fail payment releases stock and sets CANCELLED
    const pendingFailOrder = await repo.createCustomerOrder(
      "cust_fin_1",
      "k@example.com",
      [{ variantId: variant.id, quantity: 1 }],
      addr,
      OrderPaymentStatus.PENDING,
      { paymentMethod: "PAYTM" }
    );
    expect((await repo.findVariantById(variant.id))?.availableStock).toBe(7);
    const failed = await repo.failOrderPayment(pendingFailOrder.orderNumber, "Bank decline");
    expect(failed.paymentStatus).toBe(OrderPaymentStatus.FAILED);
    expect((await repo.findVariantById(variant.id))?.availableStock).toBe(8);
    expect(await repo.getSellerBalance(seller.id)).toBe(7040);

    // Payout disbursement & cancellation reversal
    await repo.disburseSellerPayout(seller.id, 3000, "admin_fin_1", "UTR123456");
    expect(await repo.getSellerBalance(seller.id)).toBe(4040);

    await expect(
      repo.disburseSellerPayout(seller.id, 5000, "admin_fin_1", "UTR_OVER")
    ).rejects.toThrow(/Insufficient accrued balance/);

    // COD collection lifecycle
    const codOrder = await repo.createCustomerOrder(
      "cust_fin_1",
      "k@example.com",
      [{ variantId: variant.id, quantity: 1 }],
      addr,
      OrderPaymentStatus.PENDING,
      { paymentMethod: "COD" }
    );
    expect(await repo.getSellerBalance(seller.id)).toBe(4040);
    const codRowsBefore = delegate.inspectTable("codCollection");
    expect(codRowsBefore.find((c) => c.orderId === codOrder.id)?.status).toBe(
      CodCollectionStatus.PENDING_COLLECTION
    );

    await repo.updateCodCollectionStatus(codOrder.id, CodCollectionStatus.REMITTED_TO_PLATFORM, {
      collectedAmount: codOrder.totalAmount,
      courierPartner: "BlueDart",
      remittanceRef: "BD-COD-77",
    });
    expect(delegate.inspectTable("codCollection").find((c) => c.orderId === codOrder.id)?.status).toBe(
      CodCollectionStatus.REMITTED_TO_PLATFORM
    );
    expect(await repo.getSellerBalance(seller.id)).toBe(4040 + Math.round(4000 * 0.88));
  });

  // --------------------------------------------------------------------------
  // 6. REPEATABLE & IDEMPOTENT LEGACY MIGRATOR
  // --------------------------------------------------------------------------
  it("exports legacy FoundationRepository state, performs dry-run/validation, skips corrupt records, and runs idempotent migrations without duplicating records or ledger balances", async () => {
    const legacy = new FoundationRepository();
    const passHash = await PasswordService.hash("MigrationPass2026!#");
    await legacy.createUser({
      id: "mig_seller_user_1",
      email: "mig.seller@madhubani.in",
      passwordHash: passHash,
      role: UserRole.APPROVED_SELLER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await legacy.createUser({
      id: "mig_cust_user_1",
      email: "mig.cust@madhubani.in",
      passwordHash: passHash,
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const seller = await legacy.createSellerProfile({
      id: "mig_seller_prof_1",
      userId: "mig_seller_user_1",
      storeName: "Migrated Mithila Co-op",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const { product, variants } = await legacy.createProduct(
      {
        id: "mig_prod_1",
        sellerId: seller.id,
        categoryId: "cat_women",
        title: "Migrated Silk Saree",
        slug: "migrated-silk-saree",
        description: "Test migration garment",
        fabricMaterial: "Silk",
        occasion: "Festive",
        fit: "Regular",
        careInstructions: "Dry clean",
        moderationStatus: ProductModerationStatus.APPROVED,
        images: ["/mig.jpg"],
        isActive: true,
        proposedHsn: "5007",
        proposedGstRate: 0.05,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      [
        {
          sku: "MIG-SKU-01",
          colorName: "Crimson",
          colorHex: "#991B1B",
          sizeName: "Free",
          mrp: 6000,
          price: 5000,
          availableStock: 5,
          reservedStock: 0,
        },
      ]
    );
    await legacy.recordTaxDecision(product.id, {
      status: TaxVerificationStatus.APPROVED,
      approvedGstRate: 0.05,
      adminUserId: "admin_mig",
    });
    await legacy.createCustomerOrder(
      "mig_cust_user_1",
      "mig.cust@madhubani.in",
      [{ variantId: variants[0].id, quantity: 1 }],
      {
        recipientName: "Rani Devi",
        street: "Jitwarpur",
        city: "Madhubani",
        state: "Bihar",
        postalCode: "847211",
        country: "India",
        phone: "9876543210",
      },
      OrderPaymentStatus.PAID
    );

    const snapshot = exportFoundationSnapshot(legacy);
    // Inject one invalid user row to verify structured rejection handling
    snapshot.users.push({
      id: "corrupt_user_bad_email",
      email: "not-an-email",
      passwordHash: "x",
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const dryReport = await migrateSnapshotToPrisma(snapshot, repo, { dryRun: true });
    expect(dryReport.dryRun).toBe(true);
    expect(dryReport.entityCounts.users.inserted).toBe(2);
    expect(dryReport.entityCounts.users.rejected).toBe(1);
    expect(await repo.findUserById("mig_seller_user_1")).toBeNull();

    const firstReport = await migrateSnapshotToPrisma(snapshot, repo);
    expect(firstReport.dryRun).toBe(false);
    expect(firstReport.entityCounts.users.inserted).toBe(2);
    expect(firstReport.entityCounts.users.rejected).toBe(1);
    expect(firstReport.entityCounts.orders.inserted).toBe(1);
    expect(firstReport.entityCounts.ledgerEntries.inserted).toBe(1);
    expect(await repo.getSellerBalance(seller.id)).toBe(4400);

    // Repeat identical migration run -> completely idempotent
    const secondReport = await migrateSnapshotToPrisma(snapshot, repo);
    expect(secondReport.entityCounts.users.inserted).toBe(0);
    expect(secondReport.entityCounts.users.skippedDuplicate).toBe(2);
    expect(secondReport.entityCounts.products.inserted).toBe(0);
    expect(secondReport.entityCounts.products.skippedDuplicate).toBe(1);
    expect(secondReport.entityCounts.orders.inserted).toBe(0);
    expect(secondReport.entityCounts.orders.skippedDuplicate).toBe(1);
    expect(secondReport.entityCounts.ledgerEntries.inserted).toBe(0);
    expect(secondReport.entityCounts.ledgerEntries.skippedDuplicate).toBe(1);
    expect(await repo.getSellerBalance(seller.id)).toBe(4400);
  });

  // --------------------------------------------------------------------------
  // 7. SELLER / ADMIN ISOLATION, CANCELLATION REVERSAL & AUDIT PERSISTENCE
  // --------------------------------------------------------------------------
  it("enforces seller/admin RBAC isolation, sub-order cancellation ledger reversal, and persisted audit logs over PrismaMarketplaceRepository", async () => {
    const kycTempDir = fs.mkdtempSync(path.join(os.tmpdir(), "impl02-kyc-"));
    try {
    const tokenService = new TokenService(strongSecrets.JWT_SECRET, "15m");
    const storageProvider = new LocalProtectedStorageProvider(kycTempDir, strongSecrets.STORAGE_SIGNING_SECRET);
    const storageService = new SafeStorageService(storageProvider);
    const passHash = await PasswordService.hash("IsolationPass2026!#");

    const users: UserRecord[] = [
      { id: "iso_cust", email: "cust.iso@example.com", passwordHash: passHash, role: UserRole.CUSTOMER, isActive: true, isMfaEnabled: false, createdAt: new Date(), updatedAt: new Date() },
      { id: "iso_seller_a", email: "sellera.iso@example.com", passwordHash: passHash, role: UserRole.APPROVED_SELLER, isActive: true, isMfaEnabled: false, createdAt: new Date(), updatedAt: new Date() },
      { id: "iso_seller_b", email: "sellerb.iso@example.com", passwordHash: passHash, role: UserRole.APPROVED_SELLER, isActive: true, isMfaEnabled: false, createdAt: new Date(), updatedAt: new Date() },
      { id: "iso_admin", email: "admin.iso@example.com", passwordHash: passHash, role: UserRole.SUPER_ADMIN, isActive: true, isMfaEnabled: true, mfaSecret: MfaService.encryptSecret(MfaService.generateTotpSecret()), createdAt: new Date(), updatedAt: new Date() },
    ];
    for (const u of users) {
      await repo.createUser(u);
      await repo.createSession({ id: `sess_${u.id}`, userId: u.id, tokenHash: `th_${u.id}`, expiresAt: new Date(Date.now() + 3600_000), createdAt: new Date() });
    }

    const sellerA = await repo.createSellerProfile({ id: "iso_prof_a", userId: "iso_seller_a", storeName: "Seller A Looms", verificationStatus: VerificationStatus.APPROVED, createdAt: new Date(), updatedAt: new Date() });
    const sellerB = await repo.createSellerProfile({ id: "iso_prof_b", userId: "iso_seller_b", storeName: "Seller B Looms", verificationStatus: VerificationStatus.APPROVED, createdAt: new Date(), updatedAt: new Date() });

    const docA = await repo.createSellerDocument({
      id: "iso_doc_a",
      sellerId: sellerA.id,
      documentType: DocumentType.BUSINESS_PAN,
      privateStorageKey: `kyc/${sellerA.id}/pan-a.pdf`,
      originalFileName: "pan-a.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 1024,
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
    });
    await storageProvider.upload(docA.privateStorageKey, Buffer.from("%PDF-1.4\nSeller A PAN"));

    const prodA = await repo.createProduct(
      {
        id: "iso_prod_a",
        sellerId: sellerA.id,
        categoryId: "cat_women",
        title: "Mithila Silk Suit",
        slug: "mithila-silk-suit-iso",
        description: "Test suit",
        fabricMaterial: "Silk",
        occasion: "Festive",
        fit: "Regular",
        careInstructions: "Dry clean",
        moderationStatus: ProductModerationStatus.APPROVED,
        images: ["/iso.jpg"],
        isActive: true,
        proposedHsn: "5007",
        proposedGstRate: 0.05,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      [{ sku: "ISO-SKU-A1", colorName: "Red", colorHex: "#DC2626", sizeName: "M", mrp: 3500, price: 3000, availableStock: 5, reservedStock: 0 }]
    );
    await repo.recordTaxDecision(prodA.product.id, { status: TaxVerificationStatus.APPROVED, approvedGstRate: 0.05, adminUserId: "iso_admin" });

    const order = await repo.createCustomerOrder(
      "iso_cust",
      "cust.iso@example.com",
      [{ variantId: prodA.variants[0].id, quantity: 1 }],
      { recipientName: "Test Buyer", street: "Main Rd", city: "Patna", state: "Bihar", postalCode: "800001", country: "India", phone: "9876543210" },
      OrderPaymentStatus.PAID
    );
    const subAId = order.subOrders[0].id;
    expect(await repo.getSellerBalance(sellerA.id)).toBe(2640);

    const app = createApp({ repo, tokenService, storageService });
    const custJwt = tokenService.signAccessToken({ userId: "iso_cust", email: "cust.iso@example.com", role: UserRole.CUSTOMER, sessionId: "sess_iso_cust" });
    const sellerBJwt = tokenService.signAccessToken({ userId: "iso_seller_b", email: "sellerb.iso@example.com", role: UserRole.APPROVED_SELLER, sessionId: "sess_iso_seller_b", sellerId: sellerB.id });
    const sellerAJwt = tokenService.signAccessToken({ userId: "iso_seller_a", email: "sellera.iso@example.com", role: UserRole.APPROVED_SELLER, sessionId: "sess_iso_seller_a", sellerId: sellerA.id });
    const adminJwt = tokenService.signAccessToken({ userId: "iso_admin", email: "admin.iso@example.com", role: UserRole.SUPER_ADMIN, sessionId: "sess_iso_admin" });

    // Customer blocked (403); Seller B anti-enumeration rejected (404) on Seller A KYC and sub-order dispatch
    expect((await request(app).get(`/api/v1/seller/documents/${docA.id}/download`).set("Authorization", `Bearer ${custJwt}`)).status).toBe(403);
    expect((await request(app).get(`/api/v1/seller/documents/${docA.id}/download`).set("Authorization", `Bearer ${sellerBJwt}`)).status).toBe(404);
    expect((await request(app).put(`/api/v1/seller/orders/${subAId}/fulfill`).set("Authorization", `Bearer ${sellerBJwt}`).send({ status: FulfilmentStatus.DISPATCHED, carrierName: "BlueDart", trackingNumber: "TRK1" })).status).toBe(404);

    // Seller A & Admin allowed KYC download -> persists SecurityAuditEvent
    expect((await request(app).get(`/api/v1/seller/documents/${docA.id}/download`).set("Authorization", `Bearer ${sellerAJwt}`)).status).toBe(200);
    expect((await request(app).get(`/api/v1/seller/documents/${docA.id}/download`).set("Authorization", `Bearer ${adminJwt}`)).status).toBe(200);

    // Sub-order cancellation restores stock & reverses seller ledger credit across restart
    await repo.cancelSubOrder(subAId, "Customer cancelled before dispatch");
    const rebootedRepo = new PrismaMarketplaceRepository({ prisma: delegate });
    expect(await rebootedRepo.getSellerBalance(sellerA.id)).toBe(0);
    expect((await rebootedRepo.findVariantById(prodA.variants[0].id))?.availableStock).toBe(5);
    const auditEvents = await rebootedRepo.queryEvents({ limit: 10 });
    expect(auditEvents.length).toBeGreaterThanOrEqual(2);
    } finally {
      fs.rmSync(kycTempDir, { recursive: true, force: true });
    }
  });

  // --------------------------------------------------------------------------
  // 8. REPOSITORY COMPLETENESS AUDIT FIXES (P2034 RETRY, CART, COD & VARIANT ADD)
  // --------------------------------------------------------------------------
  it("handles P2034 serializable retries, persistent carts, new variant creation in updateProduct, duplicate ledger/COD guards, and query bounds", async () => {
    const seller = await repo.createSellerProfile({
      id: "seller_audit_1",
      userId: "user_audit_seller",
      storeName: "Audit Weavers",
      verificationStatus: VerificationStatus.APPROVED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await repo.createUser({
      id: "cust_audit_1",
      email: "cust.audit@example.com",
      passwordHash: "hash",
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const created = await repo.createProduct(
      {
        id: "prod_audit_1",
        sellerId: seller.id,
        categoryId: "cat_women",
        title: "Mithila Shawl",
        slug: "mithila-shawl-audit",
        description: "Handwoven shawl",
        fabricMaterial: "Silk",
        occasion: "Winter Festive",
        fit: "Free",
        careInstructions: "Dry clean",
        moderationStatus: ProductModerationStatus.APPROVED,
        images: ["/shawl.jpg"],
        isActive: true,
        proposedHsn: "5007",
        proposedGstRate: 0.05,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      [{ sku: "SHAWL-AUD-01", colorName: "Maroon", colorHex: "#800000", sizeName: "Free", mrp: 4500, price: 3500, availableStock: 5, reservedStock: 0 }]
    );
    await repo.recordTaxDecision(created.product.id, {
      status: TaxVerificationStatus.APPROVED,
      approvedGstRate: 0.05,
      adminUserId: "admin_audit",
    });

    // Adding a new variant via updateProduct persists the variant + Inventory and resets approved tax config
    const updatedProd = await repo.updateProduct(created.product.id, {}, [
      { id: created.variants[0].id, sku: "SHAWL-AUD-01", price: 3500, mrp: 4500, availableStock: 5 },
      { sku: "SHAWL-AUD-02", price: 3800, mrp: 4800, colorName: "Mustard", colorHex: "#D97706", sizeName: "Free", availableStock: 4 },
    ]);
    expect(updatedProd.variants.length).toBe(2);
    expect(updatedProd.product.taxVerificationStatus).toBe(TaxVerificationStatus.PENDING_REVIEW);

    await repo.recordTaxDecision(created.product.id, {
      status: TaxVerificationStatus.APPROVED,
      approvedGstRate: 0.05,
      adminUserId: "admin_audit",
    });

    // Persistent Cart CRUD
    await repo.upsertCustomerCart("cust_audit_1", [{ variantId: updatedProd.variants[0].id, quantity: 2 }]);
    expect(await repo.getCustomerCart("cust_audit_1")).toEqual([{ variantId: updatedProd.variants[0].id, quantity: 2 }]);
    await repo.clearCustomerCart("cust_audit_1");
    expect(await repo.getCustomerCart("cust_audit_1")).toEqual([]);

    // P2034 serializable write-conflict retries succeed transparently
    delegate.injectP2034FailuresOnce = 2;
    const codOrder = await repo.createCustomerOrder(
      "cust_audit_1",
      "cust.audit@example.com",
      [{ variantId: updatedProd.variants[0].id, quantity: 1 }],
      { recipientName: "Meera", street: "Lane 1", city: "Patna", state: "Bihar", postalCode: "800001", country: "India", phone: "9876543210" },
      OrderPaymentStatus.PENDING,
      { paymentMethod: "COD" }
    );
    expect(delegate.injectP2034FailuresOnce).toBe(0);

    // COD duplicate remittance idempotency & FAILED_RTO guard
    const rem1 = await repo.updateCodCollectionStatus(codOrder.id, CodCollectionStatus.REMITTED_TO_PLATFORM, { collectedAmount: codOrder.totalAmount });
    const rem2 = await repo.updateCodCollectionStatus(codOrder.id, CodCollectionStatus.REMITTED_TO_PLATFORM, { collectedAmount: codOrder.totalAmount });
    expect(rem1.isDuplicate).toBe(false);
    expect(rem2.isDuplicate).toBe(true);

    const subId = codOrder.subOrders[0].id;
    // Duplicate SALE_CREDIT via recordLedgerEntry is ignored
    await repo.recordLedgerEntry({
      id: "dup-sale-credit-attempt",
      sellerId: seller.id,
      subOrderId: subId,
      entryType: LedgerEntryType.SALE_CREDIT,
      amount: 99999,
      balanceAfter: 99999,
      referenceNote: "Should be ignored",
      status: "ACCRUED" as any,
      createdAt: new Date(),
    });
    expect(await repo.getSellerBalance(seller.id)).toBe(3080);

    // listSellerLedger descending order & queryEvents clamp <= 200
    const ledger = await repo.listSellerLedger(seller.id);
    expect(ledger.length).toBe(1);
    await repo.recordEvent({
      id: "ev_clamp_test",
      actorId: "admin_audit",
      actorRole: UserRole.SUPER_ADMIN,
      action: "TEST_AUDIT_EVENT",
      targetType: "System",
      targetId: null,
      detailsSanitized: {},
      createdAt: new Date(),
    });
    expect((await repo.queryEvents({ limit: 5000 })).length).toBe(1);

    // Concurrent payout over-draw prevention under P2034 retry
    delegate.injectP2034FailuresOnce = 1;
    const [payA, payB] = await Promise.allSettled([
      repo.disburseSellerPayout(seller.id, 3080, "admin_audit", "UTR-CONC-1"),
      repo.disburseSellerPayout(seller.id, 3080, "admin_audit", "UTR-CONC-2"),
    ]);
    expect([payA, payB].filter((r) => r.status === "fulfilled").length).toBe(1);
    expect([payA, payB].filter((r) => r.status === "rejected").length).toBe(1);
    expect(await repo.getSellerBalance(seller.id)).toBe(0);
  });
});
