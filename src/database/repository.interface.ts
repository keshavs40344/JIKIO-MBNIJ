import type { StorefrontDraftConfig, StorefrontDraftRecord } from "../storefront/storefront-draft.js";
import type { CustomerProfileDetails, CustomerProfilePatch } from "../types/customer-profile.js";
import type { ProductReviewRepository } from "../types/product-review.js";
import type { OrderReturnRepository } from "../types/order-return.js";
import {
  SellerDocumentRecord,
  SellerProfileRecord,
  SessionRecord,
  SecurityAuditEventRecord,
  UserRecord,
  UserRole,
  VerificationStatus,
} from "../types/auth.js";
import {
  CategoryRecord,
  CustomerOrderRecord,
  FulfilmentStatus,
  FulfilmentSubOrderRecord,
  OrderAddress,
  OrderPaymentStatus,
  PaymentTransactionRecord,
  ProductModerationStatus,
  ProductRecord,
  ProductVariantRecord,
  RepricedCart,
  SettlementLedgerRecord,
  TaxVerificationStatus,
} from "../types/marketplace.js";
import { ISessionRepository } from "../auth/session-manager.js";
import { IAuditRepository } from "../audit/audit-logger.js";

export interface MarketplacePolicyConfig {
  gstRate: number;
  freeShippingThreshold: number;
  standardShippingFee: number;
  standardCommissionRate: number;
}

export interface OrderCreationOptions {
  shippingOffer?: string;
  demoShippingCoupon?: boolean;
  storefrontSellerId?: string;
  idempotencyKey?: string;
  paymentMethod?: string;
}

export interface DemoUserSeedResult {
  seeded: boolean;
  seededCount: number;
  skippedCount: number;
  reason: string;
}

/**
 * Persistence contract implemented by both in-memory FoundationRepository (unit tests / local
 * dev without PostgreSQL) and PrismaMarketplaceRepository (production PostgreSQL persistence).
 */
export type StaffInvite = { id: string; sellerId: string; memberId: string; accepted: boolean };
export interface IMarketplaceRepository extends ISessionRepository, IAuditRepository {
  readonly policyConfig: MarketplacePolicyConfig;

  // Lifecycle & Seeding
  initialize?(): Promise<void>;
  disconnect?(): Promise<void>;
  ping?(): Promise<boolean>;
  seedDemoUsers(env?: NodeJS.ProcessEnv): DemoUserSeedResult | Promise<DemoUserSeedResult>;
  updatePolicyConfig(newConfig: Partial<MarketplacePolicyConfig>): MarketplacePolicyConfig;

  // Users & Auth
  createUser(user: UserRecord): Promise<UserRecord>;
  findUserById(id: string): Promise<UserRecord | null>;
  inviteStaff(row: StaffInvite): Promise<boolean>;
  staffFor(filter: {sellerId: string} | {memberId: string}): Promise<StaffInvite[]>;
  acceptStaff(id: string, memberId: string): Promise<boolean>;
  removeStaff(id: string, filter: {sellerId: string} | {memberId: string}): Promise<boolean>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  readonly videos: import("../storefront/product-video.js").ProductVideos;
  readonly sizeCharts: import("../storefront/size-chart.js").SizeCharts;
  eraseEmptyAccount(buyer:string,id:string,passwordHash:string,audit:SecurityAuditEventRecord):Promise<boolean>;
  readonly inquiries: import("./buyer-inquiries.js").BuyerInquiries;
  deliveryAddress(userId:string): Promise<OrderAddress | null>;
  saveDeliveryAddress(userId:string, address:OrderAddress | null): Promise<void>;
  savedProducts(userId:string): Promise<string[]>;
  changeSavedProduct(userId:string,productId:string,saved:boolean):Promise<boolean>;
  replaceSavedProducts(userId:string, ids:string[]): Promise<void>;
  getCustomerProfileDetails(userId:string): Promise<CustomerProfileDetails>;
  updateCustomerProfile(userId:string, updates:CustomerProfilePatch): Promise<CustomerProfileDetails>;
  updateUserRole(userId: string, role: UserRole): Promise<void>;
  updateUserMfaConfig(
    userId: string,
    updates: { isMfaEnabled?: boolean; mfaSecret?: string | null; pendingMfaSecret?: string | null }
  ): Promise<UserRecord>;

  // Sessions (also part of ISessionRepository)
  createSession(session: SessionRecord): Promise<void>;
  findSessionById(id: string): Promise<SessionRecord | null>;
  revokeSession(id: string): Promise<void>;
  revokeAllUserSessions(userId: string): Promise<void>;

  // Seller Profiles & Documents
  createSellerProfile(profile: SellerProfileRecord): Promise<SellerProfileRecord>;
  updateSellerDomainRequest(sellerId: string, domain: string | null): Promise<void>;
  getSellerStorefrontDraft(sellerId: string): Promise<StorefrontDraftRecord | null>;
  // A null return means the expected revision did not match; the caller must reload.
  saveSellerStorefrontDraft(sellerId: string, expectedRevision: number, config: StorefrontDraftConfig): Promise<StorefrontDraftRecord | null>;
  findSellerProfileByStoreSlug(slug: string): Promise<SellerProfileRecord | null>;
  findSellerProfileById(id: string): Promise<SellerProfileRecord | null>;
  findSellerProfileByUserId(userId: string): Promise<SellerProfileRecord | null>;
  listAllSellers(): Promise<SellerProfileRecord[]>;
  updateSellerStatus(
    sellerId: string,
    status: VerificationStatus,
    reviewerId: string,
    reason?: string
  ): Promise<void>;
  createSellerDocument(doc: SellerDocumentRecord): Promise<SellerDocumentRecord>;
  findSellerDocumentById(id: string): Promise<SellerDocumentRecord | null>;
  findSellerDocumentByStorageKey(storageKey: string): Promise<SellerDocumentRecord | null>;
  listSellerDocuments(sellerId: string): Promise<SellerDocumentRecord[]>;

  // Categories
  listCategories(includeInactive?: boolean): Promise<CategoryRecord[]>;
  getCategoryProductCounts(): Promise<Record<string, number>>;
  findCategoryById(id: string): Promise<CategoryRecord | null>;
  findCategoryBySlug(slug: string): Promise<CategoryRecord | null>;
  addCategory(cat: CategoryRecord): Promise<CategoryRecord>;
  updateCategory(id: string, updates: Partial<CategoryRecord>): Promise<CategoryRecord>;
  toggleCategoryActive(id: string, isActive: boolean): Promise<CategoryRecord>;

  // Products, Variants & Tax Governance
  createProduct(
    product: ProductRecord,
    variants: Omit<ProductVariantRecord, "id" | "productId">[]
  ): Promise<{ product: ProductRecord; variants: ProductVariantRecord[] }>;
  updateProductChannels(productId: string, sellerId: string, marketplaceListed: boolean, storeListed?: boolean):
    Promise<{ marketplaceListed: boolean; storeListed: boolean } | null>;
  updateProduct(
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
  ): Promise<{ product: ProductRecord; variants: ProductVariantRecord[] }>;
  recordTaxDecision(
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
  ): Promise<ProductRecord>;
  listTaxProposals(filter?: { status?: TaxVerificationStatus }): Promise<{ product: ProductRecord; seller: SellerProfileRecord }[]>;
  findProductById(id: string): Promise<ProductRecord | null>;
  findProductBySlug(slug: string): Promise<{ product: ProductRecord; variants: ProductVariantRecord[] } | null>;
  findVariantsByProductId(productId: string): Promise<ProductVariantRecord[]>;
  findVariantById(variantId: string): Promise<ProductVariantRecord | null>;
  listApprovedProducts(filter?: {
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
  }): Promise<{ product: ProductRecord; variants: ProductVariantRecord[]; sellerStoreName: string }[]>;
  listSellerProducts(sellerId: string): Promise<{ product: ProductRecord; variants: ProductVariantRecord[] }[]>;
  listModerationQueue(): Promise<{ product: ProductRecord; variants: ProductVariantRecord[]; sellerStoreName: string }[]>;
  updateProductModerationStatus(
    productId: string,
    status: ProductModerationStatus,
    reason?: string,
    reviewerUserId?: string
  ): Promise<void>;
  updateVariantStock(variantId: string, availableStock: number, expectedAvailableStock?: number): Promise<void>;
  updateProductActiveStatus(productId: string, isActive: boolean): Promise<void>;

  // Cart, Orders, Payments & Fulfilment
  repriceCart(rawItems: { variantId: string; quantity: number }[], storefrontSellerId?: string, waiveDelivery?:boolean): Promise<RepricedCart>;
  createCustomerOrder(
    customerId: string,
    customerEmail: string,
    rawItems: { variantId: string; quantity: number }[],
    shippingAddress: OrderAddress,
    initialPaymentStatus?: OrderPaymentStatus,
    options?: OrderCreationOptions
  ): Promise<CustomerOrderRecord>;
  findOrderByIdempotencyKey?(idempotencyKey: string, customerId?: string): Promise<CustomerOrderRecord | null>;
  confirmOrderPayment(
    orderIdOrNumber: string,
    transactionRef: string,
    provider?: string,
    paymentDetails?: any
  ): Promise<{ order: CustomerOrderRecord; isDuplicate: boolean }>;
  failOrderPayment(orderIdOrNumber: string, reason: string): Promise<CustomerOrderRecord>;
  findOrderByOrderNumber(orderNumber: string): Promise<CustomerOrderRecord | null>;
  listPaymentTransactions(orderId?: string): Promise<PaymentTransactionRecord[]>;
  findCustomerOrderById(orderId: string): Promise<CustomerOrderRecord | null>;
  listCustomerOrders(customerId:string, paging?:{offset:number;limit:number}): Promise<CustomerOrderRecord[]>;
  findSubOrderById(subOrderId: string): Promise<FulfilmentSubOrderRecord | null>;
  listSellerSubOrders(sellerId: string): Promise<(FulfilmentSubOrderRecord & {
    paymentStatus?: OrderPaymentStatus; parentOrderNumber?: string; storeSellerId?: string | null; orderPaymentMethod?: string;
  })[]>;
  updateSubOrderStatus(
    subOrderId: string,
    status: FulfilmentStatus,
    carrierName?: string,
    trackingNumber?: string
  ): Promise<void>;
  cancelSubOrder(subOrderId: string, reason: string, demoOnly?: boolean): Promise<FulfilmentSubOrderRecord>;

  // Financial Ledger & Payouts
  disburseSellerPayout(
    sellerId: string,
    amount: number,
    adminUserId: string,
    bankReference: string
  ): Promise<SettlementLedgerRecord>;
  recordLedgerEntry(entry: SettlementLedgerRecord): Promise<void>;
  getSellerBalance(sellerId: string): Promise<number>;
  listSellerLedger(sellerId: string): Promise<SettlementLedgerRecord[]>;

  // Security Audit Events (also part of IAuditRepository)
  recordEvent(event: SecurityAuditEventRecord): Promise<void>;
  queryEvents(filter: { actorId?: string; action?: string; limit?: number }): Promise<SecurityAuditEventRecord[]>;

  // Persistent Shopping Cart (PostgreSQL-backed Cart / CartItem)
  getCustomerCart?(customerId: string): Promise<{ variantId: string; quantity: number }[]>;
  upsertCustomerCart?(customerId: string, items: { variantId: string; quantity: number }[]): Promise<{ variantId: string; quantity: number }[]>;
  clearCustomerCart?(customerId: string): Promise<void>;
}

export type MarketplaceRepository = Pick<IMarketplaceRepository, Exclude<keyof IMarketplaceRepository,
  "seedDemoUsers" | "findVariantsByProductId" | "updateUserMfaConfig"
>> & ProductReviewRepository & OrderReturnRepository & {
  listTrendingProductIds?(since: Date, providers: string[]): Promise<string[]>;
  listRecentOrderSummaries(): OrderSummary[] | Promise<OrderSummary[]>;
};

export type OrderSummary = {
  storeSellerId: string | null;
  orderNumber: string;
  totalAmount: number;
  packages: { seller: string; status: FulfilmentStatus }[];
};
