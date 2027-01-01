import { ProductVideos } from "../storefront/product-video.js";
import { SizeCharts } from "../storefront/size-chart.js";
import { BuyerInquiries,graceMs } from "./buyer-inquiries.js";
import type { StorefrontDraftConfig, StorefrontDraftRecord } from "../storefront/storefront-draft.js";
import type { StaffInvite } from "./repository.interface.js";
import { safePreferences, type CustomerProfileDetails, type CustomerProfilePatch } from "../types/customer-profile.js";
import { candidateFor, matchesCatalogue, queryWords } from "../storefront/search-lexical.js";
import { availableVariants, sortCatalogue } from "../storefront/catalogue-stock.js";
import { discoveryScanLimit, rankDeliveredSales, simulatedPaymentMethods } from "../storefront/trending.js";
import { storeSlugFor } from "../storefront/channels.js";
import {
  reviewPageSize, type ReviewStatus, type ReviewDecision, type ReviewText, type ReviewPurchase,
} from "../types/product-review.js";
import {
  priorStage, type ExchangeStep,
  returnPageSize, type OrderReturn, type SellerOrderReturn, type ReturnDecision, type ReturnFilter, type ReturnSubmission,
  type ReturnSubmissionResult,
} from "../types/order-return.js";
import crypto from "crypto";
import { PrismaClient, Prisma } from "@prisma/client";
import {
  DocumentType,
  SecurityAuditEventRecord,
  SellerDocumentRecord,
  SellerProfileRecord,
  SessionRecord,
  UserRecord,
  UserRole,
  VerificationStatus,
} from "../types/auth.js";
import {
  ApprovedTaxConfig,
  CategoryRecord,
  CodCollectionStatus,
  CustomerOrderRecord,
  FulfilmentStatus,
  FulfilmentSubOrderRecord,
  LedgerEntryType,
  LedgerStatus,
  OrderAddress,
  OrderItemRecord,
  OrderPaymentStatus,
  PaymentTransactionRecord,
  ProductAudience,
  ProductModerationStatus,
  ProductRecord,
  ProductVariantRecord,
  RepricedCart,
  SettlementLedgerRecord,
  ShippingMethod,
  TaxVerificationStatus,
} from "../types/marketplace.js";
import { MfaService } from "../auth/mfa.service.js";
import {
  evaluateDemoSeedingPolicy,
  resolveRuntimeEnvironment,
  SecurityConfigurationError,
} from "../config/security-config.js";
import {
  DemoUserSeedResult,
  IMarketplaceRepository,
  MarketplacePolicyConfig,
  OrderCreationOptions,
} from "./repository.interface.js";
import {
  allocateShipping,
  assertFulfilmentTransition,
  buildDefaultCategoriesList,
  buildDemoUsersList,
  computeLedgerBalance,
  computeRepricedCartFromLookup,
  validateHsnAndGst,
  validateOrderAddress,
  validatePolicyConfigPatch,
  validateVariantFinancialInputs,
  resolveVariantEditTargets,
  validateAvailableStock,
  VariantResolutionLookup,
} from "./marketplace-helpers.js";

function toNum(val: any, fallback = 0): number {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "number") return val;
  if (typeof val === "object" && typeof val.toNumber === "function") {
    return val.toNumber();
  }
  const parsed = Number(val.toString());
  return Number.isNaN(parsed) ? fallback : parsed;
}

function toOptNum(val: any): number | null {
  if (val === null || val === undefined) return null;
  return toNum(val);
}

class OrderStateError extends Error {
  readonly statusCode = 409;
}

const POLICY_CONFIG_DB_KEY = "marketplace_policy_config";

export interface PrismaRepositoryOptions {
  prisma?: PrismaClient | any;
  policyConfig?: Partial<MarketplacePolicyConfig>;
  env?: NodeJS.ProcessEnv;
  url?: string;
}

/**
 * Production PostgreSQL persistence implementation backed by PrismaClient.
 * Preserves the exact IMarketplaceRepository contract while executing critical
 * multi-entity writes inside serializable/atomic database transactions.
 */
export class PrismaMarketplaceRepository implements IMarketplaceRepository {
  public readonly prisma: PrismaClient | any;
  public readonly policyConfig: MarketplacePolicyConfig;
  private readonly env: NodeJS.ProcessEnv;
  private initialized = false;
  private pendingPolicySync: Promise<void> | null = null;

  constructor(options?: PrismaRepositoryOptions) {
    this.env = options?.env ?? process.env;
    this.prisma = options?.prisma ?? new PrismaClient({ datasourceUrl: options?.url });
    this.policyConfig = {
      gstRate: options?.policyConfig?.gstRate ?? (Number(this.env.GST_RATE) || 0.05),
      freeShippingThreshold:
        options?.policyConfig?.freeShippingThreshold ??
        (Number(this.env.FREE_SHIPPING_THRESHOLD) || 2999),
      standardShippingFee:
        options?.policyConfig?.standardShippingFee ??
        (Number(this.env.STANDARD_SHIPPING_FEE) || 250),
      standardCommissionRate:
        options?.policyConfig?.standardCommissionRate ??
        (Number(this.env.STANDARD_COMMISSION_RATE) || 0.12),
    };
  }

  public async initialize(): Promise<void> {
    if (this.initialized) return;

    // 1 & 2. Hydrate policy config and check category count in parallel
    const [savedPolicy, catCount] = await Promise.all([
      this.prisma.systemConfiguration.findUnique({
        where: { key: POLICY_CONFIG_DB_KEY },
      }),
      this.prisma.category.count(),
    ]);
    if (savedPolicy && savedPolicy.valueJson && typeof savedPolicy.valueJson === "object") {
      Object.assign(
        this.policyConfig,
        validatePolicyConfigPatch(this.policyConfig, savedPolicy.valueJson as Partial<MarketplacePolicyConfig>)
      );
    }
    if (catCount === 0) {
      const defaults = buildDefaultCategoriesList();
      if (typeof this.prisma.category.createMany === "function") {
        await this.prisma.category.createMany({
          data: defaults.map((cat) => ({
            id: cat.id,
            name: cat.name,
            slug: cat.slug,
            description: cat.description,
            parentId: cat.parentId ?? null,
            displayOrder: cat.displayOrder,
            image: cat.image ?? null,
            subtitle: cat.subtitle ?? null,
            merchandisingTag: cat.merchandisingTag ?? null,
            isActive: cat.isActive !== undefined ? cat.isActive : true,
            showOnHomepage: cat.showOnHomepage !== undefined ? cat.showOnHomepage : true,
          })),
          skipDuplicates: true,
        });
        const subRows = defaults.flatMap((cat) =>
          (cat.subcategories || []).map((s) => ({
            id: s.id,
            categoryId: cat.id,
            name: s.name,
            slug: s.slug,
          }))
        );
        if (subRows.length > 0 && typeof this.prisma.subcategory?.createMany === "function") {
          await this.prisma.subcategory.createMany({ data: subRows, skipDuplicates: true });
        }
      } else {
        for (const cat of defaults) {
          await this.addCategory(cat);
        }
      }
    }

    this.initialized = true;
  }

  public async flushPendingPolicySync(): Promise<void> {
    if (this.pendingPolicySync) {
      await this.pendingPolicySync.catch(() => undefined);
    }
  }

  public async disconnect(): Promise<void> {
    await this.flushPendingPolicySync();
    if (typeof this.prisma.$disconnect === "function") {
      await this.prisma.$disconnect();
    }
  }

  /**
   * Executes an interactive Serializable transaction with bounded exponential jitter
   * retry for PostgreSQL serialization failures (Prisma P2034 / SQLSTATE 40001).
   */
  private async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    return await this.prisma.$transaction(fn, {
      maxWait: 10_000,
      timeout: 25_000,
    });
  }

  private async runSerializableTransaction<T>(fn: (tx: any) => Promise<T>, maxRetries = 4): Promise<T> {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await this.prisma.$transaction(fn, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 10_000,
          timeout: 25_000,
        });
      } catch (err: any) {
        const isSerializationConflict =
          err?.code === "P2034" ||
          err?.meta?.code === "40001" ||
          (typeof err?.message === "string" &&
            (err.message.includes("P2034") ||
              err.message.includes("could not serialize access") ||
              err.message.includes("deadlock detected")));
        if (!isSerializationConflict || attempt === maxRetries) {
          throw err;
        }
        const jitterMs = 15 + Math.floor(Math.random() * 30 * (attempt + 1));
        await new Promise((res) => setTimeout(res, jitterMs));
      }
    }
    throw new Error("Exhausted serializable transaction retries.");
  }

  public async ping(): Promise<boolean> {
    try {
      if (typeof this.prisma.$queryRaw === "function") {
        await this.prisma.$queryRaw`SELECT 1`;
        return true;
      }
      await this.prisma.category.count();
      return true;
    } catch {
      return false;
    }
  }

  public async seedDemoUsers(env: NodeJS.ProcessEnv = this.env): Promise<DemoUserSeedResult> {
    const runtime = resolveRuntimeEnvironment(env);
    if (runtime.isProduction) {
      throw new SecurityConfigurationError(
        "SECURITY VIOLATION: Demo user seeding is strictly forbidden in production.",
        "DEMO_SEED_FORBIDDEN_IN_PRODUCTION"
      );
    }

    const policy = evaluateDemoSeedingPolicy(env);
    if (!policy.enabled) {
      return {
        seeded: false,
        seededCount: 0,
        skippedCount: 0,
        reason: policy.reason,
      };
    }

    const demoUsers = buildDemoUsersList(env);
    let seededCount = 0;
    let skippedCount = 0;

    for (const demoUser of demoUsers) {
      const existingById = await this.prisma.user.findUnique({ where: { id: demoUser.id } });
      const existingByEmail = await this.prisma.user.findUnique({
        where: { email: demoUser.email.toLowerCase() },
      });
      if (existingById || existingByEmail) {
        skippedCount += 1;
        continue;
      }
      await this.createUser(demoUser);
      seededCount += 1;
    }

    return {
      seeded: true,
      seededCount,
      skippedCount,
      reason: policy.reason,
    };
  }

  // ------------------- MAPPERS -------------------
  private mapUser(row: any): UserRecord {
    return {
      id: row.id,
      email: row.email,
      phone: row.phone ?? null,
      passwordHash: row.passwordHash,
      role: row.role as UserRole,
      isActive: Boolean(row.isActive),
      isMfaEnabled: Boolean(row.isMfaEnabled),
      mfaSecret: row.mfaSecretEncrypted ?? null,
      pendingMfaSecret: row.pendingMfaSecretEncrypted ?? null,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }

  private mapSellerProfile(row: any): SellerProfileRecord {
    return {
      id: row.id,
      userId: row.userId,
      storeName: row.storeName,
      storeSlug: row.storeSlug ?? null,
      requestedStoreDomain: row.requestedStoreDomain ?? null,
      businessGstin: row.businessGstin ?? null,
      businessPan: row.businessPan ?? null,
      registeredAddress: row.registeredAddress ?? null,
      verificationStatus: row.verificationStatus as VerificationStatus,
      rejectionReason: row.rejectionReason ?? null,
      verifiedAt: row.verifiedAt ? new Date(row.verifiedAt) : null,
      verifiedByUserId: row.verifiedByUserId ?? null,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }

  private mapSellerDocument(row: any): SellerDocumentRecord {
    return {
      id: row.id,
      sellerId: row.sellerId,
      documentType: row.documentType as DocumentType,
      privateStorageKey: row.privateStorageKey,
      originalFileName: row.originalFileName,
      mimeType: row.mimeType,
      fileSizeBytes: row.fileSizeBytes,
      verificationStatus: row.verificationStatus as VerificationStatus,
      reviewedByUserId: row.reviewedByUserId ?? null,
      reviewedAt: row.reviewedAt ? new Date(row.reviewedAt) : null,
      rejectionReason: row.rejectionReason ?? null,
      createdAt: new Date(row.createdAt),
    };
  }

  private mapCategory(row: any): CategoryRecord {
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      parentId: row.parentId ?? null,
      displayOrder: row.displayOrder,
      image: row.image ?? undefined,
      subtitle: row.subtitle ?? undefined,
      merchandisingTag: row.merchandisingTag ?? undefined,
      isActive: row.isActive,
      showOnHomepage: row.showOnHomepage,
      subcategories: Array.isArray(row.subcategories)
        ? row.subcategories.map((s: any) => ({ id: s.id, name: s.name, slug: s.slug }))
        : undefined,
    };
  }

  private mapTaxConfig(row: any): ApprovedTaxConfig {
    return {
      id: row.id,
      productId: row.productId,
      hsnCode: row.hsnCode,
      approvedGstRate: toNum(row.approvedGstRate),
      taxCategory: row.taxCategory,
      effectiveFrom: new Date(row.effectiveFrom),
      effectiveTo: row.effectiveTo ? new Date(row.effectiveTo) : null,
      approvedByUserId: row.approvedByUserId,
      approvedAt: new Date(row.approvedAt),
      decisionReason: row.decisionReason ?? null,
      reviewNotes: row.reviewNotes ?? null,
      substantiveReviewNotes: row.substantiveReviewNotes ?? null,
      statutoryScheduleReference: row.statutoryScheduleReference ?? null,
      supportingDocRef: row.supportingDocRef ?? null,
      version: row.version,
    };
  }

  private mapProduct(row: any): ProductRecord {
    const activeTax = Array.isArray(row.taxConfigs)
      ? row.taxConfigs.find((t: any) => t.isCurrent) ?? row.taxConfigs[0]
      : null;

    return {
      id: row.id,
      sellerId: row.sellerId,
      categoryId: row.categoryId,
      subcategoryId: row.subcategoryId ?? null,
      audience: (row.audience as ProductAudience) ?? undefined,
      title: row.title,
      slug: row.slug,
      description: row.description,
      fabricMaterial: row.fabricMaterial,
      occasion: row.occasion,
      fit: row.fit,
      careInstructions: row.careInstructions,
      moderationStatus: row.moderationStatus as ProductModerationStatus,
      rejectionReason: row.rejectionReason ?? null,
      brandClaim: row.brandClaim ?? null,
      brandAuthorizationDocKey: row.brandAuthorizationDocKey ?? null,
      images: Array.isArray(row.images) ? [...row.images] : [],
      isActive: Boolean(row.isActive),
      marketplaceListed: row.marketplaceListed !== false,
      storeListed: row.storeListed !== false,
      styleTags: Array.isArray(row.styleTags) ? [...row.styleTags] : [],
      costPrice: toOptNum(row.costPrice),
      proposedHsn: row.proposedHsn ?? null,
      proposedGstRate: toOptNum(row.proposedGstRate),
      taxCategory: row.taxCategory ?? null,
      taxClassificationNotes: row.taxClassificationNotes ?? null,
      taxSupportingDocKey: row.taxSupportingDocKey ?? null,
      taxVerificationStatus: (row.taxVerificationStatus as TaxVerificationStatus) ?? TaxVerificationStatus.PENDING_REVIEW,
      taxRejectionReason: row.taxRejectionReason ?? null,
      taxRequestedChanges: row.taxRequestedChanges ?? null,
      approvedTaxConfig: activeTax ? this.mapTaxConfig(activeTax) : null,
      shippingMethod: (row.shippingMethod as ShippingMethod) ?? ShippingMethod.PLATFORM_STANDARD,
      sellerDeliveryCharge: toNum(row.sellerDeliveryCharge, 0),
      dispatchLeadDays: row.dispatchLeadDays ?? 3,
      serviceableRegions: Array.isArray(row.serviceableRegions) ? [...row.serviceableRegions] : ["ALL_INDIA"],
      discountConfig: (row.discountConfigJson as { maxDiscountPct?: number; discountNote?: string } | null) ?? null,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }

  private mapVariant(row: any): ProductVariantRecord {
    return {
      id: row.id,
      productId: row.productId,
      sku: row.sku,
      colorName: row.colorName,
      colorHex: row.colorHex,
      sizeName: row.sizeName,
      mrp: toNum(row.mrp),
      price: toNum(row.price),
      costPrice: toOptNum(row.costPrice),
      availableStock: row.inventory ? Number(row.inventory.availableStock) : Number(row.availableStock ?? 0),
      reservedStock: row.inventory ? Number(row.inventory.reservedStock) : Number(row.reservedStock ?? 0),
    };
  }

  private mapSubOrder(row: any): FulfilmentSubOrderRecord {
    return {
      id: row.id,
      parentOrderId: row.parentOrderId,
      sellerId: row.sellerId,
      sellerStoreName: row.sellerStoreName,
      subOrderNumber: row.subOrderNumber,
      subtotal: toNum(row.subtotal),
      taxAmount: toNum(row.taxAmount),
      shippingFee: toNum(row.shippingFee),
      commissionRate: toNum(row.commissionRate),
      commissionAmount: toNum(row.commissionAmount),
      netSellerAmount: toNum(row.netSellerAmount),
      status: row.status as FulfilmentStatus,
      carrierName: row.carrierName ?? null,
      trackingNumber: row.trackingNumber ?? null,
      dispatchedAt: row.dispatchedAt ? new Date(row.dispatchedAt) : null,
      deliveredAt: row.deliveredAt ? new Date(row.deliveredAt) : null,
      items: Array.isArray(row.items)
        ? row.items.map(
            (it: any): OrderItemRecord => ({
              id: it.id,
              subOrderId: it.subOrderId,
              variantId: it.variantId,
              productName: it.productName,
              color: it.color,
              size: it.size,
              sku: it.sku,
              unitPrice: toNum(it.unitPrice),
              quantity: it.quantity,
              lineTotal: toNum(it.lineTotal),
              hsnCode: it.hsnCode ?? undefined,
              gstRate: toOptNum(it.gstRate) ?? undefined,
              taxAmount: toOptNum(it.taxAmount) ?? undefined,
              approvedTaxConfigId: it.approvedTaxConfigId ?? undefined,
            })
          )
        : [],
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }

  private mapOrder(row: any): CustomerOrderRecord {
    return {
      id: row.id,
      customerId: row.customerId,
      customerEmail: row.customerEmail,
      orderNumber: row.orderNumber,
      ...(row.shippingOffer?{shippingOffer:row.shippingOffer}:{}),
      storeSellerId: row.storeSellerId ?? null,
      totalAmount: toNum(row.totalAmount),
      taxAmount: toNum(row.taxAmount),
      shippingFee: toNum(row.shippingFee),
      paymentStatus: row.paymentStatus as OrderPaymentStatus,
      shippingAddress: row.shippingAddressJson as OrderAddress,
      subOrders: Array.isArray(row.subOrders) ? row.subOrders.map((s: any) => this.mapSubOrder(s)) : [],
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }

  private mapLedger(row: any): SettlementLedgerRecord {
    return {
      id: row.id,
      sellerId: row.sellerId,
      subOrderId: row.subOrderId ?? null,
      entryType: row.entryType as LedgerEntryType,
      amount: toNum(row.amount),
      balanceAfter: toNum(row.balanceAfter),
      referenceNote: row.referenceNote,
      status: row.status as LedgerStatus,
      createdAt: new Date(row.createdAt),
    };
  }

  // ------------------- USER REPOSITORY -------------------
  public async createUser(user: UserRecord, firstOwner = false): Promise<UserRecord> {
    const normalizedEmail = user.email.toLowerCase().trim();
    const isAdminRole =
      user.role === UserRole.SUPER_ADMIN ||
      user.role === UserRole.CATALOG_MODERATOR ||
      user.role === UserRole.FINANCE_OPERATOR;

    const mfaSecret = user.mfaSecret ? MfaService.encryptSecret(user.mfaSecret, this.env) : null;
    const pendingSecret = user.pendingMfaSecret ? MfaService.encryptSecret(user.pendingMfaSecret, this.env) : null;
    const created = await this.runSerializableTransaction(async (tx: any) => {
      if (firstOwner && await tx.user.count({ where: { role: UserRole.SUPER_ADMIN } })) {
        throw new OrderStateError("An owner account already exists.");
      }
      const createdUser = await tx.user.create({
        data: {
          id: user.id,
          email: normalizedEmail,
          phone: user.phone ?? null,
          passwordHash: user.passwordHash,
          role: user.role,
          isActive: user.isActive,
          isMfaEnabled: user.isMfaEnabled,
          mfaSecretEncrypted: mfaSecret,
          pendingMfaSecretEncrypted: pendingSecret,
          createdAt: user.createdAt ?? new Date(),
          updatedAt: user.updatedAt ?? new Date(),
        },
      });

      if (user.role === UserRole.CUSTOMER) {
        await tx.customerProfile.create({
          data: { id: crypto.randomUUID(), userId: createdUser.id },
        });
      } else if (isAdminRole) {
        await tx.adminProfile.create({
          data: { id: crypto.randomUUID(), userId: createdUser.id, department: user.role },
        });
      }

      if (user.mfaSecret) {
        await tx.mfaFactor.create({
          data: {
            id: crypto.randomUUID(),
            userId: createdUser.id,
            factorType: "TOTP",
            secretEncrypted: mfaSecret,
            isVerified: Boolean(user.isMfaEnabled),
          },
        });
      }

      return createdUser;
    });

    return this.mapUser(created);
  }

  public async findUserById(id: string): Promise<UserRecord | null> {
    const row = await this.prisma.user.findUnique({ where: { id } });
    return row ? this.mapUser(row) : null;
  }

  public async findUserByEmail(email: string): Promise<UserRecord | null> {
    const row = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
    return row ? this.mapUser(row) : null;
  }

  readonly videos = new ProductVideos(()=>this.prisma);
  readonly sizeCharts = new SizeCharts(()=>this.prisma);
  async eraseEmptyAccount(buyer:string,id:string,passwordHash:string,audit:SecurityAuditEventRecord){
    const blocked=new Error("Account retained");
    try{
      return await (this.prisma as PrismaClient).$transaction(async tx=>{
        const claim=await tx.buyerInquiry.updateMany({where:{id,buyerId:buyer,productId:null,
          status:"REVIEWING",clearedAt:{not:null},createdAt:{lte:new Date(Date.now()-graceMs)}},data:{clearedAt:null}});
        if(!claim.count)return false;
        const removed=await tx.user.deleteMany({where:{id:buyer,passwordHash,role:"CUSTOMER",
          isActive:true,isMfaEnabled:false,adminProfile:null,sellerProfile:null,staffInvitations:{none:{}},
          orders:{none:{}},productReviews:{none:{}},returnRequests:{none:{}},supportTickets:{none:{}}}});
        if(removed.count!==1)throw blocked;
        await this.recordEvent(audit,tx);
        return true;
      },{isolationLevel:"Serializable"});
    }catch(e){
      if(e===blocked||["P2003","P2034"].includes((e as {code:string}).code))return false;
      throw e;
    }
  }

  readonly inquiries = new BuyerInquiries(()=>this.prisma);
  public async deliveryAddress(userId:string):Promise<OrderAddress | null> {
    return this.prisma.address.findFirst({where:{customerId:userId,isDefault:true},
      select:{recipientName:true,street:true,city:true,state:true,postalCode:true,country:true,phone:true}});
  }
  public async saveDeliveryAddress(userId:string, address:OrderAddress | null) {
    await this.runSerializableTransaction(async tx => {
      await tx.address.deleteMany({where:{customerId:userId,isDefault:true}});
      if(address) await tx.address.create({data:{...address,customerId:userId,isDefault:true}});
    });
  }
  public async savedProducts(userId:string):Promise<string[]> {
    const row = await this.prisma.wishlist.findUnique({where:{customerId:userId},
      select:{items:{select:{productId:true},orderBy:{productId:"asc"}}}});
    return row?.items.map((item:{productId:string}) => item.productId) ?? [];
  }
  public async changeSavedProduct(userId:string,productId:string,saved:boolean):Promise<boolean> {
    return this.runSerializableTransaction(async tx=>{
      const list=await tx.wishlist.upsert({where:{customerId:userId},update:{updatedAt:new Date()},create:{customerId:userId}});
      const wishlistId=list.id;
      if(!saved)await tx.wishlistItem.deleteMany({where:{wishlistId,productId}});
      else {
        const existing=await tx.wishlistItem.findUnique({where:{wishlistId_productId:{wishlistId,productId}}});
        if(existing)return true;
        if(await tx.wishlistItem.count({where:{wishlistId}})>=200)return false;
        await tx.wishlistItem.create({data:{wishlistId,productId}});
      }
      return true;
    });
  }
  public async replaceSavedProducts(userId:string, ids:string[]) {
    await this.runSerializableTransaction(async tx => {
      const list = await tx.wishlist.upsert({where:{customerId:userId},update:{updatedAt:new Date()},create:{customerId:userId}});
      await tx.wishlistItem.deleteMany({where:{wishlistId:list.id}});
      if(ids.length) await tx.wishlistItem.createMany({data:ids.map(productId=>({productId,wishlistId:list.id}))});
    });
  }

  public async getCustomerProfileDetails(userId:string):Promise<CustomerProfileDetails>{
    const row=await this.prisma.user.findUnique({where:{id:userId},select:{phone:true,customerProfile:{select:{displayName:true,preferencesJson:true}}}});
    if(!row)throw new Error("User not found.");
    return {phone:row.phone??null,displayName:row.customerProfile?.displayName??null,preferences:safePreferences(row.customerProfile?.preferencesJson)};
  }

  public async updateCustomerProfile(userId:string,updates:CustomerProfilePatch):Promise<CustomerProfileDetails>{
    return this.runSerializableTransaction(async(tx:any)=>{
      const user=await tx.user.update({where:{id:userId},data:{...(updates.phone!==undefined?{phone:updates.phone}:{}),updatedAt:new Date()},select:{phone:true}});
      const previous=await tx.customerProfile.findUnique({where:{userId}});
      const displayName=updates.displayName!==undefined?updates.displayName:previous?.displayName??null;
      const preferences={...safePreferences(previous?.preferencesJson),...updates.preferences};
      await tx.customerProfile.upsert({where:{userId},create:{userId,displayName,preferencesJson:preferences},update:{displayName,preferencesJson:preferences}});
      return {phone:user.phone??null,displayName,preferences};
    });
  }

  public async updateUserRole(userId: string, role: UserRole): Promise<void> {
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) throw new Error("User not found.");
    await this.prisma.user.update({
      where: { id: userId },
      data: { role, updatedAt: new Date() },
    });
  }

  public async updateUserMfaConfig(
    userId: string,
    updates: { isMfaEnabled?: boolean; mfaSecret?: string | null; pendingMfaSecret?: string | null }
  ): Promise<UserRecord> {
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) throw new Error("User not found.");

    const encryptedSecret =
      updates.mfaSecret !== undefined
        ? updates.mfaSecret
          ? MfaService.encryptSecret(updates.mfaSecret, this.env)
          : null
        : undefined;
    const encryptedPending =
      updates.pendingMfaSecret !== undefined
        ? updates.pendingMfaSecret
          ? MfaService.encryptSecret(updates.pendingMfaSecret, this.env)
          : null
        : undefined;

    const updated = await this.runTransaction(async (tx: any) => {
      const row = await tx.user.update({
        where: { id: userId },
        data: {
          ...(updates.isMfaEnabled !== undefined ? { isMfaEnabled: updates.isMfaEnabled } : {}),
          ...(encryptedSecret !== undefined ? { mfaSecretEncrypted: encryptedSecret } : {}),
          ...(encryptedPending !== undefined ? { pendingMfaSecretEncrypted: encryptedPending } : {}),
          updatedAt: new Date(),
        },
      });

      const activeSecret = encryptedSecret ?? encryptedPending;
      if (activeSecret) {
        const existingFactor = await tx.mfaFactor.findFirst({ where: { userId } });
        if (existingFactor) {
          await tx.mfaFactor.update({
            where: { id: existingFactor.id },
            data: {
              secretEncrypted: activeSecret,
              isVerified: Boolean(updates.isMfaEnabled ?? row.isMfaEnabled),
              updatedAt: new Date(),
            },
          });
        } else {
          await tx.mfaFactor.create({
            data: {
              id: crypto.randomUUID(),
              userId,
              factorType: "TOTP",
              secretEncrypted: activeSecret,
              isVerified: Boolean(updates.isMfaEnabled ?? row.isMfaEnabled),
            },
          });
        }
      } else if (updates.isMfaEnabled === false && encryptedSecret === null) {
        await tx.mfaFactor.deleteMany({ where: { userId } });
      }

      return row;
    });

    return this.mapUser(updated);
  }

  // ------------------- SESSION REPOSITORY -------------------
  public async createSession(session: SessionRecord): Promise<void> {
    await this.prisma.session.create({
      data: {
        id: session.id,
        userId: session.userId,
        tokenHash: session.tokenHash,
        expiresAt: session.expiresAt,
        revokedAt: session.revokedAt ?? null,
        ipHash: session.ipHash ?? null,
        userAgent: session.userAgent ?? null,
        createdAt: session.createdAt ?? new Date(),
      },
    });
  }

  public async findSessionById(id: string): Promise<SessionRecord | null> {
    const row = await this.prisma.session.findUnique({ where: { id } });
    if (!row) return null;
    return {
      id: row.id,
      userId: row.userId,
      tokenHash: row.tokenHash,
      expiresAt: new Date(row.expiresAt),
      revokedAt: row.revokedAt ? new Date(row.revokedAt) : null,
      ipHash: row.ipHash ?? null,
      userAgent: row.userAgent ?? null,
      createdAt: new Date(row.createdAt),
    };
  }

  public async revokeSession(id: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  public async revokeAllUserSessions(userId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  // ------------------- SELLER PROFILE REPOSITORY -------------------
  public async createSellerProfile(profile: SellerProfileRecord): Promise<SellerProfileRecord> {
    const row = await this.runTransaction(async (tx: any) => {
      const created = await tx.sellerProfile.create({
        data: {
          id: profile.id,
          userId: profile.userId,
          storeName: profile.storeName,
          storeSlug: profile.storeSlug ?? storeSlugFor(profile.storeName, profile.id),
          businessGstin: profile.businessGstin ?? null,
          businessPan: profile.businessPan ?? null,
          registeredAddress: profile.registeredAddress ?? null,
          verificationStatus: profile.verificationStatus,
          rejectionReason: profile.rejectionReason ?? null,
          verifiedAt: profile.verifiedAt ?? null,
          verifiedByUserId: profile.verifiedByUserId ?? null,
          createdAt: profile.createdAt ?? new Date(),
          updatedAt: profile.updatedAt ?? new Date(),
        },
      });

      await tx.sellerApplication.create({
        data: {
          id: crypto.randomUUID(),
          sellerId: created.id,
          submittedPayloadJson: {
            storeName: profile.storeName,
            businessGstin: profile.businessGstin ?? null,
            businessPan: profile.businessPan ?? null,
            registeredAddress: profile.registeredAddress ?? null,
          },
          status: profile.verificationStatus,
        },
      });

      return created;
    });

    return this.mapSellerProfile(row);
  }

  private mapStorefrontDraft(row: StorefrontDraftConfig & { revision: number; updatedAt: Date }): StorefrontDraftRecord {
    return {
      headline: row.headline, intro: row.intro, theme: row.theme, featuredSlug: row.featuredSlug,
      seoTitle: row.seoTitle, seoDescription: row.seoDescription, featuredSections: [...row.featuredSections],
      revision: row.revision, updatedAt: row.updatedAt.toISOString(),
    };
  }

  public async getSellerStorefrontDraft(sellerId: string): Promise<StorefrontDraftRecord | null> {
    const row = await this.prisma.sellerStorefrontDraft.findUnique({ where: { sellerId } });
    return row ? this.mapStorefrontDraft(row) : null;
  }

  public async saveSellerStorefrontDraft(sellerId: string, expectedRevision: number, config: StorefrontDraftConfig): Promise<StorefrontDraftRecord | null> {
    try {
      // The PK protects simultaneous first saves, the revision predicate protects later saves.
      const row = expectedRevision === 0
        ? await this.prisma.sellerStorefrontDraft.create({ data: { ...config, sellerId, revision: 1 } })
        : await this.prisma.sellerStorefrontDraft.update({
            where: { sellerId, revision: expectedRevision },
            data: { ...config, revision: { increment: 1 } },
          });
      return this.mapStorefrontDraft(row);
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if ((expectedRevision === 0 && code === "P2002") || (expectedRevision > 0 && code === "P2025")) return null;
      throw error;
    }
  }

  public async updateSellerDomainRequest(sellerId: string, domain: string | null): Promise<void> {
    await this.prisma.sellerProfile.update({ where: { id: sellerId }, data: { requestedStoreDomain: domain } });
  }

  public async findSellerProfileByStoreSlug(slug: string): Promise<SellerProfileRecord | null> {
    const row = await this.prisma.sellerProfile.findUnique({ where: { storeSlug: slug } });
    return row ? this.mapSellerProfile(row) : null;
  }

  public async findSellerProfileById(id: string): Promise<SellerProfileRecord | null> {
    const row = await this.prisma.sellerProfile.findUnique({ where: { id } });
    return row ? this.mapSellerProfile(row) : null;
  }

  public async findSellerProfileByUserId(userId: string): Promise<SellerProfileRecord | null> {
    const row = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    return row ? this.mapSellerProfile(row) : null;
  }

  public async listAllSellers(): Promise<SellerProfileRecord[]> {
    const rows = await this.prisma.sellerProfile.findMany({ orderBy: { createdAt: "desc" } });
    return rows.map((r: any) => this.mapSellerProfile(r));
  }

  public async updateSellerStatus(
    sellerId: string,
    status: VerificationStatus,
    reviewerId: string,
    reason?: string
  ): Promise<void> {
    const existing = await this.prisma.sellerProfile.findUnique({ where: { id: sellerId } });
    if (!existing) throw new Error("Seller profile not found.");

    const now = new Date();
    await this.runTransaction(async (tx: any) => {
      await tx.sellerProfile.update({
        where: { id: sellerId },
        data: {
          verificationStatus: status,
          verifiedByUserId: reviewerId,
          verifiedAt: now,
          rejectionReason: reason || null,
          updatedAt: now,
        },
      });

      await tx.sellerVerification.create({
        data: {
          id: crypto.randomUUID(),
          sellerId,
          reviewerUserId: reviewerId,
          decision: status,
          reason: reason || null,
          verifiedAt: now,
        },
      });

      if (status === VerificationStatus.APPROVED) {
        await tx.user.updateMany({
          where: { id: existing.userId, role: UserRole.SELLER_APPLICANT },
          data: { role: UserRole.APPROVED_SELLER, updatedAt: now },
        });
      } else {
        const demoted = await tx.user.updateMany({
          where: { id: existing.userId, role: UserRole.APPROVED_SELLER },
          data: { role: UserRole.SELLER_APPLICANT, updatedAt: now },
        });
        if (demoted.count > 0) await tx.session.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: now },
        });
      }
    });
  }

  // ------------------- SELLER DOCUMENT REPOSITORY -------------------
  public async createSellerDocument(doc: SellerDocumentRecord): Promise<SellerDocumentRecord> {
    const row = await this.prisma.sellerDocument.create({
      data: {
        id: doc.id,
        sellerId: doc.sellerId,
        documentType: doc.documentType,
        privateStorageKey: doc.privateStorageKey,
        originalFileName: doc.originalFileName,
        mimeType: doc.mimeType,
        fileSizeBytes: doc.fileSizeBytes,
        verificationStatus: doc.verificationStatus,
        reviewedByUserId: doc.reviewedByUserId ?? null,
        reviewedAt: doc.reviewedAt ?? null,
        rejectionReason: doc.rejectionReason ?? null,
        createdAt: doc.createdAt ?? new Date(),
      },
    });
    return this.mapSellerDocument(row);
  }

  public async findSellerDocumentById(id: string): Promise<SellerDocumentRecord | null> {
    const row = await this.prisma.sellerDocument.findUnique({ where: { id } });
    return row ? this.mapSellerDocument(row) : null;
  }

  public async findSellerDocumentByStorageKey(storageKey: string): Promise<SellerDocumentRecord | null> {
    const row = await this.prisma.sellerDocument.findUnique({
      where: { privateStorageKey: storageKey },
    });
    return row ? this.mapSellerDocument(row) : null;
  }

  public async listSellerDocuments(sellerId: string): Promise<SellerDocumentRecord[]> {
    const rows = await this.prisma.sellerDocument.findMany({
      where: { sellerId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r: any) => this.mapSellerDocument(r));
  }

  // ------------------- CATEGORIES -------------------
  public async listCategories(includeInactive = false): Promise<CategoryRecord[]> {
    const rows = await this.prisma.category.findMany({
      where: includeInactive ? undefined : { isActive: true },
      include: {
        subcategories: true,
        _count: { select: { products: { where: {
          ...this.publishedProductFilter(),
          marketplaceListed: true,
          variants: { some: { inventory: { availableStock: { gt: 0 } } } },
        } } } },
      },
      orderBy: [{ displayOrder: "asc" }, { id: "asc" }],
    });
    return rows.map((r: any) => ({ ...this.mapCategory(r), productCount: r._count.products }));
  }

  public async getCategoryProductCounts(): Promise<Record<string, number>> {
    const categories = await this.prisma.category.findMany({ select: { id: true } });
    const counts: Record<string, number> = {};
    for (const c of categories) {
      counts[c.id] = 0;
    }

    const products = await this.prisma.product.findMany({
      where: {
        ...this.publishedProductFilter(),
      },
      include: {
        variants: {
          include: { inventory: true },
        },
      },
    });

    for (const prod of products) {
      const totalStock = (prod.variants || []).reduce(
        (sum: number, v: any) => sum + Number(v.inventory?.availableStock ?? 0),
        0
      );
      if (totalStock <= 0) continue;
      if (counts[prod.categoryId] !== undefined) {
        counts[prod.categoryId] += 1;
      }
    }
    return counts;
  }

  public async findCategoryById(id: string): Promise<CategoryRecord | null> {
    const row = await this.prisma.category.findUnique({
      where: { id },
      include: { subcategories: true },
    });
    return row ? this.mapCategory(row) : null;
  }

  public async findCategoryBySlug(slug: string): Promise<CategoryRecord | null> {
    const row = await this.prisma.category.findUnique({
      where: { slug },
      include: { subcategories: true },
    });
    return row ? this.mapCategory(row) : null;
  }

  public async addCategory(cat: CategoryRecord): Promise<CategoryRecord> {
    const existingBySlug = await this.prisma.category.findUnique({ where: { slug: cat.slug } });
    if (existingBySlug) {
      throw new Error(`Category slug '${cat.slug}' already exists.`);
    }

    const created = await this.prisma.category.create({
      data: {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        parentId: cat.parentId ?? null,
        displayOrder: cat.displayOrder,
        image: cat.image ?? null,
        subtitle: cat.subtitle ?? null,
        merchandisingTag: cat.merchandisingTag ?? null,
        isActive: cat.isActive !== undefined ? cat.isActive : true,
        showOnHomepage: cat.showOnHomepage !== undefined ? cat.showOnHomepage : true,
        subcategories: cat.subcategories?.length
          ? {
              create: cat.subcategories.map((s) => ({
                id: s.id,
                name: s.name,
                slug: s.slug,
              })),
            }
          : undefined,
      },
      include: { subcategories: true },
    });

    return this.mapCategory(created);
  }

  public async updateCategory(id: string, updates: Partial<CategoryRecord>): Promise<CategoryRecord> {
    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (!existing) throw new Error(`Category '${id}' not found.`);

    if (updates.slug && updates.slug !== existing.slug) {
      const collision = await this.prisma.category.findUnique({ where: { slug: updates.slug } });
      if (collision) {
        throw new Error(`Category slug '${updates.slug}' already in use.`);
      }
    }

    const updated = await this.prisma.category.update({
      where: { id },
      data: {
        ...(updates.name !== undefined ? { name: updates.name } : {}),
        ...(updates.slug !== undefined ? { slug: updates.slug } : {}),
        ...(updates.description !== undefined ? { description: updates.description } : {}),
        ...(updates.displayOrder !== undefined ? { displayOrder: updates.displayOrder } : {}),
        ...(updates.image !== undefined ? { image: updates.image } : {}),
        ...(updates.subtitle !== undefined ? { subtitle: updates.subtitle } : {}),
        ...(updates.merchandisingTag !== undefined ? { merchandisingTag: updates.merchandisingTag } : {}),
        ...(updates.isActive !== undefined ? { isActive: updates.isActive } : {}),
        ...(updates.showOnHomepage !== undefined ? { showOnHomepage: updates.showOnHomepage } : {}),
        updatedAt: new Date(),
      },
      include: { subcategories: true },
    });
    return this.mapCategory(updated);
  }

  public async toggleCategoryActive(id: string, isActive: boolean): Promise<CategoryRecord> {
    return this.updateCategory(id, { isActive });
  }

  // ------------------- PRODUCTS & VARIANTS -------------------
  public async createProduct(
    product: ProductRecord,
    variants: Omit<ProductVariantRecord, "id" | "productId">[]
  ): Promise<{ product: ProductRecord; variants: ProductVariantRecord[] }> {
    for (const v of variants) {
      validateVariantFinancialInputs(v);
    }
    resolveVariantEditTargets(variants.map(v => ({ sku: v.sku })), []);
    validateHsnAndGst(product.proposedHsn, product.proposedGstRate);

    const shippingMethod = product.shippingMethod || ShippingMethod.PLATFORM_STANDARD;
    const sellerDeliveryCharge = product.sellerDeliveryCharge ?? 0;
    const dispatchLeadDays = product.dispatchLeadDays || 3;
    const serviceableRegions =
      product.serviceableRegions && product.serviceableRegions.length > 0
        ? product.serviceableRegions
        : ["ALL_INDIA"];
    const taxVerificationStatus = product.taxVerificationStatus || TaxVerificationStatus.PENDING_REVIEW;

    const result = await this.runSerializableTransaction(async (tx: any) => {
      if (variants.length > 0) {
        const dupSku = await tx.productVariant.findFirst({
          where: { OR: variants.map((v) => ({ sku: { equals: v.sku, mode: "insensitive" } })) },
        });
        if (dupSku) {
          throw new Error(`SKU constraint violation: SKU '${dupSku.sku}' is already in use.`);
        }
      }

      const createdProduct = await tx.product.create({
        data: {
          id: product.id,
          sellerId: product.sellerId,
          categoryId: product.categoryId,
          subcategoryId: product.subcategoryId ?? null,
          audience: product.audience ?? null,
          title: product.title,
          slug: product.slug,
          description: product.description,
          fabricMaterial: product.fabricMaterial,
          occasion: product.occasion,
          fit: product.fit,
          careInstructions: product.careInstructions,
          moderationStatus: product.moderationStatus,
          rejectionReason: product.rejectionReason ?? null,
          brandClaim: product.brandClaim ?? null,
          brandAuthorizationDocKey: product.brandAuthorizationDocKey ?? null,
          images: product.images ?? [],
          styleTags: product.styleTags ?? [],
          isActive: product.isActive,
          marketplaceListed: product.marketplaceListed !== false,
          storeListed: product.storeListed !== false,
          costPrice: product.costPrice ?? null,
          proposedHsn: product.proposedHsn ?? null,
          proposedGstRate: product.proposedGstRate ?? null,
          taxCategory: product.taxCategory ?? null,
          taxClassificationNotes: product.taxClassificationNotes ?? null,
          taxSupportingDocKey: product.taxSupportingDocKey ?? null,
          taxVerificationStatus,
          taxRejectionReason: product.taxRejectionReason ?? null,
          taxRequestedChanges: product.taxRequestedChanges ?? null,
          shippingMethod,
          sellerDeliveryCharge,
          dispatchLeadDays,
          serviceableRegions,
          discountConfigJson: product.discountConfig ? (product.discountConfig as Prisma.InputJsonValue) : undefined,
          createdAt: product.createdAt ?? new Date(),
          updatedAt: product.updatedAt ?? new Date(),
        },
        include: { taxConfigs: true },
      });

      const createdVariants: any[] = [];
      for (const v of variants) {
        const variantId = crypto.randomUUID();
        const invId = crypto.randomUUID();
        const createdVar = await tx.productVariant.create({
          data: {
            id: variantId,
            productId: createdProduct.id,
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
          include: { inventory: true },
        });

        await tx.inventoryMovement.create({
          data: {
            id: crypto.randomUUID(),
            variantId,
            inventoryId: invId,
            movementType: "INITIAL_STOCK",
            quantityDelta: v.availableStock,
            availableAfter: v.availableStock,
            reservedAfter: v.reservedStock ?? 0,
            referenceType: "Product",
            referenceId: createdProduct.id,
          },
        });

        createdVariants.push(createdVar);
      }

      return { createdProduct, createdVariants };
    });

    return {
      product: this.mapProduct(result.createdProduct),
      variants: result.createdVariants.map((v: any) => this.mapVariant(v)),
    };
  }

  public async updateProductChannels(
    productId: string, sellerId: string, marketplaceListed: boolean, requestedStore?: boolean
  ): Promise<{ marketplaceListed: boolean; storeListed: boolean } | null> {
    if (!marketplaceListed && requestedStore === false) return null;
    try {
      // A marketplace-only legacy edit must not remove the final channel after a
      // concurrent change. Put the precondition and seller scope in the UPDATE.
      return await this.prisma.product.update({
        where: {
          id: productId, sellerId,
          ...(!marketplaceListed && requestedStore === undefined ? { storeListed: true } : {}),
        },
        data: {
          marketplaceListed,
          ...(requestedStore === undefined ? {} : { storeListed: requestedStore }),
          updatedAt: new Date(),
        },
        select: { marketplaceListed: true, storeListed: true },
      });
    } catch (error) {
      if ((error as { code?: string })?.code === "P2025") return null;
      throw error;
    }
  }

  public async updateProduct(
    productId: string,
    updates: Partial<ProductRecord>,
    variantsUpdates?: {
      id?: string;
      sku: string;
      price: number;
      mrp?: number;
      costPrice?: number | null;
      availableStock: number;
      expectedAvailableStock?: number;
      colorName?: string;
      colorHex?: string;
      sizeName?: string;
    }[]
  ): Promise<{ product: ProductRecord; variants: ProductVariantRecord[] }> {
    const result = await this.runSerializableTransaction(async (tx: any) => {
    const existing = await tx.product.findUnique({
      where: { id: productId },
      include: { taxConfigs: true, variants: { include: { inventory: true } } },
    });
    if (!existing) throw new Error("Product not found.");

    validateHsnAndGst(updates.proposedHsn ?? undefined, updates.proposedGstRate ?? undefined);
    if (
      updates.sellerDeliveryCharge !== undefined &&
      (typeof updates.sellerDeliveryCharge !== "number" || updates.sellerDeliveryCharge < 0)
    ) {
      throw new Error("Invalid seller delivery charge: Must be a non-negative number.");
    }
    if (
      updates.dispatchLeadDays !== undefined &&
      (typeof updates.dispatchLeadDays !== "number" || updates.dispatchLeadDays < 1 || updates.dispatchLeadDays > 30)
    ) {
      throw new Error("Invalid dispatch lead days: Must be between 1 and 30 days.");
    }

    let materialTaxAttributesChanged = false;
    if (updates.proposedHsn !== undefined && updates.proposedHsn !== existing.proposedHsn) {
      materialTaxAttributesChanged = true;
    }
    if (
      updates.proposedGstRate !== undefined &&
      updates.proposedGstRate !== toOptNum(existing.proposedGstRate)
    ) {
      materialTaxAttributesChanged = true;
    }
    if (updates.taxCategory !== undefined && updates.taxCategory !== existing.taxCategory) {
      materialTaxAttributesChanged = true;
    }
    if (updates.fabricMaterial !== undefined && updates.fabricMaterial !== existing.fabricMaterial) {
      materialTaxAttributesChanged = true;
    }
    if (updates.title !== undefined && updates.title !== existing.title) {
      materialTaxAttributesChanged = true;
    }
    if (updates.categoryId !== undefined && updates.categoryId !== existing.categoryId) {
      materialTaxAttributesChanged = true;
    }
    if (updates.subcategoryId !== undefined && updates.subcategoryId !== existing.subcategoryId) {
      materialTaxAttributesChanged = true;
    }

    if (Array.isArray(variantsUpdates)) {
      for (const vUp of variantsUpdates) {
        validateVariantFinancialInputs(vUp);
      }
    }

      if (Array.isArray(variantsUpdates)) {
        const targets = resolveVariantEditTargets(variantsUpdates, (existing.variants || []) as {id:string;sku:string;mrp:any;price:any;inventory:any}[]);
        for (const [index, vUp] of variantsUpdates.entries()) {
          const existingVar = targets[index];
          if (existingVar) {
            if (vUp.expectedAvailableStock !== undefined && existingVar.inventory?.availableStock !== vUp.expectedAvailableStock) {
              throw new OrderStateError("Stock changed since this listing was loaded. Refresh and retry.");
            }
            validateVariantFinancialInputs({ ...vUp, mrp: vUp.mrp ?? toNum(existingVar.mrp) });
          }

          if (!existingVar) {
            materialTaxAttributesChanged = true;
            const dupSku = await tx.productVariant.findFirst({
              where: { sku: { equals: vUp.sku, mode: "insensitive" } },
            });
            if (dupSku) {
              throw new Error(`SKU constraint violation: SKU '${vUp.sku}' is already in use.`);
            }
            const newVariantId = crypto.randomUUID();
            const newInvId = crypto.randomUUID();
            await tx.productVariant.create({
              data: {
                id: newVariantId,
                productId,
                sku: vUp.sku,
                colorName: vUp.colorName || "Classic",
                colorHex: vUp.colorHex || "#000000",
                sizeName: vUp.sizeName || "Free Size",
                mrp: vUp.mrp ?? vUp.price,
                price: vUp.price,
                costPrice: vUp.costPrice ?? null,
                inventory: {
                  create: {
                    id: newInvId,
                    availableStock: vUp.availableStock,
                    reservedStock: 0,
                  },
                },
              },
            });
            await tx.inventoryMovement.create({
              data: {
                id: crypto.randomUUID(),
                variantId: newVariantId,
                inventoryId: newInvId,
                movementType: "INITIAL_STOCK",
                quantityDelta: vUp.availableStock,
                availableAfter: vUp.availableStock,
                reservedAfter: 0,
                referenceType: "ProductVariantAdded",
                referenceId: productId,
              },
            });
          } else {
            if (typeof vUp.price === "number" && vUp.price !== toNum(existingVar.price)) {
              materialTaxAttributesChanged = true;
            }
            await tx.productVariant.update({
              where: { id: existingVar.id },
              data: {
                price: vUp.price,
                ...(vUp.mrp !== undefined ? { mrp: vUp.mrp } : {}),
                ...(vUp.costPrice !== undefined ? { costPrice: vUp.costPrice } : {}),
                ...(vUp.colorName ? { colorName: vUp.colorName } : {}),
                ...(vUp.colorHex ? { colorHex: vUp.colorHex } : {}),
                ...(vUp.sizeName ? { sizeName: vUp.sizeName } : {}),
                updatedAt: new Date(),
              },
            });

            if (vUp.availableStock !== undefined && existingVar.inventory) {
              const delta = vUp.availableStock - existingVar.inventory.availableStock;
              if (delta !== 0) {
                await tx.inventory.update({
                  where: { id: existingVar.inventory.id },
                  data: {
                    availableStock: vUp.availableStock,
                    version: { increment: 1 },
                    updatedAt: new Date(),
                  },
                });
                await tx.inventoryMovement.create({
                  data: {
                    id: crypto.randomUUID(),
                    variantId: existingVar.id,
                    inventoryId: existingVar.inventory.id,
                    movementType: "ADJUSTMENT",
                    quantityDelta: delta,
                    availableAfter: vUp.availableStock,
                    reservedAfter: existingVar.inventory.reservedStock,
                    referenceType: "ProductUpdate",
                    referenceId: productId,
                  },
                });
              }
            }
          }
        }
      }

      let newTaxStatus = updates.taxVerificationStatus ?? (existing.taxVerificationStatus as TaxVerificationStatus);
      if (
        materialTaxAttributesChanged &&
        existing.taxVerificationStatus === TaxVerificationStatus.APPROVED
      ) {
        newTaxStatus = TaxVerificationStatus.PENDING_REVIEW;
        await tx.productTaxConfig.updateMany({
          where: { productId, isCurrent: true },
          data: { isCurrent: false },
        });
      }

      const updatedProd = await tx.product.update({
        where: { id: productId },
        data: {
          ...(updates.categoryId !== undefined ? { categoryId: updates.categoryId } : {}),
          ...(updates.subcategoryId !== undefined ? { subcategoryId: updates.subcategoryId } : {}),
          ...(updates.audience !== undefined ? { audience: updates.audience } : {}),
          ...(updates.title !== undefined ? { title: updates.title } : {}),
          ...(updates.slug !== undefined ? { slug: updates.slug } : {}),
          ...(updates.description !== undefined ? { description: updates.description } : {}),
          ...(updates.fabricMaterial !== undefined ? { fabricMaterial: updates.fabricMaterial } : {}),
          ...(updates.occasion !== undefined ? { occasion: updates.occasion } : {}),
          ...(updates.fit !== undefined ? { fit: updates.fit } : {}),
          ...(updates.careInstructions !== undefined ? { careInstructions: updates.careInstructions } : {}),
          ...(updates.moderationStatus !== undefined ? { moderationStatus: updates.moderationStatus } : {}),
          ...(updates.rejectionReason !== undefined ? { rejectionReason: updates.rejectionReason } : {}),
          ...(updates.brandClaim !== undefined ? { brandClaim: updates.brandClaim } : {}),
          ...(updates.brandAuthorizationDocKey !== undefined
            ? { brandAuthorizationDocKey: updates.brandAuthorizationDocKey }
            : {}),
          ...(updates.images !== undefined ? { images: updates.images } : {}),
          ...(updates.styleTags !== undefined ? { styleTags: updates.styleTags } : {}),
          ...(updates.isActive !== undefined ? { isActive: updates.isActive } : {}),
          ...(updates.marketplaceListed !== undefined ? { marketplaceListed: updates.marketplaceListed } : {}),
          ...(updates.storeListed !== undefined ? { storeListed: updates.storeListed } : {}),
          ...(updates.costPrice !== undefined ? { costPrice: updates.costPrice } : {}),
          ...(updates.proposedHsn !== undefined ? { proposedHsn: updates.proposedHsn } : {}),
          ...(updates.proposedGstRate !== undefined ? { proposedGstRate: updates.proposedGstRate } : {}),
          ...(updates.taxCategory !== undefined ? { taxCategory: updates.taxCategory } : {}),
          ...(updates.taxClassificationNotes !== undefined
            ? { taxClassificationNotes: updates.taxClassificationNotes }
            : {}),
          ...(updates.taxSupportingDocKey !== undefined
            ? { taxSupportingDocKey: updates.taxSupportingDocKey }
            : {}),
          taxVerificationStatus: newTaxStatus,
          ...(updates.shippingMethod !== undefined ? { shippingMethod: updates.shippingMethod } : {}),
          ...(updates.sellerDeliveryCharge !== undefined
            ? { sellerDeliveryCharge: updates.sellerDeliveryCharge }
            : {}),
          ...(updates.dispatchLeadDays !== undefined ? { dispatchLeadDays: updates.dispatchLeadDays } : {}),
          ...(updates.serviceableRegions !== undefined
            ? { serviceableRegions: updates.serviceableRegions }
            : {}),
          ...(updates.discountConfig !== undefined
            ? {
                discountConfigJson: updates.discountConfig
                  ? (updates.discountConfig as Prisma.InputJsonValue)
                  : Prisma.JsonNull,
              }
            : {}),
          updatedAt: new Date(),
        },
        include: {
          taxConfigs: { where: { isCurrent: true } },
          variants: { include: { inventory: true } },
        },
      });

      return updatedProd;
    });

    return {
      product: this.mapProduct(result),
      variants: (result.variants || []).map((v: any) => this.mapVariant(v)),
    };
  }

  public async recordTaxDecision(
    productId: string,
    decision: {
      status: TaxVerificationStatus;
      approvedGstRate?: number;
      reason?: string;
      effectiveFrom?: Date;
      effectiveTo?: Date | null;
      adminUserId: string;
      reviewNotes?: string;
    }
  ): Promise<ProductRecord> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { taxConfigs: true },
    });
    if (!product) throw new Error(`Product '${productId}' not found.`);

    const updated = await this.runTransaction(async (tx: any) => {
      if (decision.status === TaxVerificationStatus.APPROVED) {
        const rate = decision.approvedGstRate ?? toOptNum(product.proposedGstRate);
        validateHsnAndGst(undefined, rate ?? -1);

        const maxVersion = (product.taxConfigs || []).reduce(
          (max: number, tc: any) => (tc.version > max ? tc.version : max),
          0
        );
        const nextVersion = maxVersion + 1;

        await tx.productTaxConfig.updateMany({
          where: { productId, isCurrent: true },
          data: { isCurrent: false },
        });

        await tx.productTaxConfig.create({
          data: {
            id: crypto.randomUUID(),
            productId: product.id,
            hsnCode: product.proposedHsn || "5007",
            approvedGstRate: rate!,
            taxCategory: product.taxCategory || "Handloom Apparel",
            effectiveFrom: decision.effectiveFrom || new Date(),
            effectiveTo: decision.effectiveTo || null,
            approvedByUserId: decision.adminUserId,
            approvedAt: new Date(),
            decisionReason: decision.reason || "Approved by Super Admin",
            reviewNotes: decision.reviewNotes ?? null,
            version: nextVersion,
            isCurrent: true,
          },
        });

        return tx.product.update({
          where: { id: productId },
          data: {
            taxVerificationStatus: TaxVerificationStatus.APPROVED,
            taxRejectionReason: null,
            taxRequestedChanges: null,
            updatedAt: new Date(),
          },
          include: { taxConfigs: { where: { isCurrent: true } } },
        });
      }

      const dataPatch: Record<string, any> = {
        taxVerificationStatus: decision.status,
        updatedAt: new Date(),
      };
      if (decision.status === TaxVerificationStatus.REJECTED) {
        dataPatch.taxRejectionReason = decision.reason || "Tax configuration rejected.";
      } else if (decision.status === TaxVerificationStatus.CHANGES_REQUESTED) {
        dataPatch.taxRequestedChanges = decision.reason || "Additional tax details requested.";
      }

      return tx.product.update({
        where: { id: productId },
        data: dataPatch,
        include: { taxConfigs: { where: { isCurrent: true } } },
      });
    });

    return this.mapProduct(updated);
  }

  public async listTaxProposals(filter?: {
    status?: TaxVerificationStatus;
  }): Promise<{ product: ProductRecord; seller: SellerProfileRecord }[]> {
    const rows = await this.prisma.product.findMany({
      where: {
        isDeleted: false,
        ...(filter?.status ? { taxVerificationStatus: filter.status } : {}),
      },
      include: {
        seller: true,
        taxConfigs: { where: { isCurrent: true } },
      },
      orderBy: { updatedAt: "desc" },
    });

    return rows
      .filter((r: any) => Boolean(r.seller))
      .map((r: any) => ({
        product: this.mapProduct(r),
        seller: this.mapSellerProfile(r.seller),
      }));
  }

  public updatePolicyConfig(newConfig: Partial<MarketplacePolicyConfig>): MarketplacePolicyConfig {
    const validated = validatePolicyConfigPatch(this.policyConfig, newConfig);
    Object.assign(this.policyConfig, validated);

    this.pendingPolicySync = this.prisma.systemConfiguration
      .upsert({
        where: { key: POLICY_CONFIG_DB_KEY },
        update: {
          valueJson: validated as unknown as Prisma.InputJsonValue,
          updatedAt: new Date(),
        },
        create: {
          key: POLICY_CONFIG_DB_KEY,
          valueJson: validated as unknown as Prisma.InputJsonValue,
        },
      })
      .then(() => undefined)
      .catch(() => undefined);

    return { ...this.policyConfig };
  }

  public async findProductById(id: string): Promise<ProductRecord | null> {
    const row = await this.prisma.product.findUnique({
      where: { id },
      include: { taxConfigs: { where: { isCurrent: true } } },
    });
    return row ? this.mapProduct(row) : null;
  }

  public async findProductBySlug(
    slug: string
  ): Promise<{ product: ProductRecord; variants: ProductVariantRecord[] } | null> {
    const row = await this.prisma.product.findFirst({
      where: { slug, ...this.publishedProductFilter() },
      include: {
        taxConfigs: { where: { isCurrent: true } },
        variants: { where: { isActive: true }, include: { inventory: true } },
      },
    });
    if (!row) return null;
    return {
      product: this.mapProduct(row),
      variants: (row.variants || []).map((v: any) => this.mapVariant(v)),
    };
  }

  public async findVariantsByProductId(productId: string): Promise<ProductVariantRecord[]> {
    const rows = await this.prisma.productVariant.findMany({
      where: { productId },
      include: { inventory: true },
    });
    return rows.map((r: any) => this.mapVariant(r));
  }

  public async findVariantById(variantId: string): Promise<ProductVariantRecord | null> {
    const row = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      include: { inventory: true },
    });
    return row ? this.mapVariant(row) : null;
  }

  private publishedProductFilter() {
    return {
      moderationStatus: ProductModerationStatus.APPROVED,
      isActive: true,
      isDeleted: false,
      category: { isActive: true },
      seller: { verificationStatus: VerificationStatus.APPROVED },
    };
  }

  public async listApprovedProducts(filter?: {
    storefrontSellerId?: string;
    categoryId?: string;
    subcategoryId?: string;
    audience?: string;
    occasion?: string;
    fabric?: string;
    searchQuery?: string;
    minPrice?: number;
    maxPrice?: number;
    sortBy?: "price_asc" | "price_desc" | "newest";
    sellerId?: string;
  }): Promise<{ product: ProductRecord; variants: ProductVariantRecord[]; sellerStoreName: string }[]> {
    if (filter?.storefrontSellerId && filter.sellerId && filter.storefrontSellerId !== filter.sellerId) return [];
    const rows = await this.prisma.product.findMany({
      where: {
        ...this.publishedProductFilter(),
        ...(filter?.storefrontSellerId ? { sellerId: filter.storefrontSellerId, storeListed: true } : { marketplaceListed: true }),
        ...(filter?.sellerId ? { sellerId: filter.sellerId } : {}),
        variants: { some: { isActive: true, inventory: { availableStock: { gt: 0 } }, ...(filter?.minPrice !== undefined || filter?.maxPrice !== undefined ? {price:{gte:filter?.minPrice,lte:filter?.maxPrice}} : {}) } },
      },
      include: {
        category: { include: { subcategories: true } },
        seller: true,
        taxConfigs: { where: { isCurrent: true } },
        variants: { where: { isActive: true }, include: { inventory: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const list: { product: ProductRecord; variants: ProductVariantRecord[]; sellerStoreName: string }[] = [];

    const terms = filter?.searchQuery ? queryWords(filter.searchQuery) : undefined;
    for (const row of rows) {
      const prod = this.mapProduct(row);
      const variants = (row.variants || []).map((v: any) => this.mapVariant(v));
      if (variants.length === 0) continue;

      const totalStock = variants.reduce((sum: number, v: ProductVariantRecord) => sum + v.availableStock, 0);
      if (totalStock <= 0) continue;

      if (filter?.categoryId) {
        const catMatches =
          prod.categoryId === filter.categoryId ||
          row.category?.slug === filter.categoryId ||
          row.category?.id === filter.categoryId;
        if (!catMatches) continue;
      }

      if (filter?.subcategoryId) {
        let subMatches = prod.subcategoryId === filter.subcategoryId;
        if (!subMatches && prod.subcategoryId && row.category?.subcategories) {
          subMatches = row.category.subcategories.some(
            (s: any) => s.id === prod.subcategoryId && (s.slug === filter.subcategoryId || s.id === filter.subcategoryId)
          );
        }
        if (!subMatches) continue;
      }

      if (filter?.audience && prod.audience && prod.audience.toLowerCase() !== filter.audience.toLowerCase()) continue;
      if (filter?.occasion && prod.occasion.toLowerCase() !== filter.occasion.toLowerCase()) continue;
      if (filter?.fabric && prod.fabricMaterial.toLowerCase() !== filter.fabric.toLowerCase()) continue;

      if (!availableVariants(variants,filter).length) continue;
      const sellerStoreName = row.seller?.storeName || "Unknown seller";
      if (terms && !matchesCatalogue(terms,candidateFor(prod,sellerStoreName))) continue;

      list.push({
        product: prod,
        variants,
        sellerStoreName,
      });
    }

    return sortCatalogue(list,filter);
  }

  public async listSellerProducts(
    sellerId: string
  ): Promise<{ product: ProductRecord; variants: ProductVariantRecord[] }[]> {
    const rows = await this.prisma.product.findMany({
      where: { sellerId, isDeleted: false },
      include: {
        taxConfigs: { where: { isCurrent: true } },
        variants: { include: { inventory: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r: any) => ({
      product: this.mapProduct(r),
      variants: (r.variants || []).map((v: any) => this.mapVariant(v)),
    }));
  }

  public async listModerationQueue(): Promise<
    { product: ProductRecord; variants: ProductVariantRecord[]; sellerStoreName: string }[]
  > {
    const rows = await this.prisma.product.findMany({
      where: {
        isDeleted: false,
        moderationStatus: { in: [ProductModerationStatus.SUBMITTED, ProductModerationStatus.UNDER_REVIEW] },
      },
      include: {
        seller: true,
        taxConfigs: { where: { isCurrent: true } },
        variants: { include: { inventory: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r: any) => ({
      product: this.mapProduct(r),
      variants: (r.variants || []).map((v: any) => this.mapVariant(v)),
      sellerStoreName: r.seller?.storeName || "Unknown Seller",
    }));
  }

  public async updateProductModerationStatus(
    productId: string,
    status: ProductModerationStatus,
    reason?: string,
    reviewerUserId = "moderation_reviewer"
  ): Promise<void> {
    const prod = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!prod) throw new Error("Product not found.");

    await this.runTransaction(async (tx: any) => {
      await tx.product.update({
        where: { id: productId },
        data: {
          moderationStatus: status,
          rejectionReason: reason || null,
          updatedAt: new Date(),
        },
      });
      await tx.productModerationRecord.create({
        data: {
          id: crypto.randomUUID(),
          productId,
          reviewerUserId,
          status,
          reason: reason || null,
        },
      });
    });
  }

  public async updateVariantStock(variantId: string, availableStock: number, expectedAvailableStock?: number): Promise<void> {
    validateAvailableStock(availableStock);
    await this.runSerializableTransaction(async (tx: any) => {
      const existingInv = await tx.inventory.findUnique({ where: { variantId } });
      if (!existingInv) throw new Error("Variant not found.");
      if (expectedAvailableStock !== undefined && existingInv.availableStock !== expectedAvailableStock) {
        throw new OrderStateError("Stock changed since this listing was loaded. Refresh and retry.");
      }
      const delta = availableStock - existingInv.availableStock;
      if (delta === 0) return;
      await tx.inventory.update({
        where: { variantId },
        data: { availableStock, version: { increment: 1 }, updatedAt: new Date() },
      });
      await tx.inventoryMovement.create({
        data: {
          id: crypto.randomUUID(), variantId, inventoryId: existingInv.id,
          movementType: "ADJUSTMENT", quantityDelta: delta, availableAfter: availableStock,
          reservedAfter: existingInv.reservedStock, referenceType: "ManualStockUpdate", referenceId: variantId,
        },
      });
    });
  }

  public async updateProductActiveStatus(productId: string, isActive: boolean): Promise<void> {
    const prod = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!prod) throw new Error("Product not found.");
    await this.prisma.product.update({
      where: { id: productId },
      data: { isActive, updatedAt: new Date() },
    });
  }

  // ------------------- CART REPRICING -------------------
  private async buildVariantLookupMap(
    db: any,
    rawItems: { variantId: string; quantity: number }[],
    storefrontSellerId?: string
  ): Promise<{ lookup: Map<string, VariantResolutionLookup>; invIdByVariant: Map<string, string> }> {
    const lookup = new Map<string, VariantResolutionLookup>();
    const invIdByVariant = new Map<string, string>();
    const variantIds = Array.from(
      new Set(
        rawItems
          .map((i) => (i && typeof i.variantId === "string" ? i.variantId : ""))
          .filter(Boolean)
      )
    );
    if (variantIds.length === 0) return { lookup, invIdByVariant };

    const variantRows = await db.productVariant.findMany({
      where: { id: { in: variantIds }, product: { ...this.publishedProductFilter(), ...(storefrontSellerId ? { sellerId: storefrontSellerId, storeListed: true } : { marketplaceListed: true }) } },
      include: {
        inventory: true,
        product: {
          include: {
            seller: true,
            taxConfigs: { where: { isCurrent: true } },
          },
        },
      },
    });

    for (const row of variantRows) {
      const variant = this.mapVariant(row);
      const product = this.mapProduct(row.product);
      lookup.set(variant.id, {
        variant,
        product,
        sellerStoreName: row.product?.seller?.storeName || "Boutique Atelier",
      });
      if (row.inventory?.id) {
        invIdByVariant.set(variant.id, row.inventory.id);
      }
    }

    return { lookup, invIdByVariant };
  }

  public async repriceCart(rawItems: { variantId: string; quantity: number }[], storefrontSellerId?: string, waiveDelivery=false): Promise<RepricedCart> {
    const { lookup } = await this.buildVariantLookupMap(this.prisma, rawItems, storefrontSellerId);
    const normal=computeRepricedCartFromLookup(rawItems,lookup,this.policyConfig);
    if(!waiveDelivery)return normal;
    const discounted=computeRepricedCartFromLookup(rawItems,lookup,{...this.policyConfig,freeShippingThreshold:0});
    return Object.assign(discounted,{shippingSaved:Math.round((normal.shippingFee-discounted.shippingFee)*100)/100});
  }

  // ------------------- CHECKOUT & MULTI-VENDOR ORDERS -------------------
  public async findOrderByIdempotencyKey(
    idempotencyKey: string,
    customerId?: string
  ): Promise<CustomerOrderRecord | null> {
    if (!idempotencyKey) return null;
    const row = customerId
      ? await this.prisma.customerOrder.findUnique({
          where: { customerId_idempotencyKey: { customerId, idempotencyKey } },
          include: { subOrders: { include: { items: true } } },
        })
      : await this.prisma.customerOrder.findFirst({
          where: { idempotencyKey },
          include: { subOrders: { include: { items: true } } },
        });
    return row ? this.mapOrder(row) : null;
  }

  public async createCustomerOrder(
    customerId: string,
    customerEmail: string,
    rawItems: { variantId: string; quantity: number }[],
    shippingAddress: OrderAddress,
    initialPaymentStatus: OrderPaymentStatus = OrderPaymentStatus.PAID,
    options?: OrderCreationOptions
  ): Promise<CustomerOrderRecord> {
    validateOrderAddress(shippingAddress);

    if (options?.idempotencyKey) {
      const existing = await this.findOrderByIdempotencyKey(options.idempotencyKey, customerId);
      if (existing) {
        return existing;
      }
    }

    const paymentMethod = options?.paymentMethod || (initialPaymentStatus === OrderPaymentStatus.PENDING ? "PAYTM" : "DIRECT");
    const isPendingReserve = initialPaymentStatus === OrderPaymentStatus.PENDING;

    const createdOrder = await this.runSerializableTransaction(async (tx: any) => {
        if (options?.idempotencyKey) {
          const replayInTx = await tx.customerOrder.findUnique({
            where: { customerId_idempotencyKey: { customerId, idempotencyKey: options.idempotencyKey } },
            include: { subOrders: { include: { items: true } } },
          });
          if (replayInTx) return replayInTx;
        }

        const { lookup, invIdByVariant } = await this.buildVariantLookupMap(tx, rawItems, options?.storefrontSellerId);
        const shippingPolicy=options?.shippingOffer?{...this.policyConfig,freeShippingThreshold:0}:this.policyConfig;
        const repriced = computeRepricedCartFromLookup(rawItems, lookup, shippingPolicy);
        if (!repriced.isValidForCheckout) {
          throw new Error(`Checkout failed: ${repriced.validationErrors.join(" ")}`);
        }

        const parentOrderId = crypto.randomUUID();
        const orderNumber = `VA-${parentOrderId.replaceAll("-", "").slice(0, 16).toUpperCase()}`;

        // 1. Atomic conditional inventory reservation/decrement (prevents oversell)
        const reservationsToCreate: any[] = [];
        const movementsToCreate: any[] = [];
        const txNow = new Date();
        for (const item of repriced.items) {
          const updatedCount = await tx.inventory.updateMany({
            where: {
              variantId: item.variantId,
              availableStock: { gte: item.quantity },
            },
            data: {
              availableStock: { decrement: item.quantity },
              ...(isPendingReserve ? { reservedStock: { increment: item.quantity } } : {}),
              version: { increment: 1 },
              updatedAt: txNow,
            },
          });

          const countVal = typeof updatedCount === "object" ? updatedCount.count : Number(updatedCount);
          if (countVal === 0) {
            throw new Error(`Inventory race: Variant '${item.sku}' ran out of stock.`);
          }

          const invId = invIdByVariant.get(item.variantId);
          reservationsToCreate.push({
            id: crypto.randomUUID(),
            variantId: item.variantId,
            orderId: parentOrderId,
            quantity: item.quantity,
            status: isPendingReserve ? "ACTIVE" : "COMMITTED",
          });

          if (invId) {
            movementsToCreate.push({
              id: crypto.randomUUID(),
              variantId: item.variantId,
              inventoryId: invId,
              movementType: isPendingReserve ? "RESERVATION" : "COMMIT",
              quantityDelta: -item.quantity,
              availableAfter: Math.max(0, item.availableStock - item.quantity),
              reservedAfter: Number(lookup.get(item.variantId)?.variant?.reservedStock ?? 0) + (isPendingReserve ? item.quantity : 0),
              referenceType: "CustomerOrder",
              referenceId: parentOrderId,
              actorUserId: customerId,
            });
          }
        }

        // 2. Group per seller and compute splits in-memory
        const sellerGroups = new Map<string, typeof repriced.items>();
        for (const item of repriced.items) {
          const list = sellerGroups.get(item.sellerId) || [];
          list.push(item);
          sellerGroups.set(item.sellerId, list);
        }

        const isRealPrismaTx = typeof tx.stockReservation.createMany === "function";

        const resProm =
          reservationsToCreate.length > 0
            ? isRealPrismaTx
              ? tx.stockReservation.createMany({ data: reservationsToCreate })
              : Promise.all(reservationsToCreate.map((row) => tx.stockReservation.create({ data: row })))
            : Promise.resolve();
        const movProm =
          movementsToCreate.length > 0
            ? isRealPrismaTx
              ? tx.inventoryMovement.createMany({ data: movementsToCreate })
              : Promise.all(movementsToCreate.map((row) => tx.inventoryMovement.create({ data: row })))
            : Promise.resolve();
        const ledgerRowsProm =
          initialPaymentStatus === OrderPaymentStatus.PAID
            ? tx.settlementLedger.findMany({ where: { sellerId: { in: Array.from(sellerGroups.keys()) } } })
            : Promise.resolve([]);

        const [, , allSellerLedgerRows] = await Promise.all([resProm, movProm, ledgerRowsProm]);

        const balBeforeBySeller = new Map<string, number>();
        if (initialPaymentStatus === OrderPaymentStatus.PAID) {
          const bySeller = new Map<string, any[]>();
          for (const entry of allSellerLedgerRows || []) {
            const arr = bySeller.get(entry.sellerId) || [];
            arr.push(entry);
            bySeller.set(entry.sellerId, arr);
          }
          for (const sellerId of sellerGroups.keys()) {
            const entries = bySeller.get(sellerId) || [];
            balBeforeBySeller.set(
              sellerId,
              computeLedgerBalance(
                entries.map((e: any) => ({ entryType: e.entryType as LedgerEntryType, amount: toNum(e.amount) }))
              )
            );
          }
        }

        const shippingBySeller = allocateShipping(repriced.items, shippingPolicy);
        const subOrderSpecs: any[] = [];
        let subOrderIndex = 1;
        for (const [sellerId, items] of sellerGroups.entries()) {
          const subOrderId = crypto.randomUUID();
          const subOrderNumber = `${orderNumber}-S${subOrderIndex++}`;
          const subtotal = items.reduce((sum, it) => sum + it.lineTotal, 0);
          const subOrderTax = items.reduce((sum, it) => sum + (it.itemTaxAmount || 0), 0);
          const shipping = shippingBySeller.get(sellerId)!;
          const subOrderShipping = (shipping.managedPaise + shipping.platformPaise) / 100;
          const commissionRate = this.policyConfig.standardCommissionRate;
          const commissionAmount = Math.round(subtotal * commissionRate);
          const shippingReimbursement = shipping.managedPaise / 100;
          const netSellerAmount = subtotal - commissionAmount + shippingReimbursement;
          const sellerStoreName = items[0]?.sellerStoreName || "Atelier Merchant";
          const balBefore = balBeforeBySeller.get(sellerId) ?? 0;

          subOrderSpecs.push({
            subOrderId,
            sellerId,
            sellerStoreName,
            subOrderNumber,
            subtotal,
            subOrderTax,
            subOrderShipping,
            commissionRate,
            commissionAmount,
            netSellerAmount,
            balBefore,
            items,
          });
        }

        if (isRealPrismaTx) {
          // Real PostgreSQL: single nested insert+return eliminates 6+ sequential WAN round-trips
          return await tx.customerOrder.create({
            data: {
              id: parentOrderId,
              customerId,
              customerEmail,
              orderNumber,
              subtotalAmount: repriced.subtotal,
              taxAmount: repriced.taxAmount,
              shippingFee: repriced.shippingFee,
              totalAmount: repriced.totalAmount,
              paymentMethod,
              paymentStatus: initialPaymentStatus,
              shippingAddressJson: shippingAddress as unknown as Prisma.InputJsonValue,
              shippingOffer: options?.shippingOffer ?? null,
              idempotencyKey: options?.idempotencyKey ?? null,
              storeSellerId: options?.storefrontSellerId ?? null,
              subOrders: {
                create: subOrderSpecs.map((s) => ({
                  id: s.subOrderId,
                  sellerId: s.sellerId,
                  sellerStoreName: s.sellerStoreName,
                  subOrderNumber: s.subOrderNumber,
                  subtotal: s.subtotal,
                  taxAmount: s.subOrderTax,
                  shippingFee: s.subOrderShipping,
                  commissionRate: s.commissionRate,
                  commissionAmount: s.commissionAmount,
                  netSellerAmount: s.netSellerAmount,
                  status: FulfilmentStatus.PLACED,
                  items: {
                    create: s.items.map((it: any) => ({
                      id: crypto.randomUUID(),
                      variantId: it.variantId,
                      productName: it.productTitle,
                      color: it.colorName,
                      size: it.sizeName,
                      sku: it.sku,
                      unitPrice: it.unitPrice,
                      quantity: it.quantity,
                      lineTotal: it.lineTotal,
                      hsnCode: it.hsnCode ?? null,
                      gstRate: it.appliedGstRate ?? null,
                      taxAmount: it.itemTaxAmount ?? null,
                      approvedTaxConfigId: lookup.get(it.variantId)?.product.approvedTaxConfig?.id ?? null,
                    })),
                  },
                  statusHistory: {
                    create: {
                      id: crypto.randomUUID(),
                      fromStatus: null,
                      toStatus: FulfilmentStatus.PLACED,
                      actorUserId: customerId,
                      reason: "Order placed",
                    },
                  },
                  commissionRecord: {
                    create: {
                      id: crypto.randomUUID(),
                      sellerId: s.sellerId,
                      grossSubtotal: s.subtotal,
                      commissionRate: s.commissionRate,
                      commissionAmount: s.commissionAmount,
                      netSellerAmount: s.netSellerAmount,
                    },
                  },
                  ...(initialPaymentStatus === OrderPaymentStatus.PAID
                    ? {
                        ledgerEntries: {
                          create: {
                            id: crypto.randomUUID(),
                            sellerId: s.sellerId,
                            entryType: LedgerEntryType.SALE_CREDIT,
                            amount: s.netSellerAmount,
                            balanceAfter: s.balBefore + s.netSellerAmount,
                            referenceNote: `Net settlement for order ${s.subOrderNumber} (Subtotal ₹${s.subtotal} - ${s.commissionRate * 100}% commission ₹${s.commissionAmount})`,
                            status: LedgerStatus.ACCRUED,
                          },
                        },
                      }
                    : {}),
                })),
              },
              ...(paymentMethod.toUpperCase() === "COD"
                ? {
                    codCollection: {
                      create: {
                        id: crypto.randomUUID(),
                        expectedAmount: repriced.totalAmount,
                        collectedAmount: 0,
                        status: CodCollectionStatus.PENDING_COLLECTION,
                      },
                    },
                  }
                : {}),
            },
            include: { subOrders: { include: { items: true } } },
          });
        }

        // Mock-delegate compatible fallback path
        await tx.customerOrder.create({
          data: {
            id: parentOrderId,
            customerId,
            customerEmail,
            orderNumber,
            subtotalAmount: repriced.subtotal,
            taxAmount: repriced.taxAmount,
            shippingFee: repriced.shippingFee,
            totalAmount: repriced.totalAmount,
            paymentMethod,
            paymentStatus: initialPaymentStatus,
            shippingAddressJson: shippingAddress as unknown as Prisma.InputJsonValue,
            shippingOffer: options?.shippingOffer ?? null,
              idempotencyKey: options?.idempotencyKey ?? null,
              storeSellerId: options?.storefrontSellerId ?? null,
          },
        });

        for (const s of subOrderSpecs) {
          await tx.fulfilmentSubOrder.create({
            data: {
              id: s.subOrderId,
              parentOrderId,
              sellerId: s.sellerId,
              sellerStoreName: s.sellerStoreName,
              subOrderNumber: s.subOrderNumber,
              subtotal: s.subtotal,
              taxAmount: s.subOrderTax,
              shippingFee: s.subOrderShipping,
              commissionRate: s.commissionRate,
              commissionAmount: s.commissionAmount,
              netSellerAmount: s.netSellerAmount,
              status: FulfilmentStatus.PLACED,
              items: {
                create: s.items.map((it: any) => ({
                  id: crypto.randomUUID(),
                  variantId: it.variantId,
                  productName: it.productTitle,
                  color: it.colorName,
                  size: it.sizeName,
                  sku: it.sku,
                  unitPrice: it.unitPrice,
                  quantity: it.quantity,
                  lineTotal: it.lineTotal,
                  hsnCode: it.hsnCode ?? null,
                  gstRate: it.appliedGstRate ?? null,
                  taxAmount: it.itemTaxAmount ?? null,
                  approvedTaxConfigId: lookup.get(it.variantId)?.product.approvedTaxConfig?.id ?? null,
                })),
              },
            },
          });

          await tx.orderStatusHistory.create({
            data: {
              id: crypto.randomUUID(),
              subOrderId: s.subOrderId,
              fromStatus: null,
              toStatus: FulfilmentStatus.PLACED,
              actorUserId: customerId,
              reason: "Order placed",
            },
          });

          await tx.commissionRecord.create({
            data: {
              id: crypto.randomUUID(),
              subOrderId: s.subOrderId,
              sellerId: s.sellerId,
              grossSubtotal: s.subtotal,
              commissionRate: s.commissionRate,
              commissionAmount: s.commissionAmount,
              netSellerAmount: s.netSellerAmount,
            },
          });

          if (initialPaymentStatus === OrderPaymentStatus.PAID) {
            await tx.settlementLedger.create({
              data: {
                id: crypto.randomUUID(),
                sellerId: s.sellerId,
                subOrderId: s.subOrderId,
                entryType: LedgerEntryType.SALE_CREDIT,
                amount: s.netSellerAmount,
                balanceAfter: s.balBefore + s.netSellerAmount,
                referenceNote: `Net settlement for order ${s.subOrderNumber} (Subtotal ₹${s.subtotal} - ${s.commissionRate * 100}% commission ₹${s.commissionAmount})`,
                status: LedgerStatus.ACCRUED,
              },
            });
          }
        }

        if (paymentMethod.toUpperCase() === "COD") {
          await tx.codCollection.create({
            data: {
              id: crypto.randomUUID(),
              orderId: parentOrderId,
              expectedAmount: repriced.totalAmount,
              collectedAmount: 0,
              status: CodCollectionStatus.PENDING_COLLECTION,
            },
          });
        }

        return tx.customerOrder.findUnique({
          where: { id: parentOrderId },
          include: { subOrders: { include: { items: true } } },
        });
      });

    return this.mapOrder(createdOrder);
  }

  public async confirmOrderPayment(
    orderIdOrNumber: string,
    transactionRef: string,
    provider = "paytm",
    paymentDetails?: any
  ): Promise<{ order: CustomerOrderRecord; isDuplicate: boolean }> {
    const result = await this.runSerializableTransaction(async (tx: any) => {
      const order =
        (await tx.customerOrder.findUnique({
          where: { id: orderIdOrNumber },
          include: { subOrders: { include: { items: true } } },
        })) ??
        (await tx.customerOrder.findUnique({
          where: { orderNumber: orderIdOrNumber },
          include: { subOrders: { include: { items: true } } },
        }));

      if (!order) {
        throw new Error(`Order not found for reference: ${orderIdOrNumber}`);
      }

      if (order.paymentStatus === OrderPaymentStatus.PAID) {
        return { order, isDuplicate: true };
      }
      if (order.paymentStatus !== OrderPaymentStatus.PENDING) {
        throw new OrderStateError("Only a pending order can be confirmed.");
      }


      await tx.customerOrder.update({
        where: { id: order.id },
        data: { paymentStatus: OrderPaymentStatus.PAID, updatedAt: new Date() },
      });

      // Commit reserved inventory
      for (const sub of order.subOrders || []) {
        for (const item of sub.items || []) {
          await tx.inventory.updateMany({
            where: { variantId: item.variantId, reservedStock: { gte: item.quantity } },
            data: { reservedStock: { decrement: item.quantity }, version: { increment: 1 } },
          });
          const inv = await tx.inventory.findUnique({ where: { variantId: item.variantId } });
          if (inv) {
            await tx.inventoryMovement.create({
              data: {
                id: crypto.randomUUID(),
                variantId: item.variantId,
                inventoryId: inv.id,
                movementType: "COMMIT",
                quantityDelta: 0,
                availableAfter: inv.availableStock,
                reservedAfter: inv.reservedStock,
                referenceType: "PaymentConfirmed",
                referenceId: order.id,
              },
            });
          }
        }
      }

      await tx.stockReservation.updateMany({
        where: { orderId: order.id, status: "ACTIVE" },
        data: { status: "COMMITTED", updatedAt: new Date() },
      });

      // Accrue seller settlement ledger (guarded against double SALE_CREDIT)
      for (const sub of order.subOrders || []) {
        const netAmount = toNum(sub.netSellerAmount);
        const existingCredit = await tx.settlementLedger.findFirst({
          where: { subOrderId: sub.id, entryType: LedgerEntryType.SALE_CREDIT },
        });
        if (!existingCredit) {
          const sellerLedger = await tx.settlementLedger.findMany({ where: { sellerId: sub.sellerId } });
          const balBefore = computeLedgerBalance(
            sellerLedger.map((e: any) => ({ entryType: e.entryType as LedgerEntryType, amount: toNum(e.amount) }))
          );
          await tx.settlementLedger.create({
            data: {
              id: crypto.randomUUID(),
              sellerId: sub.sellerId,
              subOrderId: sub.id,
              entryType: LedgerEntryType.SALE_CREDIT,
              amount: netAmount,
              balanceAfter: balBefore + netAmount,
              referenceNote: `Net settlement for verified order ${sub.subOrderNumber} (Subtotal ₹${toNum(sub.subtotal)} - ${toNum(sub.commissionRate) * 100}% commission ₹${toNum(sub.commissionAmount)})`,
              status: LedgerStatus.ACCRUED,
            },
          });
        }
      }

      const existingTxn = await tx.paymentTransaction.findFirst({
        where: { orderId: order.id, transactionReference: transactionRef, status: OrderPaymentStatus.PAID },
      });
      if (!existingTxn) {
        await tx.paymentTransaction.create({
          data: {
            id: crypto.randomUUID(),
            orderId: order.id,
            paymentProvider: provider,
            transactionReference: transactionRef,
            amount: toNum(order.totalAmount),
            currency: "INR",
            status: OrderPaymentStatus.PAID,
            webhookSignature: paymentDetails?.signature || null,
            isReconciled: true,
          },
        });
      }

      const refreshed = await tx.customerOrder.findUnique({
        where: { id: order.id },
        include: { subOrders: { include: { items: true } } },
      });
      return { order: refreshed, isDuplicate: false };
    });

    return { order: this.mapOrder(result.order), isDuplicate: result.isDuplicate };
  }

  public async failOrderPayment(orderIdOrNumber: string, reason: string): Promise<CustomerOrderRecord> {
    const updated = await this.runSerializableTransaction(async (tx: any) => {
      const order =
        (await tx.customerOrder.findUnique({
          where: { id: orderIdOrNumber },
          include: { subOrders: { include: { items: true } } },
        })) ??
        (await tx.customerOrder.findUnique({
          where: { orderNumber: orderIdOrNumber },
          include: { subOrders: { include: { items: true } } },
        }));

      if (!order) {
        throw new Error(`Order not found for reference: ${orderIdOrNumber}`);
      }
      if (order.paymentStatus !== OrderPaymentStatus.PENDING) {
        return order;
      }

      await tx.customerOrder.update({
        where: { id: order.id },
        data: { paymentStatus: OrderPaymentStatus.FAILED, updatedAt: new Date() },
      });

      for (const sub of order.subOrders || []) {
        await tx.fulfilmentSubOrder.update({
          where: { id: sub.id },
          data: { status: FulfilmentStatus.CANCELLED, updatedAt: new Date() },
        });
        await tx.orderStatusHistory.create({
          data: {
            id: crypto.randomUUID(),
            subOrderId: sub.id,
            fromStatus: sub.status as FulfilmentStatus,
            toStatus: FulfilmentStatus.CANCELLED,
            reason: reason || "Payment failed",
          },
        });

        for (const item of sub.items || []) {
          const inv = await tx.inventory.findUnique({ where: { variantId: item.variantId } });
          if (inv) {
            const decReserved = inv.reservedStock >= item.quantity ? item.quantity : 0;
            const nextInv = await tx.inventory.update({
              where: { id: inv.id },
              data: {
                availableStock: { increment: item.quantity },
                reservedStock: { decrement: decReserved },
                version: { increment: 1 },
              },
            });
            await tx.inventoryMovement.create({
              data: {
                id: crypto.randomUUID(),
                variantId: item.variantId,
                inventoryId: inv.id,
                movementType: "RELEASE",
                quantityDelta: item.quantity,
                availableAfter: nextInv.availableStock,
                reservedAfter: nextInv.reservedStock,
                referenceType: "PaymentFailed",
                referenceId: order.id,
              },
            });
          }
        }
      }

      await tx.stockReservation.updateMany({
        where: { orderId: order.id, status: "ACTIVE" },
        data: { status: "RELEASED", updatedAt: new Date() },
      });

      await tx.paymentTransaction.create({
        data: {
          id: crypto.randomUUID(),
          orderId: order.id,
          paymentProvider: "paytm",
          transactionReference: `FAILED-${Date.now()}`,
          amount: toNum(order.totalAmount),
          currency: "INR",
          status: OrderPaymentStatus.FAILED,
          webhookSignature: reason || null,
          isReconciled: false,
        },
      });

      return tx.customerOrder.findUnique({
        where: { id: order.id },
        include: { subOrders: { include: { items: true } } },
      });
    });

    return this.mapOrder(updated);
  }

  public async updateCodCollectionStatus(
    orderId: string,
    status: CodCollectionStatus,
    details?: { collectedAmount?: number; courierPartner?: string; remittanceRef?: string }
  ): Promise<{ isDuplicate: boolean; status: CodCollectionStatus }> {
    return this.runSerializableTransaction(async (tx: any) => {
      const cod = await tx.codCollection.findUnique({ where: { orderId } });
      if (!cod) throw new Error(`COD collection record not found for order '${orderId}'.`);

      if (cod.status === status && status === CodCollectionStatus.REMITTED_TO_PLATFORM) {
        return { isDuplicate: true, status: cod.status as CodCollectionStatus };
      }
      if (
        cod.status === CodCollectionStatus.FAILED_RTO &&
        (status === CodCollectionStatus.REMITTED_TO_PLATFORM || status === CodCollectionStatus.COLLECTED_BY_COURIER)
      ) {
        throw new Error(`Invalid COD state transition from '${cod.status}' to '${status}'.`);
      }

      const now = new Date();
      await tx.codCollection.update({
        where: { orderId },
        data: {
          status,
          ...(details?.collectedAmount !== undefined ? { collectedAmount: details.collectedAmount } : {}),
          ...(details?.courierPartner !== undefined ? { courierPartner: details.courierPartner } : {}),
          ...(details?.remittanceRef !== undefined ? { remittanceRef: details.remittanceRef } : {}),
          ...(status === CodCollectionStatus.COLLECTED_BY_COURIER ? { collectedAt: now } : {}),
          ...(status === CodCollectionStatus.REMITTED_TO_PLATFORM ? { remittedAt: now } : {}),
          updatedAt: now,
        },
      });

      if (status === CodCollectionStatus.REMITTED_TO_PLATFORM || status === CodCollectionStatus.COLLECTED_BY_COURIER) {
        const order = await tx.customerOrder.findUnique({
          where: { id: orderId },
          include: { subOrders: true },
        });
        if (order && order.paymentStatus !== OrderPaymentStatus.PAID) {
          const subs = order.subOrders || [];
          const sellerIds = Array.from(new Set(subs.map((s: any) => s.sellerId)));
          const [, allSellerLedger] = await Promise.all([
            tx.customerOrder.update({
              where: { id: orderId },
              data: { paymentStatus: OrderPaymentStatus.PAID, updatedAt: now },
            }),
            sellerIds.length > 0
              ? tx.settlementLedger.findMany({ where: { sellerId: { in: sellerIds } } })
              : Promise.resolve([]),
          ]);
          for (const sub of subs) {
            const sellerLedger = (allSellerLedger || []).filter((e: any) => e.sellerId === sub.sellerId);
            const existingCredit = sellerLedger.find(
              (e: any) => e.subOrderId === sub.id && e.entryType === LedgerEntryType.SALE_CREDIT
            );
            if (!existingCredit) {
              const netAmount = toNum(sub.netSellerAmount);
              const balBefore = computeLedgerBalance(
                sellerLedger.map((e: any) => ({ entryType: e.entryType as LedgerEntryType, amount: toNum(e.amount) }))
              );
              await tx.settlementLedger.create({
                data: {
                  id: crypto.randomUUID(),
                  sellerId: sub.sellerId,
                  subOrderId: sub.id,
                  entryType: LedgerEntryType.SALE_CREDIT,
                  amount: netAmount,
                  balanceAfter: balBefore + netAmount,
                  referenceNote: `COD remittance verified for sub-order ${sub.subOrderNumber}`,
                  status: LedgerStatus.ACCRUED,
                },
              });
            }
          }
        }
      }

      return { isDuplicate: false, status };
    });
  }

  public async findOrderByOrderNumber(orderNumber: string): Promise<CustomerOrderRecord | null> {
    const row = await this.prisma.customerOrder.findUnique({
      where: { orderNumber },
      include: { subOrders: { include: { items: true } } },
    });
    return row ? this.mapOrder(row) : null;
  }

  public async listPaymentTransactions(orderId?: string): Promise<PaymentTransactionRecord[]> {
    const rows = await this.prisma.paymentTransaction.findMany({
      where: orderId ? { orderId } : undefined,
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r: any) => ({
      id: r.id,
      orderId: r.orderId,
      paymentProvider: r.paymentProvider,
      transactionReference: r.transactionReference,
      amount: toNum(r.amount),
      currency: r.currency,
      status: r.status as OrderPaymentStatus,
      webhookSignature: r.webhookSignature ?? null,
      isReconciled: Boolean(r.isReconciled),
      createdAt: new Date(r.createdAt),
    }));
  }

  public async findCustomerOrderById(orderId: string): Promise<CustomerOrderRecord | null> {
    const row = await this.prisma.customerOrder.findUnique({
      where: { id: orderId },
      include: { subOrders: { include: { items: true } } },
    });
    return row ? this.mapOrder(row) : null;
  }

  public async listCustomerOrders(customerId:string,paging?:{offset:number;limit:number}): Promise<CustomerOrderRecord[]> {
    const rows = await this.prisma.customerOrder.findMany({
      where: { customerId },
      include: { subOrders: { include: { items: true } } },
      orderBy: [{createdAt:"desc"},{id:"asc"}],
      ...(paging?{skip:paging.offset,take:paging.limit}:{}),
    });
    return rows.map((r: any) => this.mapOrder(r));
  }

  public async findSubOrderById(subOrderId: string): Promise<FulfilmentSubOrderRecord | null> {
    const row = await this.prisma.fulfilmentSubOrder.findUnique({
      where: { id: subOrderId },
      include: { items: true },
    });
    return row ? this.mapSubOrder(row) : null;
  }

  public async getPublishedReviews(productId: string) {
    return (this.prisma as PrismaClient).$transaction(async (tx) => {
      const where = { productId, status: "APPROVED" as const };
      const groups = await tx.productReview.groupBy({ by: ["rating"], where, _count: { _all: true } });
      const counts = [0, 0, 0, 0, 0];
      for (const group of groups) counts[group.rating - 1] = group._count._all;
      const reviews = await tx.productReview.findMany({
        where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: reviewPageSize,
        select: { rating: true, title: true, body: true, createdAt: true, isDemo: true },
      });
      return { counts, reviews };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  public async findCustomerReview(productId: string, customerId: string): Promise<ReviewStatus | null> {
    const record = await this.prisma.productReview.findUnique({
      where: { customerId_productId: { customerId, productId } }, select: { status: true },
    });
    return record?.status ?? null;
  }

  public async findReviewPurchase(productId: string, customerId: string): Promise<ReviewPurchase | null> {
    const item = await this.prisma.orderItem.findFirst({
      where: { variant: { productId }, subOrder: {
        status: FulfilmentStatus.DELIVERED, parentOrder: { customerId, paymentStatus: OrderPaymentStatus.PAID },
      } },
      select: { id: true, subOrder: { select: { parentOrder: { select: { paymentMethod: true } } } } },
    });
    if (!item) return null;
    // DIRECT and PAYTM are the legacy simulation codes in this repository.
    const isDemo = ["DEMO", "DIRECT", "PAYTM"].includes(item.subOrder.parentOrder.paymentMethod);
    return { orderItemId: item.id, isDemo };
  }

  public async createProductReview(productId: string, customerId: string, purchase: ReviewPurchase, review: ReviewText) {
    try {
      const row = await this.prisma.productReview.create({
        data: { ...review, productId, customerId, ...purchase }, select: { id: true },
      });
      return row.id as string;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return null;
      throw error;
    }
  }

  public async listReviewsForModeration(status: ReviewStatus, offset: number) {
    const reviews = await (this.prisma as PrismaClient).productReview.findMany({
      where: { status }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: offset, take: reviewPageSize + 1,
      select: { id: true, rating: true, title: true, body: true, isDemo: true, createdAt: true, product: { select: { title: true } } },
    });
    return reviews.map(({ product, ...review }) => ({ ...review, productTitle: product.title }));
  }

  public async moderateProductReview(id: string, decision: ReviewDecision) {
    const statuses = decision === "REJECTED" ? ["PENDING", "APPROVED"] : ["PENDING"];
    const updated = await this.prisma.productReview.updateMany({
      where: { id, status: { in: statuses } }, data: { status: decision },
    });
    return updated.count === 1;
  }

  public async listRequestedReturnQuantities(orderId: string) {
    const totals = await (this.prisma as PrismaClient).returnItem.groupBy({
      by: ["orderItemId"], where: { returnRequest: { orderId, status: { not: "REJECTED" } } },
      _sum: { quantity: true },
    });
    return Object.fromEntries(totals.map(row => [row.orderItemId, row._sum.quantity ?? 0]));
  }

  public async requestOrderReturn(customerId: string, orderId: string, input: ReturnSubmission): Promise<ReturnSubmissionResult> {
    return this.runSerializableTransaction(async (tx: Prisma.TransactionClient) => {
      const item = await tx.orderItem.findFirst({
        where: { id: input.orderItemId, subOrder: { parentOrderId: orderId, parentOrder: { customerId } } },
        select: { id: true, quantity: true, subOrderId: true, subOrder: {
          select: { status: true, parentOrder: { select: { paymentStatus: true } } },
        } },
      });
      if (!item) return "NOT_FOUND";
      if (item.subOrder.status !== FulfilmentStatus.DELIVERED || item.subOrder.parentOrder.paymentStatus !== OrderPaymentStatus.PAID) {
        return "NOT_DELIVERED";
      }
      const used = await tx.returnItem.aggregate({
        where: { orderItemId: item.id, returnRequest: { status: { not: "REJECTED" } } }, _sum: { quantity: true },
      });
      if (input.quantity > item.quantity - (used._sum.quantity ?? 0)) return "QUANTITY_UNAVAILABLE";

      await tx.returnRequest.create({ data: {
        customerId, orderId, subOrderId: item.subOrderId, reason: input.reason,
        items: { create: { orderItemId: item.id, quantity: input.quantity, conditionNotes: input.notes || null } },
      } });
      return "CREATED";
    });
  }

  public async listOrderReturns(filter: ReturnFilter, offset: number): Promise<OrderReturn[]> {
    const requests = await (this.prisma as PrismaClient).returnRequest.findMany({
      where: filter, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: offset, take: returnPageSize + 1,
      select: {
        id: true, orderId: true, status: true, reason: true, exchangeStage:true,replacementSku:true,exchangeTracking:true, resolutionNotes: true, createdAt: true, updatedAt: true,
        order: { select: { orderNumber: true, paymentMethod: true } }, subOrder: { select: { sellerStoreName: true } },
        items: { select: { orderItemId: true, quantity: true, conditionNotes: true, orderItem: {
          select: { productName: true, size: true },
        } } },
      },
    });
    return requests.map(({ order, subOrder, items, resolutionNotes, ...request }) => ({
      ...request, orderNumber: order.orderNumber, sellerStoreName: subOrder.sellerStoreName,
      isDemo: ["DEMO", "DIRECT", "PAYTM"].includes(order.paymentMethod), response: resolutionNotes,
      items: items.map(({ conditionNotes, orderItem, ...item }) => ({ ...item, ...orderItem, notes: conditionNotes })),
    }));
  }

  public async listSellerOrderReturns(sellerId: string, status: SellerOrderReturn["status"] | undefined, offset: number): Promise<SellerOrderReturn[]> {
    const rows = await (this.prisma as PrismaClient).returnRequest.findMany({
      where: { subOrder: { sellerId }, ...(status ? { status } : {}) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: offset, take: returnPageSize + 1,
      select: {
        id: true, status: true, reason: true, createdAt: true, updatedAt: true,
        subOrder: { select: {
          id: true, subOrderNumber: true, parentOrder: { select: { orderNumber: true, paymentMethod: true } },
        } },
        // Independent legacy/import FKs must not expose any foreign seller's item.
        items: { where: { orderItem: { subOrder: { sellerId } } }, select: {
          quantity: true, orderItem: { select: { productName: true, size: true, subOrderId: true } },
        } },
      },
    });
    return rows.map(({ subOrder, items, ...row }) => ({
      ...row, orderNumber: subOrder.parentOrder.orderNumber, subOrderNumber: subOrder.subOrderNumber,
      isDemo: ["DEMO", "DIRECT", "PAYTM"].includes(subOrder.parentOrder.paymentMethod),
      items: items.filter(item => item.orderItem.subOrderId === subOrder.id)
        .map(({ quantity, orderItem }) => ({ quantity, productName: orderItem.productName, size: orderItem.size })),
    }));
  }

  public async advanceExchange(id:string,step:ExchangeStep,audit:SecurityAuditEventRecord,demoOnly:boolean){
    const conflict=new Error("Exchange unavailable");
    try{
      return await (this.prisma as PrismaClient).$transaction(async tx=>{
        const claimed=await tx.returnRequest.updateMany({
          where:{id,reason:"EXCHANGE",status:"APPROVED",exchangeStage:priorStage(step)},
          data:{exchangeStage:step.stage,
            ...(step.stage==="FAILED"?{resolutionNotes:step.response}:{}),
            ...(step.stage==="DISPATCHED"?{replacementSku:step.sku,exchangeTracking:step.tracking}:{})},
        });
        if(!claimed.count)return false;
        const row=await tx.returnRequest.findUniqueOrThrow({where:{id},include:{
          order:true,subOrder:true,items:{include:{orderItem:{include:{variant:true}}}},
        }});
        const line=row.items[0],item=line?.orderItem;
        if(row.items.length!==1 || item.subOrderId!==row.subOrderId || row.subOrder.parentOrderId!==row.orderId ||
           row.order.customerId!==row.customerId || row.order.paymentStatus!=="PAID" ||
           row.subOrder.status!=="DELIVERED" || (demoOnly && row.order.paymentMethod!=="DEMO") ||
           line.quantity<1 || line.quantity>item.quantity)throw conflict;
        if(step.stage==="DISPATCHED"){
          const target=await tx.productVariant.findUnique({where:{sku:step.sku}});
          if(!target || target.productId!==item.variant.productId || !target.price.equals(item.unitPrice))throw conflict;
          const changed=await tx.inventory.updateMany({
            where:{variantId:target.id,availableStock:{gte:line.quantity},variant:{
              isActive:true,sku:step.sku,price:item.unitPrice,productId:item.variant.productId,
              product:{...this.publishedProductFilter(),sellerId:row.subOrder.sellerId},
            }},
            data:{availableStock:{decrement:line.quantity},version:{increment:1}},
          });
          if(!changed.count)throw conflict;
          const stock=await tx.inventory.findUniqueOrThrow({where:{variantId:target.id}});
          await tx.inventoryMovement.create({data:{variantId:target.id,inventoryId:stock.id,
            movementType:"COMMIT",quantityDelta:-line.quantity,availableAfter:stock.availableStock,
            reservedAfter:stock.reservedStock,referenceType:"EXCHANGE",referenceId:id,actorUserId:audit.actorId}});
        }
        await this.recordEvent(audit,tx);
        return true;
      });
    }catch(error){if(error===conflict)return false;throw error;}
  }

  public async resolveOrderReturn(id: string, input: ReturnDecision, audit: SecurityAuditEventRecord) {
    return (this.prisma as PrismaClient).$transaction(async tx => {
      const result = await tx.returnRequest.updateMany({
        where: { id, status: "REQUESTED" }, data: { status: input.decision, resolutionNotes: input.response || null },
      });
      if (result.count !== 1) return false;
      await this.recordEvent(audit, tx);
      return true;
    });
  }

  public async listTrendingProductIds(since: Date, providers: string[]): Promise<string[]> {
    if (!providers.length) return [];
    const candidates = await (this.prisma as PrismaClient).orderItem.findMany({
      where: {
        variant: { product: {
          ...this.publishedProductFilter(), marketplaceListed: true,
          variants: { some: { inventory: { availableStock: { gt: 0 } } } },
        } },
        subOrder: {
          status: "DELIVERED", deliveredAt: { gte: since },
          refunds: { none: { status: { in: ["REQUESTED", "APPROVED", "PROCESSED"] } } },
          parentOrder: {
            storeSellerId: null, paymentStatus: "PAID",
            paymentMethod: { notIn: simulatedPaymentMethods, mode: "insensitive" },
            payments: { some: {
              paymentProvider: { in: providers, mode: "insensitive" }, status: "PAID", isReconciled: true,
            } },
          },
        },
        returnItems: { none: { returnRequest: { status: { not: "REJECTED" } } } },
      },
      select: {
        quantity: true,
        variant: { select: { productId: true } },
        subOrder: { select: { parentOrder: { select: { customerId: true } } } },
      },
      orderBy: { id: "asc" },
      take: discoveryScanLimit + 1,
    });
    return rankDeliveredSales(candidates.map(row => ({
      productId: row.variant.productId, buyerId: row.subOrder.parentOrder.customerId, quantity: row.quantity,
    })));
  }

  public async listRecentOrderSummaries() {
    const orders = await this.prisma.customerOrder.findMany({
      take: 100,
      orderBy: { createdAt: "desc" },
      select: { orderNumber: true, storeSellerId: true, totalAmount: true, subOrders: { select: { sellerStoreName: true, status: true } } },
    });
    return orders.map((order: any) => ({
      orderNumber: order.orderNumber,
      storeSellerId: order.storeSellerId ?? null,
      totalAmount: toNum(order.totalAmount),
      packages: order.subOrders.map((sub: any) => ({ seller: sub.sellerStoreName, status: sub.status as FulfilmentStatus })),
    }));
  }

  public async listSellerSubOrders(sellerId: string) {
    const rows = await this.prisma.fulfilmentSubOrder.findMany({
      where: { sellerId },
      include: { items: true, parentOrder: { select: { orderNumber: true, paymentStatus: true, storeSellerId: true, paymentMethod: true } } },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((row: any) => ({
      ...this.mapSubOrder(row), paymentStatus: row.parentOrder.paymentStatus as OrderPaymentStatus,
      parentOrderNumber: row.parentOrder.orderNumber,
      storeSellerId: row.parentOrder.storeSellerId ?? null,
      orderPaymentMethod: row.parentOrder.paymentMethod,
    }));
  }

  public async updateSubOrderStatus(
    subOrderId: string,
    status: FulfilmentStatus,
    carrierName?: string,
    trackingNumber?: string
  ): Promise<void> {
    await this.runSerializableTransaction(async (tx: any) => {
      const sub = await tx.fulfilmentSubOrder.findUnique({
        where: { id: subOrderId },
        include: { parentOrder: { select: { paymentStatus: true } } },
      });
      if (!sub) throw new Error("Sub-order not found.");
      if (sub.parentOrder.paymentStatus !== OrderPaymentStatus.PAID) {
        throw new OrderStateError("Fulfillment requires a confirmed payment.");
      }
      if (sub.status === status) return;
      try {
        assertFulfilmentTransition(sub.status as FulfilmentStatus, status);
      } catch (error) {
        if (error instanceof Error) throw new OrderStateError(error.message);
        throw error;
      }
      if ([FulfilmentStatus.CANCELLED, FulfilmentStatus.RETURN_REQUESTED, FulfilmentStatus.RETURNED].includes(status)) {
        throw new OrderStateError("Use the appropriate cancellation or returns workflow.");
      }
      const now = new Date();
      const safeCarrier = carrierName ?? sub.carrierName;
      const safeTracking = trackingNumber ?? sub.trackingNumber;

      await tx.fulfilmentSubOrder.update({
        where: { id: subOrderId },
        data: {
          status,
          ...(carrierName ? { carrierName: safeCarrier } : {}),
          ...(trackingNumber ? { trackingNumber: safeTracking } : {}),
          ...(status === FulfilmentStatus.DISPATCHED ? { dispatchedAt: now } : {}),
          ...(status === FulfilmentStatus.DELIVERED ? { deliveredAt: now } : {}),
          updatedAt: now,
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          id: crypto.randomUUID(),
          subOrderId,
          fromStatus: sub.status,
          toStatus: status,
          reason: "Fulfilment transition",
        },
      });

      if ((status === FulfilmentStatus.DISPATCHED || status === FulfilmentStatus.DELIVERED) && safeTracking && safeCarrier) {
        await tx.shipment.upsert({
          where: { subOrderId },
          update: {
            status,
            ...(safeCarrier ? { carrierName: safeCarrier } : {}),
            ...(safeTracking ? { trackingNumber: safeTracking } : {}),
            ...(status === FulfilmentStatus.DELIVERED ? { deliveredAt: now } : {}),
            updatedAt: now,
          },
          create: {
            id: crypto.randomUUID(),
            subOrderId,
            carrierName: safeCarrier,
            trackingNumber: safeTracking,
            status,
            dispatchedAt: sub.dispatchedAt || now,
            deliveredAt: status === FulfilmentStatus.DELIVERED ? now : null,
          },
        });
      }
    });
  }

  public async cancelSubOrder(subOrderId: string, reason: string, demoOnly = false): Promise<FulfilmentSubOrderRecord> {
    const updated = await this.runSerializableTransaction(async (tx: any) => {
      const sub = await tx.fulfilmentSubOrder.findUnique({
        where: { id: subOrderId },
        include: { items: true, parentOrder: { select: { paymentStatus: true, paymentMethod: true } } },
      });
      if (!sub) throw new Error("Sub-order not found.");
      if (![FulfilmentStatus.PLACED, FulfilmentStatus.PROCESSING].includes(sub.status)) {
        throw new OrderStateError("Only orders awaiting dispatch can be cancelled.");
      }
      if (sub.parentOrder.paymentStatus !== OrderPaymentStatus.PAID) {
        throw new OrderStateError("Only paid orders can use seller cancellation.");
      }
      if (demoOnly && sub.parentOrder.paymentMethod !== "DEMO") {
        throw new OrderStateError("Only explicit DEMO payments can be cancelled by sellers. Contact the owner for payment reconciliation.");
      }

      const prevStatus = sub.status;
      await tx.fulfilmentSubOrder.update({
        where: { id: subOrderId },
        data: { status: FulfilmentStatus.CANCELLED, updatedAt: new Date() },
      });

      await tx.orderStatusHistory.create({
        data: {
          id: crypto.randomUUID(),
          subOrderId,
          fromStatus: prevStatus,
          toStatus: FulfilmentStatus.CANCELLED,
          reason: reason || "Cancelled",
        },
      });

      for (const item of sub.items || []) {
        const inv = await tx.inventory.findUnique({ where: { variantId: item.variantId } });
        if (inv) {
          const nextInv = await tx.inventory.update({
            where: { id: inv.id },
            data: {
              availableStock: { increment: item.quantity },
              version: { increment: 1 },
            },
          });
          await tx.inventoryMovement.create({
            data: {
              id: crypto.randomUUID(),
              variantId: item.variantId,
              inventoryId: inv.id,
              movementType: "CANCEL_RESTORE",
              quantityDelta: item.quantity,
              availableAfter: nextInv.availableStock,
              reservedAfter: nextInv.reservedStock,
              referenceType: "SubOrderCancel",
              referenceId: subOrderId,
            },
          });
        }
      }

      const existingSaleCredit = await tx.settlementLedger.findFirst({
        where: { subOrderId, entryType: LedgerEntryType.SALE_CREDIT },
      });
      if (existingSaleCredit) {
        const netAmount = toNum(sub.netSellerAmount);
        const sellerLedger = await tx.settlementLedger.findMany({ where: { sellerId: sub.sellerId } });
        const balanceBefore = computeLedgerBalance(
          sellerLedger.map((e: any) => ({ entryType: e.entryType as LedgerEntryType, amount: toNum(e.amount) }))
        );
        await tx.settlementLedger.create({
          data: {
            id: crypto.randomUUID(),
            sellerId: sub.sellerId,
            subOrderId,
            entryType: LedgerEntryType.RETURN_DEBIT,
            amount: netAmount,
            balanceAfter: balanceBefore - netAmount,
            referenceNote: `Cancellation & reversal for sub-order ${sub.subOrderNumber}. Reason: ${reason}`,
            status: LedgerStatus.SETTLED,
          },
        });
      }

      return tx.fulfilmentSubOrder.findUnique({
        where: { id: subOrderId },
        include: { items: true },
      });
    });

    return this.mapSubOrder(updated);
  }

  // ------------------- SETTLEMENT LEDGER & PAYOUTS -------------------
  public async disburseSellerPayout(
    sellerId: string,
    amount: number,
    adminUserId: string,
    bankReference: string
  ): Promise<SettlementLedgerRecord> {
    if (amount <= 0) throw new Error("Payout amount must be a positive number.");

    const created = await this.runSerializableTransaction(async (tx: any) => {
        const sellerLedger = await tx.settlementLedger.findMany({ where: { sellerId } });
        const currentBalance = computeLedgerBalance(
          sellerLedger.map((e: any) => ({ entryType: e.entryType as LedgerEntryType, amount: toNum(e.amount) }))
        );
        if (amount > currentBalance) {
          throw new Error(
            `Insufficient accrued balance (₹${currentBalance}) for requested payout of ₹${amount}.`
          );
        }

        const ledgerId = crypto.randomUUID();
        const ledgerRow = await tx.settlementLedger.create({
          data: {
            id: ledgerId,
            sellerId,
            subOrderId: null,
            entryType: LedgerEntryType.PAYOUT_DISBURSEMENT,
            amount,
            balanceAfter: currentBalance - amount,
            referenceNote: `Verified bank payout disburse ref: ${bankReference}. Authorized by admin: ${adminUserId}`,
            status: LedgerStatus.SETTLED,
          },
        });

        await tx.sellerSettlement.create({
          data: {
            id: crypto.randomUUID(),
            sellerId,
            ledgerEntryId: ledgerId,
            amount,
            bankReference,
            authorizedByAdmin: adminUserId,
            status: LedgerStatus.SETTLED,
          },
        });

        return ledgerRow;
      });

    return this.mapLedger(created);
  }

  public async recordLedgerEntry(entry: SettlementLedgerRecord): Promise<void> {
    const existing = await this.prisma.settlementLedger.findUnique({ where: { id: entry.id } });
    if (existing) {
      return; // Idempotent guard against duplicate ledger entry IDs
    }
    if (entry.subOrderId && entry.entryType === LedgerEntryType.SALE_CREDIT) {
      const dupSaleCredit = await this.prisma.settlementLedger.findFirst({
        where: { subOrderId: entry.subOrderId, entryType: LedgerEntryType.SALE_CREDIT },
      });
      if (dupSaleCredit) {
        return; // Prevent duplicate SALE_CREDIT accrual per sub-order
      }
    }
    await this.prisma.settlementLedger.create({
      data: {
        id: entry.id,
        sellerId: entry.sellerId,
        subOrderId: entry.subOrderId ?? null,
        entryType: entry.entryType,
        amount: entry.amount,
        balanceAfter: entry.balanceAfter,
        referenceNote: entry.referenceNote,
        status: entry.status,
        createdAt: entry.createdAt ?? new Date(),
      },
    });
  }

  public async getSellerBalance(sellerId: string): Promise<number> {
    const entries = await this.listSellerLedger(sellerId);
    return computeLedgerBalance(entries);
  }

  public async listSellerLedger(sellerId: string): Promise<SettlementLedgerRecord[]> {
    const rows = await this.prisma.settlementLedger.findMany({
      where: { sellerId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r: any) => this.mapLedger(r));
  }

  // ------------------- PERSISTENT SHOPPING CART -------------------
  public async getCustomerCart(customerId: string): Promise<{ variantId: string; quantity: number }[]> {
    const cart = await this.prisma.cart.findUnique({
      where: { customerId },
      include: { items: true },
    });
    if (!cart || !Array.isArray(cart.items)) return [];
    return cart.items.map((it: any) => ({ variantId: it.variantId, quantity: it.quantity }));
  }

  public async upsertCustomerCart(
    customerId: string,
    items: { variantId: string; quantity: number }[]
  ): Promise<{ variantId: string; quantity: number }[]> {
    if (!Array.isArray(items) || items.length > 50) {
      throw new Error("Invalid cart payload: Items must be an array with at most 50 entries.");
    }
    return this.runTransaction(async (tx: any) => {
      const cart = await tx.cart.upsert({
        where: { customerId },
        update: { updatedAt: new Date() },
        create: { id: crypto.randomUUID(), customerId },
      });

      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      const normalized: { variantId: string; quantity: number }[] = [];
      for (const raw of items) {
        if (!raw || typeof raw.variantId !== "string" || !raw.variantId.trim()) continue;
        if (!Number.isInteger(raw.quantity) || raw.quantity < 1 || raw.quantity > 20) continue;
        await tx.cartItem.create({
          data: {
            id: crypto.randomUUID(),
            cartId: cart.id,
            variantId: raw.variantId,
            quantity: raw.quantity,
          },
        });
        normalized.push({ variantId: raw.variantId, quantity: raw.quantity });
      }
      return normalized;
    });
  }

  public async clearCustomerCart(customerId: string): Promise<void> {
    const cart = await this.prisma.cart.findUnique({ where: { customerId } });
    if (!cart) return;
    await this.prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  }

  // ------------------- AUDIT LOGS -------------------
  public async recordEvent(event: SecurityAuditEventRecord, db: Pick<PrismaClient, "securityAuditEvent"> = this.prisma): Promise<void> {
    await db.securityAuditEvent.create({
      data: {
        id: event.id,
        actorId: event.actorId ?? null,
        actorRole: event.actorRole,
        action: event.action,
        targetType: event.targetType,
        targetId: event.targetId ?? null,
        ipHash: event.ipHash ?? null,
        detailsSanitized: (event.detailsSanitized ?? {}) as Prisma.InputJsonValue,
        createdAt: event.createdAt ?? new Date(),
      },
    });
  }

  public async queryEvents(filter: {
    actorId?: string;
    action?: string;
    limit?: number;
  }): Promise<SecurityAuditEventRecord[]> {
    const rawLimit =
      typeof filter.limit === "number" && Number.isFinite(filter.limit)
        ? Math.floor(filter.limit)
        : 50;
    const safeLimit = Math.max(1, Math.min(200, rawLimit));

    const rows = await this.prisma.securityAuditEvent.findMany({
      where: {
        ...(filter.actorId ? { actorId: filter.actorId } : {}),
        ...(filter.action ? { action: filter.action } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: safeLimit,
    });

    return rows.map((r: any) => ({
      id: r.id,
      actorId: r.actorId ?? null,
      actorRole: r.actorRole,
      action: r.action,
      targetType: r.targetType,
      targetId: r.targetId ?? null,
      ipHash: r.ipHash ?? null,
      detailsSanitized: (r.detailsSanitized as Record<string, unknown>) ?? {},
      createdAt: new Date(r.createdAt),
    }));
  }

  async inviteStaff(row: StaffInvite) {
    const result = await this.prisma.sellerStaff.createMany({data:[{...row, accepted:false}],skipDuplicates:true});
    return result.count === 1;
  }
  async staffFor(where:{sellerId:string} | {memberId:string}): Promise<StaffInvite[]> {
    return this.prisma.sellerStaff.findMany({where});
  }
  async acceptStaff(id:string,memberId:string) {
    const result = await this.prisma.sellerStaff.updateMany({where:{id,memberId,accepted:false},data:{accepted:true}});
    return result.count === 1;
  }
  async removeStaff(id:string,filter:{sellerId:string} | {memberId:string}) {
    const result = await this.prisma.sellerStaff.deleteMany({where:{id,...filter}});
    return result.count === 1;
  }
}
