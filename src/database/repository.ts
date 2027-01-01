import { ProductVideos } from "../storefront/product-video.js";
import { SizeCharts } from "../storefront/size-chart.js";
import { BuyerInquiries } from "./buyer-inquiries.js";
import { copyStorefrontDraft, type StorefrontDraftConfig, type StorefrontDraftRecord } from "../storefront/storefront-draft.js";
import type { StaffInvite } from "./repository.interface.js";
import { safePreferences, type CustomerProfileDetails, type CustomerProfilePatch } from "../types/customer-profile.js";
import { candidateFor, matchesCatalogue, queryWords } from "../storefront/search-lexical.js";
import { availableVariants, sortCatalogue } from "../storefront/catalogue-stock.js";
import { buildDefaultCategoriesList, validateVariantFinancialInputs, resolveVariantEditTargets, validateAvailableStock } from "./marketplace-helpers.js";
import { listedForChannel, storeSlugFor } from "../storefront/channels.js";
import type { OrderCreationOptions } from "./repository.interface.js";
import {
  reviewPageSize, type PublishedReview, type ReviewStatus, type ReviewDecision, type ReviewText, type ReviewPurchase,
} from "../types/product-review.js";
import {
  priorStage, type ExchangeStep,
  returnPageSize, type OrderReturn, type SellerOrderReturn, type ReturnDecision, type ReturnFilter, type ReturnSubmission,
  type ReturnSubmissionResult,
} from "../types/order-return.js";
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
  CategoryRecord,
  CustomerOrderRecord,
  FulfilmentStatus,
  FulfilmentSubOrderRecord,
  LedgerEntryType,
  LedgerStatus,
  OrderAddress,
  OrderItemRecord,
  OrderPaymentStatus,
  PaymentTransactionRecord,
  ProductModerationStatus,
  ProductRecord,
  ProductVariantRecord,
  RepricedCart,
  RepricedCartItem,
  SettlementLedgerRecord,
  TaxVerificationStatus,
  ShippingMethod,
  PERMITTED_GST_RATES,
  ApprovedTaxConfig,
  validateHsnSyntax,
} from "../types/marketplace.js";
import { ISessionRepository } from "../auth/session-manager.js";
import { IAuditRepository } from "../audit/audit-logger.js";
import crypto from "crypto";
import bcrypt from "bcryptjs";

export interface MarketplacePolicyConfig {
  gstRate: number;
  freeShippingThreshold: number;
  standardShippingFee: number;
  standardCommissionRate: number;
}

class OrderStateError extends Error {
  readonly statusCode = 409;
}

const fulfillmentTransitions: Partial<Record<FulfilmentStatus, FulfilmentStatus[]>> = {
  [FulfilmentStatus.PLACED]: [FulfilmentStatus.PROCESSING, FulfilmentStatus.DISPATCHED],
  [FulfilmentStatus.PROCESSING]: [FulfilmentStatus.DISPATCHED],
  [FulfilmentStatus.DISPATCHED]: [FulfilmentStatus.IN_TRANSIT, FulfilmentStatus.DELIVERED],
  [FulfilmentStatus.IN_TRANSIT]: [FulfilmentStatus.DELIVERED],
};

export class FoundationRepository implements ISessionRepository, IAuditRepository {
  private users: Map<string, UserRecord> = new Map();
  private customerProfiles = new Map<string, {displayName:string|null;preferences:CustomerProfileDetails["preferences"]}>();
  private sessions: Map<string, SessionRecord> = new Map();
  private sellerProfiles: Map<string, SellerProfileRecord> = new Map();
  private storefrontDrafts = new Map<string, StorefrontDraftRecord>();
  private sellerDocuments: Map<string, SellerDocumentRecord> = new Map();
  private auditEvents: SecurityAuditEventRecord[] = [];

  // Marketplace collections
  private categories: Map<string, CategoryRecord> = new Map();
  private products: Map<string, ProductRecord> = new Map();
  private variants: Map<string, ProductVariantRecord> = new Map();
  private readonly checkoutKeys = new Map<string, CustomerOrderRecord>();

  public async findOrderByIdempotencyKey(key: string, customerId?: string) {
    return customerId ? this.checkoutKeys.get(JSON.stringify([customerId, key])) ?? null : null;
  }

  private orders: Map<string, CustomerOrderRecord> = new Map();
  private orderPaymentMethods = new Map<string, string>();
  private subOrders: Map<string, FulfilmentSubOrderRecord> = new Map();
  private productReviews = new Map<string, PublishedReview & {
    id: string; productId: string; customerId: string; status: ReviewStatus;
  }>();
  private orderReturns = new Map<string, OrderReturn & { customerId: string; sellerId: string; subOrderNumber: string }>();
  private paymentTransactions: Map<string, PaymentTransactionRecord> = new Map();
  private settlementLedgers: Map<string, SettlementLedgerRecord[]> = new Map(); // sellerId -> entries

  public readonly policyConfig: MarketplacePolicyConfig;

  constructor(config?: Partial<MarketplacePolicyConfig>, options?: { seedDemoCatalog: boolean }) {
    this.policyConfig = {
      gstRate: config?.gstRate ?? (Number(process.env.GST_RATE) || 0.05),
      freeShippingThreshold: config?.freeShippingThreshold ?? (Number(process.env.FREE_SHIPPING_THRESHOLD) || 2999),
      standardShippingFee: config?.standardShippingFee ?? (Number(process.env.STANDARD_SHIPPING_FEE) || 250),
      standardCommissionRate: config?.standardCommissionRate ?? (Number(process.env.STANDARD_COMMISSION_RATE) || 0.12),
    };
    this.seedInitialCategories();
    if (options?.seedDemoCatalog ?? true) this.seedCuratedProducts();
  }

  // ------------------- INITIAL DEMO USERS SEEDING -------------------
  public seedDemoUsers(): void {
    const accounts = [
      { id: "user_weaver_banaras", email: "weaver@banaras.local", role: UserRole.APPROVED_SELLER,
        password: process.env.JIKIO_DEMO_SELLER_PASSWORD, mfaSecret: null },
      { id: "admin_owner_vespera", email: "owner@vespera.local", role: UserRole.SUPER_ADMIN,
        password: process.env.JIKIO_DEMO_ADMIN_PASSWORD, mfaSecret: process.env.JIKIO_DEMO_ADMIN_TOTP_SECRET ?? null },
    ];

    if (process.env.IKIO_MODE === "demo" && process.env.IKIO_EXPANDED_DEMO === "true") {
      const password = process.env.JIKIO_DEMO_SELLER_PASSWORD;
      if (!password) throw new Error("Expanded demo requires a temporary seller password.");
      const passwordHash = bcrypt.hashSync(password, 12);
      const now = new Date();
      const merchants = [
        { id: "user_jaipur_royal", email: "jaipur@demo.local" },
        { id: "user_artisan_mithila", email: "mithila@demo.local" },
        ...Array.from({ length: 22 }, (_, i) => ({
          id: `user_demo_merchant_${i + 1}`,
          email: i === 0 ? "icm@demo.local" : `merchant${i + 1}@demo.local`,
        })),
      ];
      const customerPassword = process.env.JIKIO_DEMO_CUSTOMER_PASSWORD;
      if (!customerPassword) throw new Error("Expanded demo requires a temporary customer password.");
      const customerHash = bcrypt.hashSync(customerPassword, 12);
      for (let n = 1; n <= 500; n++) {
        const id = `user_demo_customer_${n}`;
        if (this.users.has(id)) continue;
        this.users.set(id, {
          id, email: `customer${n}@demo.local`, phone: null,
          passwordHash: customerHash, role: UserRole.CUSTOMER,
          isActive: true, isMfaEnabled: false, mfaSecret: null, createdAt: now, updatedAt: now,
        });
      }
      for (const merchant of merchants) {
        if (this.users.has(merchant.id)) continue;
        this.users.set(merchant.id, {
          ...merchant, phone: null, passwordHash, role: UserRole.APPROVED_SELLER,
          isActive: true, isMfaEnabled: false, mfaSecret: null, createdAt: now, updatedAt: now,
        });
      }
    }

    for (const { id, email, role, password, mfaSecret } of accounts) {
      if (!password || this.users.has(id)) continue;
      if (role === UserRole.SUPER_ADMIN && !/^[a-f0-9]{40}$/i.test(mfaSecret ?? "")) {
        throw new Error("Set JIKIO_DEMO_ADMIN_TOTP_SECRET to a 20-byte hex authenticator secret.");
      }

      const now = new Date();
      this.users.set(id, {
        id,
        email,
        phone: null,
        passwordHash: bcrypt.hashSync(password, 12),
        role,
        isActive: true,
        isMfaEnabled: Boolean(mfaSecret),
        mfaSecret,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  // ------------------- INITIAL CATEGORY SEEDING -------------------
  private seedInitialCategories(): void {
    for (const cat of buildDefaultCategoriesList()) {
      this.categories.set(cat.id, cat);
    }

  }

  private seedCuratedProducts(): void {
    const sellerAId = "seller_banaras_heritage";
    const sellerBId = "seller_jaipur_royal";
    const sellerCId = "seller_mithila_guild";

    this.sellerProfiles.set(sellerCId, {
      id: sellerCId,
      userId: "user_artisan_mithila",
      storeName: "Mithila Master Weavers & Art Guild",
      storeSlug: "mithila-weavers",
      businessGstin: null,
      businessPan: null,
      registeredAddress: "Local demo storefront",
      verificationStatus: VerificationStatus.APPROVED,
      verifiedAt: new Date(),
      verifiedByUserId: "system_admin",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    this.sellerProfiles.set(sellerAId, {
      id: sellerAId,
      userId: "user_weaver_banaras",
      storeName: "Banaras Heritage Silks",
      storeSlug: "banaras-heritage",
      businessGstin: null,
      businessPan: null,
      registeredAddress: "Local demo storefront",
      verificationStatus: VerificationStatus.APPROVED,
      verifiedAt: new Date(),
      verifiedByUserId: "system_admin",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    this.sellerProfiles.set(sellerBId, {
      id: sellerBId,
      userId: "user_jaipur_royal",
      storeName: "Jaipur Royal Weaves",
      storeSlug: "jaipur-royal",
      businessGstin: null,
      businessPan: null,
      registeredAddress: "Local demo storefront",
      verificationStatus: VerificationStatus.APPROVED,
      verifiedAt: new Date(),
      verifiedByUserId: "system_admin",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const curated: { product: ProductRecord; variants: Omit<ProductVariantRecord, "id" | "productId">[] }[] = [
      {
        product: {
          id: "prod_katan_sari",
          sellerId: sellerAId,
          categoryId: "cat_ethnic",
          subcategoryId: "sub_sarees_katan",
          audience: "WOMEN",
          title: "Katan Silk Handloom Sari",
          slug: "katan-silk-handloom-sari",
          description: "Woven on traditional pit-looms in Varanasi, this pure Katan silk sari features rich gold kadhwa zari work depicting antique floral meenakari motifs.",
          fabricMaterial: "Pure Silk",
          occasion: "Wedding",
          fit: "Traditional Draped",
          careInstructions: "Strictly dry clean only. Store wrapped in pure muslin cloth.",
          moderationStatus: ProductModerationStatus.APPROVED,
          brandClaim: "Banaras Heritage Loom",
          images: [
            "/assets/campaigns/campaign-sarees.jpg",
            "/images/campaign-hero.jpg",
          ],
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        variants: [
          { sku: "BHS-KATAN-RED-FS", colorName: "Crimson Red", colorHex: "#8A252C", sizeName: "Free Size", mrp: 18500, price: 14500, availableStock: 6, reservedStock: 0 },
          { sku: "BHS-KATAN-GOLD-FS", colorName: "Champagne Gold", colorHex: "#9E7D46", sizeName: "Free Size", mrp: 18500, price: 14500, availableStock: 4, reservedStock: 0 },
        ],
      },
      {
        product: {
          id: "prod_chanderi_angrakha",
          sellerId: sellerAId,
          categoryId: "cat_women",
          subcategoryId: "sub_angrakha",
          audience: "WOMEN",
          title: "Chanderi Zari Angrakha Anarkali",
          slug: "chanderi-zari-angrakha-anarkali",
          description: "Handcrafted in gossamer Chanderi silk with delicate golden tissue piping, side-tie closure, and hand-embroidered gotta patti hemline.",
          fabricMaterial: "Chanderi Silk",
          occasion: "Festive",
          fit: "Flared Silhouette",
          careInstructions: "Dry clean only. Steam iron on reverse.",
          moderationStatus: ProductModerationStatus.APPROVED,
          brandClaim: "Artisanal Atelier",
          images: [
            "/assets/campaigns/campaign-womens-couture.jpg",
            "/assets/campaigns/campaign-main-hero.jpg",
          ],
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        variants: [
          { sku: "BHS-ANGRAKHA-IVORY-S", colorName: "Warm Ivory", colorHex: "#F7F5EE", sizeName: "S", mrp: 11000, price: 8900, availableStock: 4, reservedStock: 0 },
          { sku: "BHS-ANGRAKHA-IVORY-M", colorName: "Warm Ivory", colorHex: "#F7F5EE", sizeName: "M", mrp: 11000, price: 8900, availableStock: 8, reservedStock: 0 },
          { sku: "BHS-ANGRAKHA-IVORY-L", colorName: "Warm Ivory", colorHex: "#F7F5EE", sizeName: "L", mrp: 11000, price: 8900, availableStock: 5, reservedStock: 0 },
        ],
      },
      {
        product: {
          id: "prod_tussar_bandhgala",
          sellerId: sellerBId,
          categoryId: "cat_men",
          subcategoryId: "sub_bandhgalas",
          audience: "MEN",
          title: "Tussar Silk Embroidered Bandhgala",
          slug: "tussar-silk-embroidered-bandhgala",
          description: "Structured royal Bandhgala jacket crafted from textured wild Tussar silk, featuring handcrafted brass buttons and velvet trim collar.",
          fabricMaterial: "Tussar Silk",
          occasion: "Wedding",
          fit: "Tailored Royal Cut",
          careInstructions: "Professional dry clean only.",
          moderationStatus: ProductModerationStatus.APPROVED,
          brandClaim: "Jaipur Bespoke",
          images: [
            "/assets/campaigns/campaign-menswear.jpg",
            "/assets/campaigns/campaign-craft-storytelling.jpg",
          ],
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        variants: [
          { sku: "JRW-BANDH-NAVY-38", colorName: "Midnight Navy", colorHex: "#1B2430", sizeName: "38 (S)", mrp: 24000, price: 19500, availableStock: 3, reservedStock: 0 },
          { sku: "JRW-BANDH-NAVY-40", colorName: "Midnight Navy", colorHex: "#1B2430", sizeName: "40 (M)", mrp: 24000, price: 19500, availableStock: 5, reservedStock: 0 },
          { sku: "JRW-BANDH-NAVY-42", colorName: "Midnight Navy", colorHex: "#1B2430", sizeName: "42 (L)", mrp: 24000, price: 19500, availableStock: 4, reservedStock: 0 },
        ],
      },
      {
        product: {
          id: "prod_mulberry_lehenga",
          sellerId: sellerBId,
          categoryId: "cat_wedding",
          subcategoryId: "sub_bridal_lehengas",
          audience: "WOMEN",
          title: "Mulberry Silk Draped Bridal Lehenga",
          slug: "mulberry-silk-draped-bridal-lehenga",
          description: "A monumental 16-kali heirloom lehenga woven in rich Mulberry silk, embellished with real silver marodi embroidery and zardozi micro-pearls.",
          fabricMaterial: "Pure Silk",
          occasion: "Wedding",
          fit: "Flared Bridal Cut",
          careInstructions: "Preserve in archival bridal box. Specialized dry clean only.",
          moderationStatus: ProductModerationStatus.APPROVED,
          brandClaim: "ICM Madhubani Signature",
          images: [
            "/assets/campaigns/campaign-bridal.jpg",
            "/assets/campaigns/campaign-sarees.jpg",
          ],
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        variants: [
          { sku: "JRW-LEHENGA-RUBY-M", colorName: "Royal Ruby", colorHex: "#6B1D2F", sizeName: "Custom Fit (M)", mrp: 42000, price: 34000, availableStock: 2, reservedStock: 0 },
        ],
      },
      {
        product: {
          id: "prod_mojaris",
          sellerId: sellerBId,
          categoryId: "cat_footwear",
          subcategoryId: "sub_mojaris",
          audience: "MEN",
          title: "Handcrafted Zardozi Leather Mojaris",
          slug: "handcrafted-zardozi-leather-mojaris",
          description: "Curved-toe traditional mojaris crafted from vegetable-tanned leather, hand-embroidered with golden bullion thread and padded velvet insole.",
          fabricMaterial: "Pure Leather & Silk",
          occasion: "Festive",
          fit: "Comfort Traditional",
          careInstructions: "Wipe with damp cloth. Store away from moisture.",
          moderationStatus: ProductModerationStatus.APPROVED,
          brandClaim: "Royal Footwear Guild",
          images: [
            "/assets/campaigns/campaign-accessories.jpg",
            "/assets/campaigns/campaign-menswear.jpg",
          ],
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        variants: [
          { sku: "JRW-MOJARI-GOLD-8", colorName: "Antique Gold", colorHex: "#B89758", sizeName: "UK 8", mrp: 4500, price: 3400, availableStock: 7, reservedStock: 0 },
          { sku: "JRW-MOJARI-GOLD-9", colorName: "Antique Gold", colorHex: "#B89758", sizeName: "UK 9", mrp: 4500, price: 3400, availableStock: 6, reservedStock: 0 },
          { sku: "JRW-MOJARI-GOLD-10", colorName: "Antique Gold", colorHex: "#B89758", sizeName: "UK 10", mrp: 4500, price: 3400, availableStock: 5, reservedStock: 0 },
        ],
      },
      {
        product: {
          id: "prod_madhubani_tussar_sari",
          sellerId: sellerCId,
          categoryId: "cat_ethnic",
          subcategoryId: "sub_sarees_tussar",
          audience: "WOMEN",
          title: "Handpainted Madhubani Tussar Silk Saree",
          slug: "handpainted-madhubani-tussar-silk-saree",
          description: "Authentic handspun Bhagalpuri Tussar silk saree adorned with freehand Kohbar and Tree of Life motifs handpainted using natural organic pigments by master Mithila women artisans.",
          fabricMaterial: "Tussar Silk",
          occasion: "Festive",
          fit: "Traditional Draped",
          careInstructions: "Dry clean only. Roll in muslin cloth.",
          moderationStatus: ProductModerationStatus.APPROVED,
          brandClaim: "ICM Mithila Master Guild",
          images: [
            "/images/campaign-hero.jpg",
            "/assets/campaigns/campaign-craft-storytelling.jpg",
          ],
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        variants: [
          { sku: "ICM-TUSSAR-NATURAL-FS", colorName: "Natural Tussar Ecru", colorHex: "#EFE6D8", sizeName: "Free Size", mrp: 19500, price: 15200, availableStock: 5, reservedStock: 0 },
          { sku: "ICM-TUSSAR-MADDER-FS", colorName: "Mithila Madder Red", colorHex: "#8A2127", sizeName: "Free Size", mrp: 19500, price: 15200, availableStock: 3, reservedStock: 0 },
        ],
      },
      {
        product: {
          id: "prod_madhubani_dupatta",
          sellerId: sellerCId,
          categoryId: "cat_accessories",
          subcategoryId: "sub_stoles",
          audience: "WOMEN",
          title: "Mithila Handpainted Pure Silk Stole",
          slug: "mithila-handpainted-pure-silk-stole",
          description: "Handwoven pure silk stole with fine nib-and-bamboo brushwork depicting traditional Matsya (fish) and Kamal (lotus) motifs symbolizing prosperity and auspicious grace.",
          fabricMaterial: "Pure Silk",
          occasion: "Festive",
          fit: "Standard Drape (2.5m)",
          careInstructions: "Dry clean recommended.",
          moderationStatus: ProductModerationStatus.APPROVED,
          brandClaim: "ICM Madhubani Signature",
          images: [
            "/assets/campaigns/campaign-accessories.jpg",
            "/assets/campaigns/campaign-sarees.jpg",
          ],
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        variants: [
          { sku: "ICM-STOLE-OCHRE-FS", colorName: "Royal Ochre", colorHex: "#B8860B", sizeName: "Free Size", mrp: 7500, price: 5800, availableStock: 8, reservedStock: 0 },
        ],
      },
    ];

    const hsnTaxMap: Record<string, { hsn: string; rate: number; category: string }> = {
      prod_katan_sari: { hsn: "5007", rate: 0.05, category: "Handloom Pure Silk Sari" },
      prod_chanderi_angrakha: { hsn: "6204", rate: 0.05, category: "Handcrafted Women's Ensemble" },
      prod_tussar_bandhgala: { hsn: "6203", rate: 0.05, category: "Men's Tailored Royal Jacket" },
      prod_mulberry_lehenga: { hsn: "6204", rate: 0.05, category: "Bridal Heirloom Couture" },
      prod_mojaris: { hsn: "6403", rate: 0.05, category: "Handcrafted Leather Footwear" },
      prod_madhubani_tussar_sari: { hsn: "5007", rate: 0.05, category: "Handpainted Tussar Silk Sari" },
      prod_madhubani_dupatta: { hsn: "6214", rate: 0.05, category: "Handpainted Silk Stole" },
    };

    // Expanded synthetic catalogue is opt-in and only used by the isolated launcher.
    if (process.env.IKIO_MODE === "demo" && process.env.IKIO_EXPANDED_DEMO === "true") {
      const templates = [...curated];
      const now = new Date();
      const sellerIds = [sellerAId, sellerBId, sellerCId];
      for (let n = 1; n <= 22; n++) {
        const id = `seller_demo_${n}`;
        sellerIds.push(id);
        this.sellerProfiles.set(id, {
          id, userId: `user_demo_merchant_${n}`,
          storeName: n === 1 ? "ICM Madhubani" : `Demo Fashion Studio ${n}`,
          storeSlug: n === 1 ? "icm-madhubani" : `demo-fashion-studio-${n}`,
          businessGstin: null, businessPan: null, registeredAddress: "Synthetic demo storefront",
          verificationStatus: VerificationStatus.APPROVED, verifiedAt: now,
          verifiedByUserId: "system_admin", createdAt: now, updatedAt: now,
        });
      }
      for (let n = curated.length; n < 1000; n++) {
        const template = templates[n % templates.length];
        const id = `prod_demo_${n}`;
        curated.push({
          product: {
            ...template.product, id, sellerId: sellerIds[n % sellerIds.length],
            title: `${template.product.title} — Demo Edition ${n}`,
            slug: `demo-edition-${n}`,
            description: "Synthetic demonstration listing. Sample imagery and specifications only.",
            brandClaim: "IKIO Demo Collection", createdAt: now, updatedAt: now,
          },
          variants: template.variants.map((v, i) => ({
            ...v, sku: `DEMO-${n}-${i}`, availableStock: 1 + ((n + i) % 20), reservedStock: 0,
          })),
        });
        const tax = hsnTaxMap[template.product.id];
        if (tax) hsnTaxMap[id] = tax;
      }
    }

    for (const item of curated) {
      const taxInfo = hsnTaxMap[item.product.id] || { hsn: "5007", rate: 0.05, category: "Handloom Heritage Apparel" };
      const primaryPrice = item.variants[0]?.price || 10000;
      const approvedConfig: ApprovedTaxConfig = {
        id: `tax_cfg_${item.product.id}`,
        productId: item.product.id,
        hsnCode: taxInfo.hsn,
        approvedGstRate: taxInfo.rate,
        taxCategory: taxInfo.category,
        effectiveFrom: new Date("2026-01-01"),
        effectiveTo: null,
        approvedByUserId: "system_admin",
        approvedAt: new Date("2026-01-01"),
        decisionReason: "Centrally approved initial artisanal catalog classification.",
        version: 1,
      };

      const enrichedProduct: ProductRecord = {
        ...item.product,
        costPrice: Math.round(primaryPrice * 0.55),
        proposedHsn: taxInfo.hsn,
        proposedGstRate: taxInfo.rate,
        taxCategory: taxInfo.category,
        taxClassificationNotes: "Pit-loom woven textile under HSN classification.",
        taxVerificationStatus: TaxVerificationStatus.APPROVED,
        approvedTaxConfig: approvedConfig,
        shippingMethod: ShippingMethod.PLATFORM_STANDARD,
        sellerDeliveryCharge: 0,
        dispatchLeadDays: 3,
        serviceableRegions: ["ALL_INDIA"],
      };

      this.products.set(enrichedProduct.id, enrichedProduct);
      for (const v of item.variants) {
        const variantId = `var_${v.sku.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
        this.variants.set(variantId, {
          id: variantId,
          productId: item.product.id,
          costPrice: Math.round(v.price * 0.55),
          ...v,
        });
      }
    }
  }

  // ------------------- USER REPOSITORY -------------------
  public async createUser(user: UserRecord): Promise<UserRecord> {
    for (const existing of this.users.values()) {
      if (existing.email.toLowerCase() === user.email.toLowerCase()) {
        throw new Error(`Unique constraint violation: Email '${user.email}' already exists.`);
      }
    }
    this.users.set(user.id, { ...user });
    return user;
  }

  public async findUserById(id: string): Promise<UserRecord | null> {
    const user = this.users.get(id);
    return user ? { ...user } : null;
  }

  public async findUserByEmail(email: string): Promise<UserRecord | null> {
    for (const user of this.users.values()) {
      if (user.email.toLowerCase() === email.toLowerCase()) {
        return { ...user };
      }
    }
    return null;
  }

  private readonly addressesByBuyer = new Map<string,OrderAddress>();
  private readonly productsByBuyer = new Map<string,string[]>();
  readonly videos = new ProductVideos();
  readonly sizeCharts = new SizeCharts();
  async eraseEmptyAccount(buyer:string,id:string,passwordHash:string,audit:SecurityAuditEventRecord){
    const user=this.users.get(buyer);
    if(!user?.isActive||user.role!==UserRole.CUSTOMER||user.isMfaEnabled||user.passwordHash!==passwordHash||
      [...this.orders.values()].some(o=>o.customerId===buyer)||
      [...this.productReviews.values()].some(r=>r.customerId===buyer)||
      [...this.sellerProfiles.values()].some(s=>s.userId===buyer)||
      [...this.staff.values()].some(s=>s.memberId===buyer)||
      !this.inquiries.removeClearedBuyer(buyer,id))return false;
    for(const [key,session] of this.sessions)if(session.userId===buyer)this.sessions.delete(key);
    this.customerProfiles.delete(buyer);
    this.addressesByBuyer.delete(buyer);
    this.productsByBuyer.delete(buyer);
    this.users.delete(buyer);
    this.auditEvents.push({...audit});
    return true;
  }

  readonly inquiries = new BuyerInquiries();
  public async deliveryAddress(userId:string) {
    const address = this.addressesByBuyer.get(userId);
    return address ? {...address} : null;
  }
  public async saveDeliveryAddress(userId:string, address:OrderAddress | null) {
    if(address) this.addressesByBuyer.set(userId,{...address});
    else this.addressesByBuyer.delete(userId);
  }
  public async savedProducts(userId:string) {
    return [...(this.productsByBuyer.get(userId) ?? [])];
  }
  public async changeSavedProduct(userId:string,productId:string,saved:boolean) {
    const ids=new Set(this.productsByBuyer.get(userId));
    if(saved)ids.add(productId);else ids.delete(productId);
    if(ids.size>200)return false;
    this.productsByBuyer.set(userId,[...ids]);
    return true;
  }
  public async replaceSavedProducts(userId:string, ids:string[]) {
    this.productsByBuyer.set(userId,[...ids]);
  }

  public async getCustomerProfileDetails(userId:string):Promise<CustomerProfileDetails>{
    const user=this.users.get(userId);
    if(!user)throw new Error("User not found.");
    const profile=this.customerProfiles.get(userId);
    return {phone:user.phone??null,displayName:profile?.displayName??null,preferences:safePreferences(profile?.preferences)};
  }
  public async updateCustomerProfile(userId:string,updates:CustomerProfilePatch):Promise<CustomerProfileDetails>{
    const user=this.users.get(userId);
    if(!user)throw new Error("User not found.");
    if(updates.phone && [...this.users.values()].some(other=>other.id!==userId&&other.phone===updates.phone))
      throw Object.assign(new Error("That phone is already in use."),{code:"P2002"});
    const old=this.customerProfiles.get(userId);
    const profile={displayName:updates.displayName!==undefined?updates.displayName:old?.displayName??null,preferences:{...safePreferences(old?.preferences),...updates.preferences}};
    this.customerProfiles.set(userId,profile);
    if(updates.phone!==undefined)user.phone=updates.phone;
    user.updatedAt=new Date();
    return this.getCustomerProfileDetails(userId);
  }

  public async updateUserRole(userId: string, role: UserRole): Promise<void> {
    const user = this.users.get(userId);
    if (!user) throw new Error("User not found.");
    user.role = role;
    user.updatedAt = new Date();
  }

  // ------------------- SESSION REPOSITORY -------------------
  public async createSession(session: SessionRecord): Promise<void> {
    this.sessions.set(session.id, { ...session });
  }

  public async findSessionById(id: string): Promise<SessionRecord | null> {
    const session = this.sessions.get(id);
    return session ? { ...session } : null;
  }

  public async revokeSession(id: string): Promise<void> {
    const session = this.sessions.get(id);
    if (session) {
      session.revokedAt = new Date();
    }
  }

  public async revokeAllUserSessions(userId: string): Promise<void> {
    for (const session of this.sessions.values()) {
      if (session.userId === userId) {
        session.revokedAt = new Date();
      }
    }
  }

  // ------------------- SELLER PROFILE REPOSITORY -------------------
  public async createSellerProfile(profile: SellerProfileRecord): Promise<SellerProfileRecord> {
    const saved = { ...profile, storeSlug: profile.storeSlug ?? storeSlugFor(profile.storeName, profile.id) };
    if ([...this.sellerProfiles.values()].some(seller => seller.storeSlug === saved.storeSlug)) {
      throw Object.assign(new Error("Shop address is already in use."), { statusCode: 409 });
    }
    this.sellerProfiles.set(profile.id, saved);
    return saved;
  }

  public async getSellerStorefrontDraft(sellerId: string): Promise<StorefrontDraftRecord | null> {
    const record = this.storefrontDrafts.get(sellerId);
    return record ? copyStorefrontDraft(record) : null;
  }

  public async saveSellerStorefrontDraft(sellerId: string, expectedRevision: number, config: StorefrontDraftConfig): Promise<StorefrontDraftRecord | null> {
    if (!this.sellerProfiles.has(sellerId)) return null;
    const existing = this.storefrontDrafts.get(sellerId);
    if ((existing?.revision ?? 0) !== expectedRevision) return null;
    // No await between compare and write: concurrent requests cannot both win.
    const record = copyStorefrontDraft({ ...config, revision: expectedRevision + 1, updatedAt: new Date().toISOString() });
    this.storefrontDrafts.set(sellerId, record);
    return copyStorefrontDraft(record);
  }

  public async updateSellerDomainRequest(sellerId: string, domain: string | null): Promise<void> {
    const seller = this.sellerProfiles.get(sellerId);
    if (seller) this.sellerProfiles.set(sellerId, { ...seller, requestedStoreDomain: domain, updatedAt: new Date() });
  }

  public async findSellerProfileByStoreSlug(slug: string): Promise<SellerProfileRecord | null> {
    for (const seller of this.sellerProfiles.values()) {
      if ((seller.storeSlug ?? storeSlugFor(seller.storeName, seller.id)) === slug) return { ...seller };
    }
    return null;
  }

  public async findSellerProfileById(id: string): Promise<SellerProfileRecord | null> {
    const profile = this.sellerProfiles.get(id);
    return profile ? { ...profile } : null;
  }

  public async findSellerProfileByUserId(userId: string): Promise<SellerProfileRecord | null> {
    for (const profile of this.sellerProfiles.values()) {
      if (profile.userId === userId) {
        return { ...profile };
      }
    }
    return null;
  }

  public async listAllSellers(): Promise<SellerProfileRecord[]> {
    return Array.from(this.sellerProfiles.values());
  }

  public async updateSellerStatus(
    sellerId: string,
    status: VerificationStatus,
    reviewerId: string,
    reason?: string
  ): Promise<void> {
    const profile = this.sellerProfiles.get(sellerId);
    if (!profile) throw new Error("Seller profile not found.");
    profile.verificationStatus = status;
    profile.verifiedByUserId = reviewerId;
    profile.verifiedAt = new Date();
    profile.rejectionReason = reason || null;
    profile.updatedAt = new Date();

    const user = this.users.get(profile.userId);
    if (user?.role === UserRole.SELLER_APPLICANT && status === VerificationStatus.APPROVED) {
      user.role = UserRole.APPROVED_SELLER;
      user.updatedAt = new Date();
    } else if (user?.role === UserRole.APPROVED_SELLER && status !== VerificationStatus.APPROVED) {
      user.role = UserRole.SELLER_APPLICANT;
      user.updatedAt = new Date();
      await this.revokeAllUserSessions(user.id);
    }
  }

  // ------------------- SELLER DOCUMENT REPOSITORY -------------------
  public async createSellerDocument(doc: SellerDocumentRecord): Promise<SellerDocumentRecord> {
    this.sellerDocuments.set(doc.id, { ...doc });
    return doc;
  }

  public async findSellerDocumentById(id: string): Promise<SellerDocumentRecord | null> {
    const doc = this.sellerDocuments.get(id);
    return doc ? { ...doc } : null;
  }

  public async findSellerDocumentByStorageKey(storageKey: string): Promise<SellerDocumentRecord | null> {
    for (const doc of this.sellerDocuments.values()) {
      if (doc.privateStorageKey === storageKey) return { ...doc };
    }
    return null;
  }

  public async listSellerDocuments(sellerId: string): Promise<SellerDocumentRecord[]> {
    const results: SellerDocumentRecord[] = [];
    for (const doc of this.sellerDocuments.values()) {
      if (doc.sellerId === sellerId) {
        results.push({ ...doc });
      }
    }
    return results;
  }

  // ------------------- CATEGORIES -------------------
  public async listCategories(includeInactive = false): Promise<CategoryRecord[]> {
    const counts = await this.getCategoryProductCounts();
    return Array.from(this.categories.values())
      .filter((c) => includeInactive || c.isActive !== false)
      .map((c) => ({
        ...c,
        productCount: counts[c.id] || 0,
      }))
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }

  public async getCategoryProductCounts(): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const cat of this.categories.values()) {
      counts[cat.id] = 0;
    }

    for (const prod of this.products.values()) {
      if (!this.isProductPublished(prod) || !listedForChannel(prod)) continue;
      const prodVariants = this.findVariantsByProductId(prod.id);
      const totalStock = prodVariants.reduce((sum, v) => sum + v.availableStock, 0);
      if (totalStock <= 0) continue;

      if (counts[prod.categoryId] !== undefined) {
        counts[prod.categoryId]++;
      }
    }

    return counts;
  }

  public async findCategoryById(id: string): Promise<CategoryRecord | null> {
    return this.categories.get(id) || null;
  }

  public async findCategoryBySlug(slug: string): Promise<CategoryRecord | null> {
    for (const cat of this.categories.values()) {
      if (cat.slug === slug) return { ...cat };
    }
    return null;
  }

  public async addCategory(cat: CategoryRecord): Promise<CategoryRecord> {
    if (this.categories.has(cat.id)) {
      throw new Error(`Category ID '${cat.id}' already exists.`);
    }
    for (const existing of this.categories.values()) {
      if (existing.slug.toLowerCase() === cat.slug.toLowerCase()) {
        throw new Error(`Category slug '${cat.slug}' already exists.`);
      }
    }
    const record: CategoryRecord = {
      ...cat,
      isActive: cat.isActive !== undefined ? cat.isActive : true,
      showOnHomepage: cat.showOnHomepage !== undefined ? cat.showOnHomepage : true,
      subcategories: cat.subcategories || [],
    };
    this.categories.set(record.id, record);
    return record;
  }

  public async updateCategory(id: string, updates: Partial<CategoryRecord>): Promise<CategoryRecord> {
    const cat = this.categories.get(id);
    if (!cat) throw new Error("Category not found.");
    const updated: CategoryRecord = {
      ...cat,
      ...updates,
      id: cat.id, // Immutable ID
    };
    this.categories.set(id, updated);
    return updated;
  }

  public async toggleCategoryActive(id: string, isActive: boolean): Promise<CategoryRecord> {
    const cat = this.categories.get(id);
    if (!cat) throw new Error("Category not found.");
    cat.isActive = isActive;
    return cat;
  }

  // ------------------- PRODUCTS & VARIANTS -------------------
  public async createProduct(
    product: ProductRecord,
    variants: Omit<ProductVariantRecord, "id" | "productId">[]
  ): Promise<{ product: ProductRecord; variants: ProductVariantRecord[] }> {
    for (const v of variants) validateVariantFinancialInputs(v);
    resolveVariantEditTargets(variants.map(v => ({ sku: v.sku })), []);
    for (const v of variants) {
      for (const existing of this.variants.values()) {
        if (existing.sku.toLowerCase() === v.sku.toLowerCase()) {
          throw new Error("SKU constraint violation: SKU is already in use.");
        }
      }
    }

    // Syntactic HSN validation (format + chapter)
    if (product.proposedHsn) {
      const hsnVal = validateHsnSyntax(product.proposedHsn);
      if (!hsnVal.valid) {
        throw new Error(`Invalid HSN code '${product.proposedHsn}': ${hsnVal.reason}`);
      }
    }

    // Validate proposed GST rate if provided
    if (typeof product.proposedGstRate === "number") {
      if (!PERMITTED_GST_RATES.includes(product.proposedGstRate as any)) {
        throw new Error(`Invalid GST rate '${product.proposedGstRate}': Permitted rates are 0%, 5%, 12%, 18%, 28%.`);
      }
    }

    // Ensure taxVerificationStatus defaults to PENDING_REVIEW if not set
    if (!product.taxVerificationStatus) {
      product.taxVerificationStatus = TaxVerificationStatus.PENDING_REVIEW;
    }

    // Ensure shipping defaults
    if (!product.shippingMethod) {
      product.shippingMethod = ShippingMethod.PLATFORM_STANDARD;
    }
    if (product.sellerDeliveryCharge === undefined) {
      product.sellerDeliveryCharge = 0;
    }
    if (!product.dispatchLeadDays) {
      product.dispatchLeadDays = 3;
    }
    if (!product.serviceableRegions || product.serviceableRegions.length === 0) {
      product.serviceableRegions = ["ALL_INDIA"];
    }

    this.products.set(product.id, { ...product });
    const createdVariants: ProductVariantRecord[] = [];

    for (const v of variants) {
      const variantRecord: ProductVariantRecord = {
        ...v,
        id: crypto.randomUUID(),
        productId: product.id,
      };
      this.variants.set(variantRecord.id, variantRecord);
      createdVariants.push(variantRecord);
    }

    return { product, variants: createdVariants };
  }

  public async updateProductChannels(
    productId: string, sellerId: string, marketplaceListed: boolean, requestedStore?: boolean
  ): Promise<{ marketplaceListed: boolean; storeListed: boolean } | null> {
    const product = this.products.get(productId);
    if (!product || product.sellerId !== sellerId) return null;
    const storeListed = requestedStore ?? (product.storeListed !== false);
    if (!marketplaceListed && !storeListed) return null;
    this.products.set(productId, { ...product, marketplaceListed, storeListed, updatedAt: new Date() });
    return { marketplaceListed, storeListed };
  }

  public async updateProduct(
    productId: string,
    updates: Partial<ProductRecord>,
    variantsUpdates?: { id?: string; sku: string; price: number; mrp?: number; costPrice?: number | null; availableStock: number; expectedAvailableStock?: number; colorName?: string; colorHex?: string; sizeName?: string }[]
  ): Promise<{ product: ProductRecord; variants: ProductVariantRecord[] }> {
    const existing = this.products.get(productId);
    if (!existing) {
      throw new Error(`Product '${productId}' not found.`);
    }

    // Syntactic HSN validation if updated
    if (updates.proposedHsn !== undefined && updates.proposedHsn !== null) {
      const hsnVal = validateHsnSyntax(updates.proposedHsn);
      if (!hsnVal.valid) {
        throw new Error(`Invalid HSN code '${updates.proposedHsn}': ${hsnVal.reason}`);
      }
    }

    // Validate proposed GST rate if updated
    if (typeof updates.proposedGstRate === "number") {
      if (!PERMITTED_GST_RATES.includes(updates.proposedGstRate as any)) {
        throw new Error(`Invalid GST rate '${updates.proposedGstRate}': Permitted rates are 0%, 5%, 12%, 18%, 28%.`);
      }
    }

    // Validate shipping fields
    if (updates.sellerDeliveryCharge !== undefined && (typeof updates.sellerDeliveryCharge !== "number" || updates.sellerDeliveryCharge < 0)) {
      throw new Error("Invalid seller delivery charge: Must be a non-negative number.");
    }
    if (updates.dispatchLeadDays !== undefined && (typeof updates.dispatchLeadDays !== "number" || updates.dispatchLeadDays < 1 || updates.dispatchLeadDays > 30)) {
      throw new Error("Invalid dispatch preparation time: Must be between 1 and 30 days.");
    }

    // Explicit field-presence and material change detection for tax reapproval
    let materialTaxAttributesChanged = false;

    // Check material product-level attributes
    if (updates.proposedHsn !== undefined && updates.proposedHsn !== existing.proposedHsn) {
      materialTaxAttributesChanged = true;
    }
    if (updates.proposedGstRate !== undefined && updates.proposedGstRate !== existing.proposedGstRate) {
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

    // Validate the entire batch and resolve only variants owned by this product
    // before changing any row. New variants get server-generated identities.
    if (Array.isArray(variantsUpdates)) {
      for (const v of variantsUpdates) validateVariantFinancialInputs(v);
      const targets = resolveVariantEditTargets(variantsUpdates, this.findVariantsByProductId(productId));
      const staged = variantsUpdates.map((v, index): ProductVariantRecord => {
        const previous = targets[index];
        if (previous) {
          if (v.expectedAvailableStock !== undefined && previous.availableStock !== v.expectedAvailableStock) {
            throw new OrderStateError("Stock changed since this listing was loaded. Refresh and retry.");
          }
          validateVariantFinancialInputs({ ...v, mrp: v.mrp ?? previous.mrp });
          if (v.price !== previous.price) materialTaxAttributesChanged = true;
          return { ...previous, price: v.price, mrp: v.mrp ?? previous.mrp,
            costPrice: v.costPrice !== undefined ? v.costPrice : previous.costPrice,
            availableStock: v.availableStock, colorName: v.colorName || previous.colorName,
            colorHex: v.colorHex || previous.colorHex, sizeName: v.sizeName || previous.sizeName };
        }
        if ([...this.variants.values()].some(row => row.sku.toLowerCase() === v.sku.toLowerCase())) {
          throw new Error("SKU constraint violation: SKU is already in use.");
        }
        materialTaxAttributesChanged = true;
        return { id: crypto.randomUUID(), productId, sku: v.sku, price: v.price, mrp: v.mrp ?? v.price,
          costPrice: v.costPrice ?? null, availableStock: v.availableStock, reservedStock: 0,
          colorName: v.colorName || "Classic", colorHex: v.colorHex || "#000000", sizeName: v.sizeName || "Free Size" };
      });
      for (const variant of staged) this.variants.set(variant.id, variant);
    }

    let newTaxStatus = existing.taxVerificationStatus;
    let newApprovedTaxConfig = existing.approvedTaxConfig;

    // If material fields changed on an already-approved product, invalidate approval
    if (materialTaxAttributesChanged && existing.taxVerificationStatus === TaxVerificationStatus.APPROVED) {
      newTaxStatus = TaxVerificationStatus.PENDING_REVIEW;
      newApprovedTaxConfig = null;
    }

    const updatedProduct: ProductRecord = {
      ...existing,
      ...updates,
      taxVerificationStatus: newTaxStatus,
      approvedTaxConfig: newApprovedTaxConfig,
      updatedAt: new Date(),
    };

    this.products.set(productId, updatedProduct);

    const currentVariants = this.findVariantsByProductId(productId);
    return { product: updatedProduct, variants: currentVariants };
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
    const product = this.products.get(productId);
    if (!product) {
      throw new Error(`Product '${productId}' not found.`);
    }

    if (decision.status === TaxVerificationStatus.APPROVED) {
      const rate = decision.approvedGstRate ?? product.proposedGstRate;
      if (typeof rate !== "number" || !PERMITTED_GST_RATES.includes(rate as any)) {
        throw new Error(`Cannot approve tax configuration: Invalid GST rate '${rate}'. Permitted rates are 0%, 5%, 12%, 18%, 28%.`);
      }

      const version = (product.approvedTaxConfig?.version || 0) + 1;
      const approvedConfig: ApprovedTaxConfig = {
        id: crypto.randomUUID(),
        productId: product.id,
        hsnCode: product.proposedHsn || "5007",
        approvedGstRate: rate,
        taxCategory: product.taxCategory || "Handloom Apparel",
        effectiveFrom: decision.effectiveFrom || new Date(),
        effectiveTo: decision.effectiveTo || null,
        approvedByUserId: decision.adminUserId,
        approvedAt: new Date(),
        decisionReason: decision.reason || "Approved by Super Admin",
        reviewNotes: decision.reviewNotes,
        version,
      };

      product.approvedTaxConfig = approvedConfig;
      product.taxVerificationStatus = TaxVerificationStatus.APPROVED;
      product.taxRejectionReason = null;
      product.taxRequestedChanges = null;
    } else if (decision.status === TaxVerificationStatus.REJECTED) {
      product.taxVerificationStatus = TaxVerificationStatus.REJECTED;
      product.taxRejectionReason = decision.reason || "Tax configuration rejected.";
    } else if (decision.status === TaxVerificationStatus.CHANGES_REQUESTED) {
      product.taxVerificationStatus = TaxVerificationStatus.CHANGES_REQUESTED;
      product.taxRequestedChanges = decision.reason || "Additional tax details requested.";
    } else if (decision.status === TaxVerificationStatus.REVERIFICATION_REQUIRED) {
      product.taxVerificationStatus = TaxVerificationStatus.REVERIFICATION_REQUIRED;
    } else if (decision.status === TaxVerificationStatus.TEMPORARILY_RESTRICTED) {
      product.taxVerificationStatus = TaxVerificationStatus.TEMPORARILY_RESTRICTED;
    }

    product.updatedAt = new Date();
    this.products.set(productId, product);
    return { ...product };
  }

  public async listTaxProposals(filter?: { status?: TaxVerificationStatus }): Promise<{ product: ProductRecord; seller: SellerProfileRecord }[]> {
    const list: { product: ProductRecord; seller: SellerProfileRecord }[] = [];
    for (const prod of this.products.values()) {
      if (filter?.status && prod.taxVerificationStatus !== filter.status) {
        continue;
      }
      const seller = this.sellerProfiles.get(prod.sellerId);
      if (seller) {
        list.push({ product: { ...prod }, seller: { ...seller } });
      }
    }
    return list;
  }

  public updatePolicyConfig(newConfig: Partial<MarketplacePolicyConfig>): MarketplacePolicyConfig {
    if (newConfig.gstRate !== undefined) {
      if (typeof newConfig.gstRate !== "number" || newConfig.gstRate < 0) {
        throw new Error("Invalid gstRate: Must be a non-negative number.");
      }
      this.policyConfig.gstRate = newConfig.gstRate;
    }
    if (newConfig.freeShippingThreshold !== undefined) {
      if (typeof newConfig.freeShippingThreshold !== "number" || newConfig.freeShippingThreshold < 0) {
        throw new Error("Invalid freeShippingThreshold: Must be a non-negative number.");
      }
      this.policyConfig.freeShippingThreshold = newConfig.freeShippingThreshold;
    }
    if (newConfig.standardShippingFee !== undefined) {
      if (typeof newConfig.standardShippingFee !== "number" || newConfig.standardShippingFee < 0) {
        throw new Error("Invalid standardShippingFee: Must be a non-negative number.");
      }
      this.policyConfig.standardShippingFee = newConfig.standardShippingFee;
    }
    if (newConfig.standardCommissionRate !== undefined) {
      if (typeof newConfig.standardCommissionRate !== "number" || newConfig.standardCommissionRate < 0 || newConfig.standardCommissionRate > 1) {
        throw new Error("Invalid standardCommissionRate: Must be between 0 and 1.");
      }
      this.policyConfig.standardCommissionRate = newConfig.standardCommissionRate;
    }
    return { ...this.policyConfig };
  }

  public async findProductById(id: string): Promise<ProductRecord | null> {
    const prod = this.products.get(id);
    return prod ? { ...prod } : null;
  }

  public async findProductBySlug(slug: string): Promise<{ product: ProductRecord; variants: ProductVariantRecord[] } | null> {
    for (const prod of this.products.values()) {
      if (prod.slug === slug && this.isProductPublished(prod)) {
        const productVariants = this.findVariantsByProductId(prod.id);
        return { product: { ...prod }, variants: productVariants };
      }
    }
    return null;
  }

  public findVariantsByProductId(productId: string): ProductVariantRecord[] {
    const results: ProductVariantRecord[] = [];
    for (const v of this.variants.values()) {
      if (v.productId === productId) {
        results.push({ ...v });
      }
    }
    return results;
  }

  public async findVariantById(variantId: string): Promise<ProductVariantRecord | null> {
    const v = this.variants.get(variantId);
    return v ? { ...v } : null;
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
    const list: { product: ProductRecord; variants: ProductVariantRecord[]; sellerStoreName: string }[] = [];

    const terms = filter?.searchQuery ? queryWords(filter.searchQuery) : undefined;
    for (const prod of this.products.values()) {
      if (!this.isProductPublished(prod) || !listedForChannel(prod, filter?.storefrontSellerId)) continue;

      if (filter?.categoryId) {
        let catMatches = prod.categoryId === filter.categoryId;
        if (!catMatches) {
          const cat = this.categories.get(prod.categoryId);
          if (cat && (cat.slug === filter.categoryId || cat.id === filter.categoryId)) {
            catMatches = true;
          }
        }
        if (!catMatches) continue;
      }
      if (filter?.subcategoryId) {
        let subMatches = prod.subcategoryId === filter.subcategoryId;
        if (!subMatches && prod.subcategoryId) {
          for (const cat of this.categories.values()) {
            const sub = (cat.subcategories || []).find((s) => s.id === prod.subcategoryId);
            if (sub && (sub.slug === filter.subcategoryId || sub.id === filter.subcategoryId)) {
              subMatches = true;
              break;
            }
          }
        }
        if (!subMatches) continue;
      }
      if (filter?.audience && prod.audience && prod.audience.toLowerCase() !== filter.audience.toLowerCase()) continue;
      if (filter?.sellerId && prod.sellerId !== filter.sellerId) continue;
      if (filter?.occasion && prod.occasion.toLowerCase() !== filter.occasion.toLowerCase()) continue;
      if (filter?.fabric && prod.fabricMaterial.toLowerCase() !== filter.fabric.toLowerCase()) continue;

      const prodVariants = this.findVariantsByProductId(prod.id);
      if (prodVariants.length === 0) continue;

      if (!availableVariants(prodVariants,filter).length) continue;
      const sellerStoreName = this.sellerProfiles.get(prod.sellerId)?.storeName || "Unknown seller";
      if (terms && !matchesCatalogue(terms,candidateFor(prod,sellerStoreName))) continue;

      list.push({ product: { ...prod }, variants: prodVariants, sellerStoreName });
    }

    return sortCatalogue(list,filter);
  }

  public async listSellerProducts(sellerId: string): Promise<{ product: ProductRecord; variants: ProductVariantRecord[] }[]> {
    const list: { product: ProductRecord; variants: ProductVariantRecord[] }[] = [];
    for (const prod of this.products.values()) {
      if (prod.sellerId === sellerId) {
        list.push({ product: { ...prod }, variants: this.findVariantsByProductId(prod.id) });
      }
    }
    return list;
  }

  public async listModerationQueue(): Promise<{ product: ProductRecord; variants: ProductVariantRecord[]; sellerStoreName: string }[]> {
    const list: { product: ProductRecord; variants: ProductVariantRecord[]; sellerStoreName: string }[] = [];
    for (const prod of this.products.values()) {
      if (prod.moderationStatus === ProductModerationStatus.SUBMITTED || prod.moderationStatus === ProductModerationStatus.UNDER_REVIEW) {
        const seller = this.sellerProfiles.get(prod.sellerId);
        list.push({
          product: { ...prod },
          variants: this.findVariantsByProductId(prod.id),
          sellerStoreName: seller?.storeName || "Unknown Seller",
        });
      }
    }
    return list;
  }

  public async updateProductModerationStatus(
    productId: string,
    status: ProductModerationStatus,
    reason?: string
  ): Promise<void> {
    const prod = this.products.get(productId);
    if (!prod) throw new Error("Product not found.");
    prod.moderationStatus = status;
    prod.rejectionReason = reason || null;
    prod.updatedAt = new Date();
  }

  public async updateVariantStock(variantId: string, availableStock: number, expectedAvailableStock?: number): Promise<void> {
    validateAvailableStock(availableStock);
    const v = this.variants.get(variantId);
    if (!v) throw new Error("Variant not found.");
    if (expectedAvailableStock !== undefined && v.availableStock !== expectedAvailableStock) {
      throw new OrderStateError("Stock changed since this listing was loaded. Refresh and retry.");
    }
    v.availableStock = availableStock;
  }

  public async updateProductActiveStatus(productId: string, isActive: boolean): Promise<void> {
    const prod = this.products.get(productId);
    if (!prod) throw new Error("Product not found.");
    prod.isActive = isActive;
    prod.updatedAt = new Date();
  }

  // ------------------- CART REPRICING ENGINE -------------------
  public async repriceCart(rawItems: { variantId: string; quantity: number }[], storefrontSellerId?: string, waiveDelivery=false): Promise<RepricedCart> {
    if(waiveDelivery)return this.deliveryQuote(rawItems,storefrontSellerId);
    return this.priceCart(rawItems, storefrontSellerId);
  }

  private isProductPublished(product: ProductRecord): boolean {
    return product.moderationStatus === ProductModerationStatus.APPROVED && product.isActive &&
      this.sellerProfiles.get(product.sellerId)?.verificationStatus === VerificationStatus.APPROVED &&
      this.categories.get(product.categoryId)?.isActive !== false;
  }

  private deliveryQuote(rawItems:{variantId:string;quantity:number}[],storefrontSellerId?:string) {
    const normal=this.priceCart(rawItems,storefrontSellerId);
    const discounted=this.priceCart(rawItems,storefrontSellerId,true);
    return {...discounted,shippingSaved:Math.round((normal.shippingFee-discounted.shippingFee)*100)/100};
  }

  private priceCart(rawItems: { variantId: string; quantity: number }[], storefrontSellerId?: string, waivePlatform=false): RepricedCart {
    const repricedItems: RepricedCartItem[] = [];
    const validationErrors: string[] = [];
    let subtotal = 0;
    let totalTaxAmount = 0;

    const quantities = new Map<string, number>();
    for (const item of rawItems) {
      if (!item || typeof item.variantId !== "string" || !item.variantId.trim() ||
        !Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
        validationErrors.push("Each item requires a variant and a positive whole quantity.");
        continue;
      }
      const quantity = (quantities.get(item.variantId) ?? 0) + item.quantity;
      if (!Number.isSafeInteger(quantity)) {
        validationErrors.push("The requested quantity is too large.");
        continue;
      }
      quantities.set(item.variantId, quantity);
    }

    for (const [variantId, quantity] of quantities) {
      const item = { variantId, quantity };
      const variant = this.variants.get(item.variantId);
      if (!variant) {
        validationErrors.push(`Item variant ID '${item.variantId}' is no longer available.`);
        continue;
      }

      const product = this.products.get(variant.productId);
      if (!product || !this.isProductPublished(product) || !listedForChannel(product, storefrontSellerId)) {
        validationErrors.push(`Product '${product?.title || item.variantId}' is currently unavailable.`);
        continue;
      }

      // Authoritative Tax Configuration Check
      if (
        product.taxVerificationStatus !== TaxVerificationStatus.APPROVED ||
        !product.approvedTaxConfig
      ) {
        validationErrors.push(
          `Product '${product.title}' has no approved active tax configuration and is temporarily restricted from checkout.`
        );
      } else if (
        product.approvedTaxConfig.effectiveFrom &&
        new Date() < new Date(product.approvedTaxConfig.effectiveFrom)
      ) {
        validationErrors.push(
          `Tax configuration for '${product.title}' is not yet effective (starts ${new Date(product.approvedTaxConfig.effectiveFrom).toISOString().split('T')[0]}). Checkout is restricted.`
        );
      } else if (
        product.approvedTaxConfig.effectiveTo &&
        new Date() > new Date(product.approvedTaxConfig.effectiveTo)
      ) {
        validationErrors.push(
          `Tax configuration for '${product.title}' has expired. Administrator review required.`
        );
      }

      const seller = this.sellerProfiles.get(product.sellerId);
      const isStockSufficient = variant.availableStock >= item.quantity;

      if (!isStockSufficient) {
        validationErrors.push(`Only ${variant.availableStock} units remaining for '${product.title}' (${variant.sizeName}).`);
      }

      const lineTotal = variant.price * item.quantity;
      subtotal += lineTotal;

      // Authoritative Item Tax Calculation
      const appliedTaxRate = product.approvedTaxConfig ? product.approvedTaxConfig.approvedGstRate : 0;
      const itemTaxAmount = Math.round(lineTotal * appliedTaxRate);
      totalTaxAmount += itemTaxAmount;

      const shippingMethod = product.shippingMethod || ShippingMethod.PLATFORM_STANDARD;
      const sellerDeliveryCharge = product.sellerDeliveryCharge || 0;

      repricedItems.push({
        variantId: variant.id,
        productId: product.id,
        productTitle: product.title,
        sellerId: product.sellerId,
        sellerStoreName: seller?.storeName || "Boutique Atelier",
        colorName: variant.colorName,
        sizeName: variant.sizeName,
        sku: variant.sku,
        unitPrice: variant.price, // Canonical DB price
        quantity: item.quantity,
        lineTotal,
        inStock: isStockSufficient,
        availableStock: variant.availableStock,
        imageUrl: product.images?.[0] || undefined,
        hsnCode: product.approvedTaxConfig?.hsnCode || product.proposedHsn || undefined,
        appliedGstRate: appliedTaxRate,
        itemTaxAmount,
        shippingMethod,
        sellerDeliveryCharge,
      });
    }

    const shippingFee = [...this.allocateShipping(repricedItems,waivePlatform).values()]
      .reduce((sum, fee) => sum + fee.managedPaise + fee.platformPaise, 0) / 100;
    const totalAmount = subtotal + totalTaxAmount + shippingFee;

    return {
      items: repricedItems,
      subtotal,
      taxAmount: totalTaxAmount,
      shippingFee,
      totalAmount,
      currency: "INR",
      isValidForCheckout: validationErrors.length === 0 && repricedItems.length > 0,
      validationErrors,
    };
  }

  private allocateShipping(items: RepricedCartItem[],waivePlatform=false) {
    const fees = new Map<string, { managedPaise: number; platformPaise: number }>();
    const platformSellers = new Set<string>();
    let platformSubtotal = 0;
    for (const item of items) {
      const seller = fees.get(item.sellerId) ?? { managedPaise: 0, platformPaise: 0 };
      if (item.shippingMethod === ShippingMethod.SELLER_MANAGED) {
        seller.managedPaise = Math.max(seller.managedPaise, Math.round((item.sellerDeliveryCharge ?? 0) * 100));
      } else {
        platformSellers.add(item.sellerId);
        platformSubtotal += item.lineTotal;
      }
      fees.set(item.sellerId, seller);
    }
    if (!waivePlatform && platformSellers.size && platformSubtotal < this.policyConfig.freeShippingThreshold) {
      const platformPaise = Math.round(this.policyConfig.standardShippingFee * 100);
      const base = Math.floor(platformPaise / platformSellers.size);
      let remainder = platformPaise % platformSellers.size;
      for (const sellerId of platformSellers) {
        fees.get(sellerId)!.platformPaise = base + (remainder-- > 0 ? 1 : 0);
      }
    }
    return fees;
  }

  // ------------------- CHECKOUT & ORDER SPLITTING -------------------
  public async createCustomerOrder(
    customerId: string,
    customerEmail: string,
    rawItems: { variantId: string; quantity: number }[],
    shippingAddress: OrderAddress,
    initialPaymentStatus: OrderPaymentStatus = OrderPaymentStatus.PAID,
    options?: OrderCreationOptions
  ): Promise<CustomerOrderRecord> {
    const replayKey = options?.idempotencyKey && JSON.stringify([customerId, options.idempotencyKey]);
    const replay = replayKey && this.checkoutKeys.get(replayKey);
    if (replay) return replay;
    // Reprice against the inventory and approved catalogue.
    const waived=!!options?.shippingOffer || (options?.demoShippingCoupon===true && options.paymentMethod==="DEMO");
    const repriced = this.priceCart(rawItems, options?.storefrontSellerId,waived);
    if (!repriced.isValidForCheckout) {
      throw new Error(`Checkout failed: ${repriced.validationErrors.join(" ")}`);
    }

    const parentOrderId = crypto.randomUUID();
    const orderNumber = `VA-${parentOrderId.replaceAll("-", "").slice(0, 16).toUpperCase()}`;

    // Split the order by seller.
    const sellerGroups = new Map<string, RepricedCartItem[]>();
    for (const item of repriced.items) {
      const list = sellerGroups.get(item.sellerId) || [];
      list.push(item);
      sellerGroups.set(item.sellerId, list);
    }

    const shippingBySeller = this.allocateShipping(repriced.items,waived);
    const subOrdersList: FulfilmentSubOrderRecord[] = [];
    const ledgerEntries: SettlementLedgerRecord[] = [];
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

      const orderItems: OrderItemRecord[] = items.map((it) => ({
        id: crypto.randomUUID(),
        subOrderId,
        variantId: it.variantId,
        productName: it.productTitle,
        color: it.colorName,
        size: it.sizeName,
        sku: it.sku,
        unitPrice: it.unitPrice,
        quantity: it.quantity,
        lineTotal: it.lineTotal,
        hsnCode: it.hsnCode,
        gstRate: it.appliedGstRate,
        taxAmount: it.itemTaxAmount,
      }));

      const seller = this.sellerProfiles.get(sellerId);

      const subOrder: FulfilmentSubOrderRecord = {
        id: subOrderId,
        parentOrderId,
        sellerId,
        sellerStoreName: seller?.storeName || "Atelier Merchant",
        subOrderNumber,
        subtotal,
        taxAmount: subOrderTax,
        shippingFee: subOrderShipping,
        commissionRate,
        commissionAmount,
        netSellerAmount,
        status: FulfilmentStatus.PLACED,
        carrierName: null,
        trackingNumber: null,
        items: orderItems,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      subOrdersList.push(subOrder);

      // Record accrual in seller settlement ledger only if payment is confirmed
      if (initialPaymentStatus === OrderPaymentStatus.PAID) {
        ledgerEntries.push({
          id: crypto.randomUUID(),
          sellerId,
          subOrderId,
          entryType: LedgerEntryType.SALE_CREDIT,
          amount: netSellerAmount,
          balanceAfter: this.calculateSellerBalance(sellerId) + netSellerAmount,
          referenceNote: `Net settlement for order ${subOrderNumber} (Subtotal ₹${subtotal} - ${commissionRate * 100}% commission ₹${commissionAmount})`,
          status: LedgerStatus.ACCRUED,
          createdAt: new Date(),
        });
      }
    }

    const customerOrder: CustomerOrderRecord = {
      ...(options?.shippingOffer?{shippingOffer:options.shippingOffer}:waived?{demoShippingCoupon:true}:{}),
      id: parentOrderId,
      storeSellerId: options?.storefrontSellerId ?? null,
      customerId,
      customerEmail,
      orderNumber,
      totalAmount: repriced.totalAmount,
      taxAmount: repriced.taxAmount,
      shippingFee: repriced.shippingFee,
      paymentStatus: initialPaymentStatus,
      shippingAddress,
      subOrders: subOrdersList,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Apply the validated sale and its inventory updates without yielding.
    for (const item of repriced.items) {
      const v = this.variants.get(item.variantId)!;
      v.availableStock -= item.quantity;
      if (initialPaymentStatus === OrderPaymentStatus.PENDING) {
        v.reservedStock += item.quantity;
      }
    }

    for (const subOrder of subOrdersList) this.subOrders.set(subOrder.id, subOrder);
    for (const entry of ledgerEntries) this.appendLedgerEntry(entry);
    this.orders.set(parentOrderId, customerOrder);
    if (replayKey) this.checkoutKeys.set(replayKey, customerOrder);
    this.orderPaymentMethods.set(parentOrderId, options?.paymentMethod || (initialPaymentStatus === OrderPaymentStatus.PENDING ? "PAYTM" : "DIRECT"));
    return customerOrder;
  }

  public async confirmOrderPayment(
    orderIdOrNumber: string,
    transactionRef: string,
    provider: string = "paytm",
    paymentDetails?: any
  ): Promise<{ order: CustomerOrderRecord; isDuplicate: boolean }> {
    let order = this.orders.get(orderIdOrNumber);
    if (!order) {
      for (const o of this.orders.values()) {
        if (o.orderNumber === orderIdOrNumber) {
          order = o;
          break;
        }
      }
    }

    if (!order) {
      throw new Error(`Order not found for reference: ${orderIdOrNumber}`);
    }

    // Idempotent duplicate protection
    if (order.paymentStatus === OrderPaymentStatus.PAID) {
      return { order: { ...order }, isDuplicate: true };
    }

    if (order.paymentStatus !== OrderPaymentStatus.PENDING) {
      throw new OrderStateError("Only a pending order can be confirmed. Review the transaction before retrying.");
    }

    order.paymentStatus = OrderPaymentStatus.PAID;
    order.updatedAt = new Date();

    // 1. Commit inventory (release reserved hold)
    for (const sub of order.subOrders) {
      for (const item of sub.items) {
        const v = this.variants.get(item.variantId);
        if (v && v.reservedStock >= item.quantity) {
          v.reservedStock -= item.quantity;
        }
      }
    }

    // 2. Accrue seller settlements
    for (const sub of order.subOrders) {
      this.appendLedgerEntry({
        id: crypto.randomUUID(),
        sellerId: sub.sellerId,
        subOrderId: sub.id,
        entryType: LedgerEntryType.SALE_CREDIT,
        amount: sub.netSellerAmount,
        balanceAfter: this.calculateSellerBalance(sub.sellerId) + sub.netSellerAmount,
        referenceNote: `Net settlement for verified order ${sub.subOrderNumber} (Subtotal ₹${sub.subtotal} - ${sub.commissionRate * 100}% commission ₹${sub.commissionAmount})`,
        status: LedgerStatus.ACCRUED,
        createdAt: new Date(),
      });
    }

    // 3. Record verified payment transaction
    const txnRecord: PaymentTransactionRecord = {
      id: crypto.randomUUID(),
      orderId: order.id,
      paymentProvider: provider,
      transactionReference: transactionRef,
      amount: order.totalAmount,
      currency: "INR",
      status: OrderPaymentStatus.PAID,
      webhookSignature: paymentDetails?.signature || null,
      isReconciled: true,
      createdAt: new Date(),
    };
    this.paymentTransactions.set(txnRecord.id, txnRecord);

    this.orders.set(order.id, order);
    return { order: { ...order }, isDuplicate: false };
  }

  public async failOrderPayment(
    orderIdOrNumber: string,
    reason: string
  ): Promise<CustomerOrderRecord> {
    let order = this.orders.get(orderIdOrNumber);
    if (!order) {
      for (const o of this.orders.values()) {
        if (o.orderNumber === orderIdOrNumber) {
          order = o;
          break;
        }
      }
    }

    if (!order) {
      throw new Error(`Order not found for reference: ${orderIdOrNumber}`);
    }

    if (order.paymentStatus !== OrderPaymentStatus.PENDING) {
      return { ...order };
    }

    order.paymentStatus = OrderPaymentStatus.FAILED;
    order.updatedAt = new Date();

    // Release reserved inventory back to available
    for (const sub of order.subOrders) {
      for (const item of sub.items) {
        const v = this.variants.get(item.variantId);
        if (v) {
          v.availableStock += item.quantity;
          if (v.reservedStock >= item.quantity) {
            v.reservedStock -= item.quantity;
          }
        }
      }
    }

    this.orders.set(order.id, order);
    return { ...order };
  }

  public async findOrderByOrderNumber(orderNumber: string): Promise<CustomerOrderRecord | null> {
    for (const o of this.orders.values()) {
      if (o.orderNumber === orderNumber) {
        return { ...o };
      }
    }
    return null;
  }

  public async listPaymentTransactions(orderId?: string): Promise<PaymentTransactionRecord[]> {
    const list: PaymentTransactionRecord[] = [];
    for (const txn of this.paymentTransactions.values()) {
      if (!orderId || txn.orderId === orderId) {
        list.push({ ...txn });
      }
    }
    return list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  public async findCustomerOrderById(orderId: string): Promise<CustomerOrderRecord | null> {
    const o = this.orders.get(orderId);
    return o ? { ...o } : null;
  }

  public async getPublishedReviews(productId: string) {
    const approved = [...this.productReviews.values()]
      .filter(item => item.productId === productId && item.status === "APPROVED")
      .reverse();
    const counts = [0, 0, 0, 0, 0];
    for (const item of approved) counts[item.rating - 1]++;
    return { counts, reviews: approved.slice(0, reviewPageSize)
      .map(({ rating, title, body, createdAt, isDemo }) => ({ rating, title, body, createdAt, isDemo })) };
  }

  public async findCustomerReview(productId: string, customerId: string) {
    const review = [...this.productReviews.values()].find(item => item.productId === productId && item.customerId === customerId);
    return review?.status ?? null;
  }

  public async findReviewPurchase(productId: string, customerId: string): Promise<ReviewPurchase | null> {
    for (const order of this.orders.values()) {
      if (order.customerId !== customerId || order.paymentStatus !== OrderPaymentStatus.PAID) continue;
      for (const subOrder of order.subOrders) {
        if (subOrder.status !== FulfilmentStatus.DELIVERED) continue;
        const item = subOrder.items.find(item => this.variants.get(item.variantId)?.productId === productId);
        if (item) return { orderItemId: item.id, isDemo: true };
      }
    }
    return null;
  }

  public async createProductReview(productId: string, customerId: string, purchase: ReviewPurchase, review: ReviewText) {
    const duplicate = [...this.productReviews.values()].some(item => item.productId === productId && item.customerId === customerId);
    if (duplicate) return null;
    const id = crypto.randomUUID();
    this.productReviews.set(id, { ...review, id, productId, customerId, isDemo: purchase.isDemo, status: "PENDING", createdAt: new Date() });
    return id;
  }

  public async listReviewsForModeration(status: ReviewStatus, offset: number) {
    return [...this.productReviews.values()].filter(item => item.status === status).reverse()
      .slice(offset, offset + reviewPageSize + 1)
      .map(({ id, productId, rating, title, body, isDemo, createdAt }) => ({
        id, productTitle: this.products.get(productId)?.title ?? "Archived product", rating, title, body, isDemo, createdAt,
      }));
  }

  public async moderateProductReview(id: string, decision: ReviewDecision) {
    const review = this.productReviews.get(id);
    if (!review || (review.status !== "PENDING" && !(review.status === "APPROVED" && decision === "REJECTED"))) return false;
    review.status = decision;
    return true;
  }

  private requestedReturnQuantities(orderId: string) {
    const quantities: Record<string, number> = {};
    for (const request of this.orderReturns.values()) {
      if (request.orderId !== orderId || request.status === "REJECTED") continue;
      for (const item of request.items) {
        quantities[item.orderItemId] = (quantities[item.orderItemId] ?? 0) + item.quantity;
      }
    }
    return quantities;
  }

  public async listRequestedReturnQuantities(orderId: string) {
    return this.requestedReturnQuantities(orderId);
  }

  public async requestOrderReturn(customerId: string, orderId: string, input: ReturnSubmission): Promise<ReturnSubmissionResult> {
    const order = this.orders.get(orderId);
    if (!order || order.customerId !== customerId) return "NOT_FOUND";
    const subOrder = order.subOrders.find(part => part.items.some(item => item.id === input.orderItemId));
    const item = subOrder?.items.find(entry => entry.id === input.orderItemId);
    if (!subOrder || !item) return "NOT_FOUND";
    if (order.paymentStatus !== OrderPaymentStatus.PAID || subOrder.status !== FulfilmentStatus.DELIVERED) return "NOT_DELIVERED";
    const requested = this.requestedReturnQuantities(orderId)[item.id] ?? 0;
    if (input.quantity > item.quantity - requested) return "QUANTITY_UNAVAILABLE";

    const id = crypto.randomUUID();
    const now = new Date();
    this.orderReturns.set(id, {
      id, customerId, sellerId: subOrder.sellerId, subOrderNumber: subOrder.subOrderNumber, orderId, orderNumber: order.orderNumber, sellerStoreName: subOrder.sellerStoreName,
      status: "REQUESTED", isDemo: true, reason: input.reason, response: null, createdAt: now, updatedAt: now,
      items: [{ orderItemId: item.id, productName: item.productName, size: item.size, quantity: input.quantity, notes: input.notes || null }],
    });
    return "CREATED";
  }

  public async listOrderReturns(filter: ReturnFilter, offset: number) {
    return [...this.orderReturns.values()].reverse()
      .filter(request => "customerId" in filter ? request.customerId === filter.customerId : !filter.status || request.status === filter.status)
      .slice(offset, offset + returnPageSize + 1)
      .map(({ customerId, sellerId, subOrderNumber, ...request }) => request);
  }

  public async listSellerOrderReturns(sellerId: string, status: SellerOrderReturn["status"] | undefined, offset: number): Promise<SellerOrderReturn[]> {
    return [...this.orderReturns.values()]
      .filter(row => row.sellerId === sellerId && (!status || row.status === status))
      .sort((a,b) => b.createdAt.getTime()-a.createdAt.getTime() || b.id.localeCompare(a.id))
      .slice(offset, offset + returnPageSize + 1)
      .map(row => ({
        id: row.id, orderNumber: row.orderNumber, subOrderNumber: row.subOrderNumber, status: row.status,
        reason: row.reason, isDemo: row.isDemo, createdAt: row.createdAt, updatedAt: row.updatedAt,
        items: row.items.map(({ productName, size, quantity }) => ({ productName, size, quantity })),
      }));
  }

  public async advanceExchange(id:string,step:ExchangeStep,audit:SecurityAuditEventRecord,demoOnly:boolean){
    const row=this.orderReturns.get(id);
    if(!row || row.reason!=="EXCHANGE" || row.status!=="APPROVED" ||
       (row.exchangeStage??null)!==priorStage(step) || row.items.length!==1)return false;
    const order=this.orders.get(row.orderId);
    if(!order || order.customerId!==row.customerId || order.paymentStatus!=="PAID" ||
      (demoOnly && this.orderPaymentMethods.get(row.orderId)!=="DEMO"))return false;
    const line=row.items[0];
    const part=order.subOrders.find(s=>s.subOrderNumber===row.subOrderNumber && s.sellerId===row.sellerId);
    const item=part?.items.find(i=>i.id===line.orderItemId);
    if(!item || part?.status!=="DELIVERED" || line.quantity<1 || line.quantity>item.quantity)return false;
    if(step.stage==="DISPATCHED"){
      const original=this.variants.get(item.variantId);
      const product=original && this.products.get(original.productId);
      if(!product || product.sellerId!==row.sellerId || !this.isProductPublished(product))return false;
      const target=[...this.variants.values()].find(v=>v.productId===product.id && v.sku===step.sku);
      if(!target || target.price!==item.unitPrice || target.availableStock<line.quantity)return false;
      target.availableStock-=line.quantity;
      row.replacementSku=step.sku;
      row.exchangeTracking=step.tracking;
    }
    if(step.stage==="FAILED")row.response=step.response;
    row.exchangeStage=step.stage;
    row.updatedAt=new Date();
    this.auditEvents.push({...audit});
    return true;
  }

  public async resolveOrderReturn(id: string, input: ReturnDecision, audit: SecurityAuditEventRecord) {
    const request = this.orderReturns.get(id);
    if (request?.status !== "REQUESTED") return false;
    this.auditEvents.push({ ...audit });
    request.status = input.decision;
    request.response = input.response || null;
    request.updatedAt = new Date();
    return true;
  }

  public listRecentOrderSummaries() {
    return Array.from(this.orders.values()).slice(-100).reverse().map(order => ({
      orderNumber: order.orderNumber,
      storeSellerId: order.storeSellerId ?? null,
      totalAmount: order.totalAmount,
      packages: order.subOrders.map(sub => ({ seller: sub.sellerStoreName, status: sub.status })),
    }));
  }

  public async listCustomerOrders(customerId:string,paging?:{offset:number;limit:number}): Promise<CustomerOrderRecord[]> {
    const list: CustomerOrderRecord[] = [];
    for (const o of this.orders.values()) {
      if (o.customerId === customerId) {
        list.push({ ...o });
      }
    }
    list.sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime() || (a.id<b.id?-1:a.id>b.id?1:0));
    return paging?list.slice(paging.offset,paging.offset+paging.limit):list;
  }

  public async findSubOrderById(subOrderId: string): Promise<FulfilmentSubOrderRecord | null> {
    const sub = this.subOrders.get(subOrderId);
    return sub ? { ...sub } : null;
  }

  public async listSellerSubOrders(sellerId: string): Promise<(FulfilmentSubOrderRecord & { paymentStatus?: OrderPaymentStatus; parentOrderNumber?: string; storeSellerId?: string | null; orderPaymentMethod?: string })[]> {
    const list: (FulfilmentSubOrderRecord & { paymentStatus?: OrderPaymentStatus; parentOrderNumber?: string; storeSellerId?: string | null; orderPaymentMethod?: string })[] = [];
    for (const sub of this.subOrders.values()) {
      if (sub.sellerId === sellerId) {
        const order = this.orders.get(sub.parentOrderId);
        list.push({ ...sub, paymentStatus: order?.paymentStatus, parentOrderNumber: order?.orderNumber, storeSellerId: order?.storeSellerId ?? null, orderPaymentMethod: this.orderPaymentMethods.get(sub.parentOrderId) });
      }
    }
    return list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  public async updateSubOrderStatus(
    subOrderId: string,
    status: FulfilmentStatus,
    carrierName?: string,
    trackingNumber?: string
  ): Promise<void> {
    const sub = this.subOrders.get(subOrderId);
    if (!sub) throw new Error("Sub-order not found.");
    const order = this.orders.get(sub.parentOrderId);
    if (order?.paymentStatus !== OrderPaymentStatus.PAID) {
      throw new OrderStateError("Fulfillment requires a confirmed payment.");
    }
    if (sub.status === status) return;
    if (!fulfillmentTransitions[sub.status]?.includes(status)) {
      throw new OrderStateError(`Cannot move fulfillment from ${sub.status} to ${status}.`);
    }
    sub.status = status;
    if (carrierName) sub.carrierName = carrierName;
    if (trackingNumber) sub.trackingNumber = trackingNumber;
    if (status === FulfilmentStatus.DISPATCHED) sub.dispatchedAt = new Date();
    if (status === FulfilmentStatus.DELIVERED) sub.deliveredAt = new Date();
    sub.updatedAt = new Date();
  }

  public async cancelSubOrder(
    subOrderId: string,
    reason: string,
    demoOnly = false
  ): Promise<FulfilmentSubOrderRecord> {
    const sub = this.subOrders.get(subOrderId);
    if (!sub) throw new Error("Sub-order not found.");
    if (![FulfilmentStatus.PLACED, FulfilmentStatus.PROCESSING].includes(sub.status)) {
      throw new OrderStateError("Only orders awaiting dispatch can be cancelled.");
    }
    if (this.orders.get(sub.parentOrderId)?.paymentStatus !== OrderPaymentStatus.PAID) {
      throw new OrderStateError("Only paid orders can use seller cancellation.");
    }
    if (demoOnly && this.orderPaymentMethods.get(sub.parentOrderId) !== "DEMO") {
      throw new OrderStateError("Only explicit DEMO payments can be cancelled by sellers. Contact the owner for payment reconciliation.");
    }

    sub.status = FulfilmentStatus.CANCELLED;
    sub.updatedAt = new Date();

    for (const item of sub.items) {
      const variant = this.variants.get(item.variantId)!;
      variant.availableStock += item.quantity;
    }

    const balanceBefore = this.calculateSellerBalance(sub.sellerId);
    this.appendLedgerEntry({
      id: crypto.randomUUID(),
      sellerId: sub.sellerId,
      subOrderId,
      entryType: LedgerEntryType.RETURN_DEBIT,
      amount: sub.netSellerAmount,
      balanceAfter: balanceBefore - sub.netSellerAmount,
      referenceNote: `Cancellation & reversal for sub-order ${sub.subOrderNumber}. Reason: ${reason}`,
      status: LedgerStatus.SETTLED,
      createdAt: new Date(),
    });

    return { ...sub };
  }

  public async disburseSellerPayout(
    sellerId: string,
    amount: number,
    adminUserId: string,
    bankReference: string
  ): Promise<SettlementLedgerRecord> {
    const currentBalance = this.calculateSellerBalance(sellerId);
    if (amount <= 0) throw new Error("Payout amount must be a positive number.");
    if (amount > currentBalance) {
      throw new Error(`Insufficient accrued balance (₹${currentBalance}) for requested payout of ₹${amount}.`);
    }

    const entry: SettlementLedgerRecord = {
      id: crypto.randomUUID(),
      sellerId,
      subOrderId: null,
      entryType: LedgerEntryType.PAYOUT_DISBURSEMENT,
      amount,
      balanceAfter: currentBalance - amount,
      referenceNote: `Verified bank payout disburse ref: ${bankReference}. Authorized by admin: ${adminUserId}`,
      status: LedgerStatus.SETTLED,
      createdAt: new Date(),
    };

    this.appendLedgerEntry(entry);
    return entry;
  }

  // ------------------- SETTLEMENT LEDGER -------------------
  public async recordLedgerEntry(entry: SettlementLedgerRecord): Promise<void> {
    this.appendLedgerEntry(entry);
  }

  private appendLedgerEntry(entry: SettlementLedgerRecord): void {
    const list = this.settlementLedgers.get(entry.sellerId) || [];
    list.push(entry);
    this.settlementLedgers.set(entry.sellerId, list);
  }

  public async getSellerBalance(sellerId: string): Promise<number> {
    return this.calculateSellerBalance(sellerId);
  }

  private calculateSellerBalance(sellerId: string): number {
    const list = this.settlementLedgers.get(sellerId) || [];
    return list.reduce((bal, e) => {
      if (e.entryType === LedgerEntryType.SALE_CREDIT) return bal + e.amount;
      if (e.entryType === LedgerEntryType.COMMISSION_DEBIT || e.entryType === LedgerEntryType.RETURN_DEBIT || e.entryType === LedgerEntryType.PAYOUT_DISBURSEMENT) {
        return bal - e.amount;
      }
      return bal;
    }, 0);
  }

  public async listSellerLedger(sellerId: string): Promise<SettlementLedgerRecord[]> {
    const list = this.settlementLedgers.get(sellerId) || [];
    return [...list].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  // ------------------- AUDIT REPOSITORY -------------------
  public async recordEvent(event: SecurityAuditEventRecord): Promise<void> {
    this.auditEvents.push({ ...event });
  }

  public async queryEvents(filter: { actorId?: string; action?: string; limit?: number }): Promise<SecurityAuditEventRecord[]> {
    return this.auditEvents
      .filter((e) => {
        if (filter.actorId && e.actorId !== filter.actorId) return false;
        if (filter.action && e.action !== filter.action) return false;
        return true;
      })
      .slice(0, filter.limit || 50);
  }

  private staff = new Map<string, StaffInvite>();
  async inviteStaff(row: StaffInvite) {
    for (const entry of this.staff.values()) {
      if (entry.sellerId === row.sellerId && entry.memberId === row.memberId) return false;
    }
    this.staff.set(row.id, {...row, accepted:false});
    return true;
  }
  async staffFor(filter: {sellerId:string} | {memberId:string}) {
    return [...this.staff.values()].filter(row => 'sellerId' in filter ?
      row.sellerId === filter.sellerId : row.memberId === filter.memberId).map(row => ({...row}));
  }
  async acceptStaff(id:string, memberId:string) {
    const row = this.staff.get(id);
    if (!row || row.memberId !== memberId || row.accepted) return false;
    row.accepted = true;
    return true;
  }
  async removeStaff(id:string, filter:{sellerId:string} | {memberId:string}) {
    const row = this.staff.get(id);
    if (!row || ('sellerId' in filter ? row.sellerId !== filter.sellerId : row.memberId !== filter.memberId)) return false;
    return this.staff.delete(id);
  }
}
