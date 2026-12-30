import crypto from "crypto";
import { Prisma } from "@prisma/client";
import {
  CategoryRecord,
  CustomerOrderRecord,
  LedgerEntryType,
  PaymentTransactionRecord,
  ProductRecord,
  ProductVariantRecord,
  SettlementLedgerRecord,
  ShippingMethod,
  TaxVerificationStatus,
} from "../types/marketplace.js";
import {
  SecurityAuditEventRecord,
  SellerDocumentRecord,
  SellerProfileRecord,
  UserRecord,
  UserRole,
} from "../types/auth.js";
import { FoundationRepository } from "./repository.js";
import { MarketplacePolicyConfig } from "./repository.interface.js";
import { PrismaMarketplaceRepository } from "./prisma-repository.js";
import { validateVariantFinancialInputs } from "./marketplace-helpers.js";

export interface LegacyMarketplaceSnapshot {
  schemaVersion: "icm-snapshot-v1";
  exportedAt: string;
  policyConfig: MarketplacePolicyConfig;
  users: UserRecord[];
  sellerProfiles: SellerProfileRecord[];
  sellerDocuments: SellerDocumentRecord[];
  categories: CategoryRecord[];
  products: ProductRecord[];
  variants: ProductVariantRecord[];
  orders: CustomerOrderRecord[];
  paymentTransactions: PaymentTransactionRecord[];
  ledgerEntries: SettlementLedgerRecord[];
  auditEvents: SecurityAuditEventRecord[];
}

export interface EntityMigrationStats {
  total: number;
  inserted: number;
  skippedDuplicate: number;
  rejected: number;
}

export interface RejectedMigrationRecord {
  entityType: string;
  recordId: string;
  reason: string;
}

export interface MigrationReport {
  schemaVersion: string;
  dryRun: boolean;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  policyUpdated: boolean;
  entityCounts: {
    categories: EntityMigrationStats;
    users: EntityMigrationStats;
    sellerProfiles: EntityMigrationStats;
    sellerDocuments: EntityMigrationStats;
    products: EntityMigrationStats;
    orders: EntityMigrationStats;
    paymentTransactions: EntityMigrationStats;
    ledgerEntries: EntityMigrationStats;
    auditEvents: EntityMigrationStats;
  };
  rejectedRecords: RejectedMigrationRecord[];
}

function emptyStats(total: number): EntityMigrationStats {
  return { total, inserted: 0, skippedDuplicate: 0, rejected: 0 };
}

function isValidEmail(email: unknown): email is string {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Captures the current in-memory FoundationRepository state into a structured JSON-serializable snapshot.
 * Secrets remain hashed/encrypted; active sessions are intentionally excluded from snapshot export.
 */
export function exportFoundationSnapshot(repo: FoundationRepository): LegacyMarketplaceSnapshot {
  return repo.exportMigrationSnapshot();
}

/**
 * Repeatable, idempotent migrator from a LegacyMarketplaceSnapshot into PostgreSQL via PrismaMarketplaceRepository.
 * Preserves safe record IDs, detects and skips duplicates across multiple runs, validates integrity before
 * writing, and records rejected rows cleanly without mutating or crashing on prior valid records.
 */
export async function migrateSnapshotToPrisma(
  snapshot: LegacyMarketplaceSnapshot,
  targetRepo: PrismaMarketplaceRepository,
  options?: { dryRun?: boolean; migratePolicyConfig?: boolean }
): Promise<MigrationReport> {
  const startMs = Date.now();
  const startedAt = new Date(startMs).toISOString();
  const dryRun = Boolean(options?.dryRun);
  const prisma = targetRepo.prisma;
  const rejectedRecords: RejectedMigrationRecord[] = [];

  const reject = (stats: EntityMigrationStats, entityType: string, recordId: string, reason: string) => {
    stats.rejected += 1;
    rejectedRecords.push({ entityType, recordId, reason });
  };

  // 1. Optional Policy Configuration
  let policyUpdated = false;
  if (options?.migratePolicyConfig && snapshot.policyConfig) {
    if (!dryRun) {
      targetRepo.updatePolicyConfig(snapshot.policyConfig);
    }
    policyUpdated = true;
  }

  // 2. Categories (ordered by displayOrder)
  const catStats = emptyStats(snapshot.categories?.length ?? 0);
  const dbCategories = await prisma.category.findMany({ select: { id: true, slug: true } });
  const validCategoryIds = new Set<string>(dbCategories.map((c: any) => c.id));
  const existingCategorySlugs = new Set<string>(dbCategories.map((c: any) => c.slug));
  for (const cat of snapshot.categories || []) {
    if (!cat?.id || !cat?.slug || !cat?.name) {
      reject(catStats, "Category", cat?.id || "unknown", "Missing required id, name, or slug.");
      continue;
    }
    if (validCategoryIds.has(cat.id) || existingCategorySlugs.has(cat.slug)) {
      validCategoryIds.add(cat.id);
      catStats.skippedDuplicate += 1;
      continue;
    }
    validCategoryIds.add(cat.id);
    existingCategorySlugs.add(cat.slug);
    if (!dryRun) {
      await targetRepo.addCategory(cat);
    }
    catStats.inserted += 1;
  }

  // 3. Users (password hashes & encrypted MFA secrets preserved without plaintext exposure)
  const userStats = emptyStats(snapshot.users?.length ?? 0);
  const validUserIds = new Set<string>();
  for (const u of snapshot.users || []) {
    if (!u?.id || !isValidEmail(u.email) || !u.passwordHash || !Object.values(UserRole).includes(u.role)) {
      reject(userStats, "User", u?.id || "unknown", "Invalid email, missing passwordHash, or unknown role.");
      continue;
    }
    const normalizedEmail = u.email.toLowerCase().trim();
    const existing =
      (await prisma.user.findUnique({ where: { id: u.id } })) ??
      (await prisma.user.findUnique({ where: { email: normalizedEmail } }));
    if (existing) {
      validUserIds.add(existing.id);
      userStats.skippedDuplicate += 1;
      continue;
    }
    if (!dryRun) {
      await targetRepo.createUser({ ...u, email: normalizedEmail });
    }
    validUserIds.add(u.id);
    userStats.inserted += 1;
  }

  // 4. Seller Profiles
  const sellerStats = emptyStats(snapshot.sellerProfiles?.length ?? 0);
  const validSellerIds = new Set<string>();
  for (const s of snapshot.sellerProfiles || []) {
    if (!s?.id || !s?.userId || !s?.storeName) {
      reject(sellerStats, "SellerProfile", s?.id || "unknown", "Missing id, userId, or storeName.");
      continue;
    }
    const existing =
      (await prisma.sellerProfile.findUnique({ where: { id: s.id } })) ??
      (await prisma.sellerProfile.findUnique({ where: { userId: s.userId } }));
    if (existing) {
      validSellerIds.add(existing.id);
      sellerStats.skippedDuplicate += 1;
      continue;
    }
    const ownerExists = validUserIds.has(s.userId) || Boolean(await prisma.user.findUnique({ where: { id: s.userId } }));
    if (!ownerExists) {
      reject(sellerStats, "SellerProfile", s.id, `Referenced userId '${s.userId}' does not exist.`);
      continue;
    }
    if (!dryRun) {
      await targetRepo.createSellerProfile(s);
    }
    validSellerIds.add(s.id);
    sellerStats.inserted += 1;
  }

  // 5. Seller KYC Documents
  const docStats = emptyStats(snapshot.sellerDocuments?.length ?? 0);
  for (const d of snapshot.sellerDocuments || []) {
    if (!d?.id || !d?.sellerId || !d?.privateStorageKey || d.fileSizeBytes <= 0) {
      reject(docStats, "SellerDocument", d?.id || "unknown", "Missing metadata or invalid fileSizeBytes.");
      continue;
    }
    const existing =
      (await prisma.sellerDocument.findUnique({ where: { id: d.id } })) ??
      (await prisma.sellerDocument.findUnique({ where: { privateStorageKey: d.privateStorageKey } }));
    if (existing) {
      docStats.skippedDuplicate += 1;
      continue;
    }
    const sellerExists =
      validSellerIds.has(d.sellerId) || Boolean(await prisma.sellerProfile.findUnique({ where: { id: d.sellerId } }));
    if (!sellerExists) {
      reject(docStats, "SellerDocument", d.id, `Referenced sellerId '${d.sellerId}' does not exist.`);
      continue;
    }
    if (!dryRun) {
      await targetRepo.createSellerDocument(d);
    }
    docStats.inserted += 1;
  }

  // 6. Products & Variants (+ Inventory & Approved Tax Config)
  const prodStats = emptyStats(snapshot.products?.length ?? 0);
  const variantsByProduct = new Map<string, ProductVariantRecord[]>();
  for (const v of snapshot.variants || []) {
    const arr = variantsByProduct.get(v.productId) || [];
    arr.push(v);
    variantsByProduct.set(v.productId, arr);
  }

  const knownVariantIds = new Set<string>();
  for (const p of snapshot.products || []) {
    if (!p?.id || !p?.sellerId || !p?.categoryId || !p?.slug || !p?.title) {
      reject(prodStats, "Product", p?.id || "unknown", "Missing required product id, sellerId, categoryId, slug, or title.");
      continue;
    }
    const prodVariants = variantsByProduct.get(p.id) || [];
    let variantValidationError: string | null = null;
    for (const v of prodVariants) {
      try {
        validateVariantFinancialInputs(v);
      } catch (err: any) {
        variantValidationError = err?.message || "Invalid variant pricing/stock";
        break;
      }
    }
    if (variantValidationError) {
      reject(prodStats, "Product", p.id, variantValidationError);
      continue;
    }

    const existing =
      (await prisma.product.findUnique({ where: { id: p.id }, include: { variants: true } })) ??
      (await prisma.product.findUnique({ where: { slug: p.slug }, include: { variants: true } }));
    if (existing) {
      for (const ev of existing.variants || []) knownVariantIds.add(ev.id);
      prodStats.skippedDuplicate += 1;
      continue;
    }

    const sellerExists =
      validSellerIds.has(p.sellerId) || Boolean(await prisma.sellerProfile.findUnique({ where: { id: p.sellerId } }));
    if (!sellerExists || !validCategoryIds.has(p.categoryId)) {
      reject(prodStats, "Product", p.id, "Referenced sellerId or categoryId does not exist.");
      continue;
    }

    if (!dryRun) {
      await prisma.$transaction(async (tx: any) => {
        await tx.product.create({
          data: {
            id: p.id,
            sellerId: p.sellerId,
            categoryId: p.categoryId,
            subcategoryId: p.subcategoryId ?? null,
            audience: p.audience ?? null,
            title: p.title,
            slug: p.slug,
            description: p.description,
            fabricMaterial: p.fabricMaterial,
            occasion: p.occasion,
            fit: p.fit,
            careInstructions: p.careInstructions,
            moderationStatus: p.moderationStatus,
            rejectionReason: p.rejectionReason ?? null,
            brandClaim: p.brandClaim ?? null,
            brandAuthorizationDocKey: p.brandAuthorizationDocKey ?? null,
            images: p.images ?? [],
            styleTags: p.styleTags ?? [],
            isActive: p.isActive,
            costPrice: p.costPrice ?? null,
            proposedHsn: p.proposedHsn ?? null,
            proposedGstRate: p.proposedGstRate ?? null,
            taxCategory: p.taxCategory ?? null,
            taxClassificationNotes: p.taxClassificationNotes ?? null,
            taxSupportingDocKey: p.taxSupportingDocKey ?? null,
            taxVerificationStatus: p.taxVerificationStatus ?? TaxVerificationStatus.PENDING_REVIEW,
            taxRejectionReason: p.taxRejectionReason ?? null,
            taxRequestedChanges: p.taxRequestedChanges ?? null,
            shippingMethod: p.shippingMethod ?? ShippingMethod.PLATFORM_STANDARD,
            sellerDeliveryCharge: p.sellerDeliveryCharge ?? 0,
            dispatchLeadDays: p.dispatchLeadDays ?? 3,
            serviceableRegions: p.serviceableRegions ?? ["ALL_INDIA"],
            discountConfigJson: p.discountConfig ? (p.discountConfig as Prisma.InputJsonValue) : undefined,
            createdAt: p.createdAt ?? new Date(),
            updatedAt: p.updatedAt ?? new Date(),
          },
        });

        for (const v of prodVariants) {
          const invId = crypto.randomUUID();
          await tx.productVariant.create({
            data: {
              id: v.id,
              productId: p.id,
              sku: v.sku,
              colorName: v.colorName,
              colorHex: v.colorHex,
              sizeName: v.sizeName,
              mrp: v.mrp,
              price: v.price,
              costPrice: v.costPrice ?? null,
              inventory: {
                create: {
                  id: invId,
                  availableStock: v.availableStock,
                  reservedStock: v.reservedStock ?? 0,
                },
              },
            },
          });
          knownVariantIds.add(v.id);
        }

        if (p.approvedTaxConfig) {
          const tc = p.approvedTaxConfig;
          await tx.productTaxConfig.create({
            data: {
              id: tc.id,
              productId: p.id,
              hsnCode: tc.hsnCode,
              approvedGstRate: tc.approvedGstRate,
              taxCategory: tc.taxCategory,
              effectiveFrom: tc.effectiveFrom ?? new Date(),
              effectiveTo: tc.effectiveTo ?? null,
              approvedByUserId: tc.approvedByUserId,
              approvedAt: tc.approvedAt ?? new Date(),
              decisionReason: tc.decisionReason ?? null,
              reviewNotes: tc.reviewNotes ?? null,
              version: tc.version || 1,
              isCurrent: true,
            },
          });
        }
      }, { maxWait: 10_000, timeout: 25_000 });
    } else {
      for (const v of prodVariants) knownVariantIds.add(v.id);
    }

    prodStats.inserted += 1;
  }

  // 7. Customer Orders & Fulfilment Sub-Orders
  const orderStats = emptyStats(snapshot.orders?.length ?? 0);
  for (const o of snapshot.orders || []) {
    if (!o?.id || !o?.orderNumber || !o?.customerId || o.totalAmount < 0 || !Array.isArray(o.subOrders)) {
      reject(orderStats, "CustomerOrder", o?.id || "unknown", "Missing orderNumber/customerId or negative total.");
      continue;
    }
    const existing =
      (await prisma.customerOrder.findUnique({ where: { id: o.id } })) ??
      (await prisma.customerOrder.findUnique({ where: { orderNumber: o.orderNumber } }));
    if (existing) {
      orderStats.skippedDuplicate += 1;
      continue;
    }

    const custExists =
      validUserIds.has(o.customerId) || Boolean(await prisma.user.findUnique({ where: { id: o.customerId } }));
    if (!custExists) {
      reject(orderStats, "CustomerOrder", o.id, `Referenced customerId '${o.customerId}' does not exist.`);
      continue;
    }

    const subtotalCalc = o.subOrders.reduce((sum, s) => sum + Number(s.subtotal || 0), 0);

    if (!dryRun) {
      await prisma.$transaction(async (tx: any) => {
        await tx.customerOrder.create({
          data: {
            id: o.id,
            customerId: o.customerId,
            customerEmail: o.customerEmail,
            orderNumber: o.orderNumber,
            subtotalAmount: subtotalCalc,
            taxAmount: o.taxAmount ?? 0,
            shippingFee: o.shippingFee ?? 0,
            totalAmount: o.totalAmount,
            paymentMethod: "LEGACY_MIGRATED",
            paymentStatus: o.paymentStatus,
            shippingAddressJson: o.shippingAddress as unknown as Prisma.InputJsonValue,
            createdAt: o.createdAt ?? new Date(),
            updatedAt: o.updatedAt ?? new Date(),
          },
        });

        for (const sub of o.subOrders) {
          await tx.fulfilmentSubOrder.create({
            data: {
              id: sub.id,
              parentOrderId: o.id,
              sellerId: sub.sellerId,
              sellerStoreName: sub.sellerStoreName,
              subOrderNumber: sub.subOrderNumber,
              subtotal: sub.subtotal,
              taxAmount: sub.taxAmount ?? 0,
              shippingFee: sub.shippingFee ?? 0,
              commissionRate: sub.commissionRate,
              commissionAmount: sub.commissionAmount,
              netSellerAmount: sub.netSellerAmount,
              status: sub.status,
              carrierName: sub.carrierName ?? null,
              trackingNumber: sub.trackingNumber ?? null,
              dispatchedAt: sub.dispatchedAt ?? null,
              deliveredAt: sub.deliveredAt ?? null,
              createdAt: sub.createdAt ?? new Date(),
              updatedAt: sub.updatedAt ?? new Date(),
              items: {
                create: (sub.items || []).map((it) => ({
                  id: it.id,
                  variantId: it.variantId,
                  productName: it.productName,
                  color: it.color,
                  size: it.size,
                  sku: it.sku,
                  unitPrice: it.unitPrice,
                  quantity: it.quantity,
                  lineTotal: it.lineTotal,
                  hsnCode: it.hsnCode ?? null,
                  gstRate: it.gstRate ?? null,
                  taxAmount: it.taxAmount ?? null,
                })),
              },
            },
          });
        }
      }, { maxWait: 10_000, timeout: 25_000 });
    }

    orderStats.inserted += 1;
  }

  // 8. Payment Transactions
  const txnStats = emptyStats(snapshot.paymentTransactions?.length ?? 0);
  for (const t of snapshot.paymentTransactions || []) {
    if (!t?.id || !t?.orderId || !t?.transactionReference || t.amount < 0) {
      reject(txnStats, "PaymentTransaction", t?.id || "unknown", "Missing orderId/transactionReference or invalid amount.");
      continue;
    }
    const existing =
      (await prisma.paymentTransaction.findUnique({ where: { id: t.id } })) ??
      (await prisma.paymentTransaction.findFirst({ where: { transactionReference: t.transactionReference } }));
    if (existing) {
      txnStats.skippedDuplicate += 1;
      continue;
    }
    if (!dryRun) {
      await prisma.paymentTransaction.create({
        data: {
          id: t.id,
          orderId: t.orderId,
          paymentProvider: t.paymentProvider,
          transactionReference: t.transactionReference,
          amount: t.amount,
          currency: t.currency || "INR",
          status: t.status,
          webhookSignature: t.webhookSignature ?? null,
          isReconciled: t.isReconciled,
          createdAt: t.createdAt ?? new Date(),
        },
      });
    }
    txnStats.inserted += 1;
  }

  // 9. Settlement Ledger Entries
  const ledgerStats = emptyStats(snapshot.ledgerEntries?.length ?? 0);
  for (const e of snapshot.ledgerEntries || []) {
    if (!e?.id || !e?.sellerId || !Object.values(LedgerEntryType).includes(e.entryType) || e.amount < 0) {
      reject(ledgerStats, "SettlementLedger", e?.id || "unknown", "Missing sellerId or invalid entryType/amount.");
      continue;
    }
    const existing = await prisma.settlementLedger.findUnique({ where: { id: e.id } });
    if (existing) {
      ledgerStats.skippedDuplicate += 1;
      continue;
    }
    if (!dryRun) {
      await targetRepo.recordLedgerEntry(e);
    }
    ledgerStats.inserted += 1;
  }

  // 10. Security Audit Events
  const auditStats = emptyStats(snapshot.auditEvents?.length ?? 0);
  for (const ev of snapshot.auditEvents || []) {
    if (!ev?.id || !ev?.action || !ev?.targetType) {
      reject(auditStats, "SecurityAuditEvent", ev?.id || "unknown", "Missing required audit id/action/targetType.");
      continue;
    }
    const existing = await prisma.securityAuditEvent.findUnique({ where: { id: ev.id } });
    if (existing) {
      auditStats.skippedDuplicate += 1;
      continue;
    }
    if (!dryRun) {
      await targetRepo.recordEvent(ev);
    }
    auditStats.inserted += 1;
  }

  const endMs = Date.now();
  return {
    schemaVersion: snapshot.schemaVersion || "icm-snapshot-v1",
    dryRun,
    startedAt,
    finishedAt: new Date(endMs).toISOString(),
    durationMs: endMs - startMs,
    policyUpdated,
    entityCounts: {
      categories: catStats,
      users: userStats,
      sellerProfiles: sellerStats,
      sellerDocuments: docStats,
      products: prodStats,
      orders: orderStats,
      paymentTransactions: txnStats,
      ledgerEntries: ledgerStats,
      auditEvents: auditStats,
    },
    rejectedRecords,
  };
}
