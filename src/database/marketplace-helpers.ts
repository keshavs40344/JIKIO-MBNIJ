import {
  ApprovedTaxConfig,
  CategoryRecord,
  FulfilmentStatus,
  LedgerEntryType,
  OrderAddress,
  PERMITTED_GST_RATES,
  ProductModerationStatus,
  ProductRecord,
  ProductVariantRecord,
  RepricedCart,
  RepricedCartItem,
  SettlementLedgerRecord,
  ShippingMethod,
  TaxVerificationStatus,
  validateHsnSyntax,
} from "../types/marketplace.js";
import { UserRecord, UserRole } from "../types/auth.js";
import bcrypt from "bcryptjs";
import { MfaService } from "../auth/mfa.service.js";
import { MarketplacePolicyConfig } from "./repository.interface.js";

export const ALLOWED_FULFILMENT_TRANSITIONS: Record<FulfilmentStatus, FulfilmentStatus[]> = {
  [FulfilmentStatus.PLACED]: [FulfilmentStatus.PROCESSING, FulfilmentStatus.DISPATCHED],
  [FulfilmentStatus.PROCESSING]: [FulfilmentStatus.DISPATCHED],
  [FulfilmentStatus.DISPATCHED]: [FulfilmentStatus.IN_TRANSIT, FulfilmentStatus.DELIVERED],
  [FulfilmentStatus.IN_TRANSIT]: [FulfilmentStatus.DELIVERED],
  [FulfilmentStatus.DELIVERED]: [],
  [FulfilmentStatus.CANCELLED]: [],
  [FulfilmentStatus.RETURN_REQUESTED]: [FulfilmentStatus.RETURNED],
  [FulfilmentStatus.RETURNED]: [],
};

export function assertFulfilmentTransition(current: FulfilmentStatus, next: FulfilmentStatus): void {
  if (!next || !Object.values(FulfilmentStatus).includes(next)) {
    throw new Error("Invalid fulfilment status value.");
  }
  if (!ALLOWED_FULFILMENT_TRANSITIONS[current].includes(next)) {
    throw new Error(`Invalid fulfilment transition from '${current}' to '${next}'.`);
  }
}

export function validateOrderAddress(shippingAddress: OrderAddress): void {
  if (
    !shippingAddress ||
    typeof shippingAddress.recipientName !== "string" ||
    !shippingAddress.recipientName.trim() ||
    typeof shippingAddress.street !== "string" ||
    !shippingAddress.street.trim() ||
    typeof shippingAddress.city !== "string" ||
    !shippingAddress.city.trim() ||
    typeof shippingAddress.state !== "string" ||
    !shippingAddress.state.trim() ||
    typeof shippingAddress.postalCode !== "string" ||
    !shippingAddress.postalCode.trim() ||
    typeof shippingAddress.phone !== "string" ||
    !shippingAddress.phone.trim()
  ) {
    throw new Error(
      "Invalid shippingAddress: recipientName, street, city, state, postalCode, and phone are required."
    );
  }
}

export function validatePolicyConfigPatch(
  current: MarketplacePolicyConfig,
  newConfig: Partial<MarketplacePolicyConfig>
): MarketplacePolicyConfig {
  const next: MarketplacePolicyConfig = { ...current };
  if (newConfig.gstRate !== undefined) {
    if (typeof newConfig.gstRate !== "number" || newConfig.gstRate < 0) {
      throw new Error("Invalid gstRate: Must be a non-negative number.");
    }
    next.gstRate = newConfig.gstRate;
  }
  if (newConfig.freeShippingThreshold !== undefined) {
    if (typeof newConfig.freeShippingThreshold !== "number" || newConfig.freeShippingThreshold < 0) {
      throw new Error("Invalid freeShippingThreshold: Must be a non-negative number.");
    }
    next.freeShippingThreshold = newConfig.freeShippingThreshold;
  }
  if (newConfig.standardShippingFee !== undefined) {
    if (typeof newConfig.standardShippingFee !== "number" || newConfig.standardShippingFee < 0) {
      throw new Error("Invalid standardShippingFee: Must be a non-negative number.");
    }
    next.standardShippingFee = newConfig.standardShippingFee;
  }
  if (newConfig.standardCommissionRate !== undefined) {
    if (
      typeof newConfig.standardCommissionRate !== "number" ||
      newConfig.standardCommissionRate < 0 ||
      newConfig.standardCommissionRate > 1
    ) {
      throw new Error("Invalid standardCommissionRate: Must be between 0 and 1.");
    }
    next.standardCommissionRate = newConfig.standardCommissionRate;
  }
  return next;
}

export const MAX_INVENTORY_STOCK = 1_000_000;
export function validateAvailableStock(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_INVENTORY_STOCK) {
    throw new Error("Invalid stock quantity: use a whole number between 0 and 1000000.");
  }
}
const MAX_VARIANT_PRICE = 9_999_999_999.99;

export function validateVariantFinancialInputs(v: {
  sku: string;
  price: number;
  mrp?: number;
  costPrice?: number | null;
  availableStock: number;
}): void {
  if (typeof v.sku !== "string" || !v.sku.trim() || v.sku.length > 120) {
    throw new Error("SKU constraint violation: provide a non-empty SKU of at most 120 characters.");
  }
  const validMoney = (amount: unknown): amount is number => typeof amount === "number" &&
    Number.isFinite(amount) && amount >= 0.01 && amount <= MAX_VARIANT_PRICE && Number(amount.toFixed(2)) === amount;
  if (!validMoney(v.price)) throw new Error("Invalid price: Selling price must be finite and positive.");
  if (v.mrp !== undefined && (!validMoney(v.mrp) || v.mrp < v.price)) {
    throw new Error("MRP constraint violation: MRP must be positive and cannot be lower than selling price.");
  }
  if (v.costPrice !== undefined && v.costPrice !== null && !validMoney(v.costPrice)) {
    throw new Error("Invalid cost price: cost price must be finite and positive.");
  }
  if (!Number.isSafeInteger(v.availableStock) || v.availableStock < 0 || v.availableStock > MAX_INVENTORY_STOCK) {
    throw new Error("Invalid stock quantity: use a whole number between 0 and 1000000.");
  }
}

// A supplied ID is authoritative and must belong to the edited product. A missing
// ID may resolve an existing SKU within that product. No ambiguous or duplicate edits.
export function resolveVariantEditTargets<T extends { id: string; sku: string }>(
  edits: { id?: string; sku: string }[], owned: T[],
): (T | undefined)[] {
  const seenSkus = new Set<string>(), seenIds = new Set<string>();
  return edits.map(edit => {
    const sku = edit.sku.toLowerCase();
    if (seenSkus.has(sku)) throw new Error("SKU constraint violation: duplicate SKU in variant batch.");
    seenSkus.add(sku);
    const target = edit.id !== undefined ? owned.find(variant => variant.id === edit.id) :
      owned.find(variant => variant.sku.toLowerCase() === sku);
    if (edit.id !== undefined && (!target || target.sku.toLowerCase() !== sku)) {
      throw new Error("SKU constraint violation: variant ID and SKU must refer to this product.");
    }
    if (target && seenIds.has(target.id)) throw new Error("SKU constraint violation: duplicate variant edit.");
    if (target) seenIds.add(target.id);
    return target;
  });
}

export function validateHsnAndGst(hsn?: string | null, gstRate?: number | null): void {
  if (hsn) {
    const hsnVal = validateHsnSyntax(hsn);
    if (!hsnVal.valid) {
      throw new Error(`Invalid HSN code '${hsn}': ${hsnVal.reason}`);
    }
  }
  if (typeof gstRate === "number") {
    if (!PERMITTED_GST_RATES.includes(gstRate as any)) {
      throw new Error(
        `Invalid GST rate '${gstRate}': Permitted rates are 0%, 5%, 12%, 18%, 28%.`
      );
    }
  }
}

export function computeLedgerBalance(entries: Pick<SettlementLedgerRecord, "entryType" | "amount">[]): number {
  return entries.reduce((bal, e) => {
    if (e.entryType === LedgerEntryType.SALE_CREDIT) return bal + e.amount;
    if (
      e.entryType === LedgerEntryType.COMMISSION_DEBIT ||
      e.entryType === LedgerEntryType.TAX_TCS_DEBIT ||
      e.entryType === LedgerEntryType.RETURN_DEBIT ||
      e.entryType === LedgerEntryType.PAYOUT_DISBURSEMENT
    ) {
      return bal - e.amount;
    }
    return bal;
  }, 0);
}

export interface VariantResolutionLookup {
  variant: ProductVariantRecord;
  product: ProductRecord;
  sellerStoreName?: string;
}

export function allocateShipping(items: RepricedCartItem[], policyConfig: MarketplacePolicyConfig) {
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
    if (platformSellers.size && platformSubtotal < policyConfig.freeShippingThreshold) {
      const platformPaise = Math.round(policyConfig.standardShippingFee * 100);
      const base = Math.floor(platformPaise / platformSellers.size);
      let remainder = platformPaise % platformSellers.size;
      for (const sellerId of platformSellers) {
        fees.get(sellerId)!.platformPaise = base + (remainder-- > 0 ? 1 : 0);
      }
    }
    return fees;
  }

export function computeRepricedCartFromLookup(
  rawItems: { variantId: string; quantity: number }[],
  resolvedMap: Map<string, VariantResolutionLookup>,
  policyConfig: MarketplacePolicyConfig
): RepricedCart {
  const repricedItems: RepricedCartItem[] = [];
  const validationErrors: string[] = [];
  let subtotal = 0;
  let totalTaxAmount = 0;

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return {
      items: [],
      subtotal: 0,
      taxAmount: 0,
      shippingFee: 0,
      totalAmount: 0,
      currency: "INR",
      isValidForCheckout: false,
      validationErrors: ["Shopping bag is empty."],
    };
  }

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
    const found = resolvedMap.get(item.variantId);
    if (!found) {
      validationErrors.push(`Item variant ID '${item.variantId}' is no longer available.`);
      continue;
    }

    const { variant, product, sellerStoreName } = found;
    if (product.moderationStatus !== ProductModerationStatus.APPROVED || !product.isActive) {
      validationErrors.push(`Product '${product.title}' is currently unavailable.`);
      continue;
    }

    const approvedConfig: ApprovedTaxConfig | null | undefined = product.approvedTaxConfig;
    if (product.taxVerificationStatus !== TaxVerificationStatus.APPROVED || !approvedConfig) {
      validationErrors.push(
        `Product '${product.title}' has no approved active tax configuration and is temporarily restricted from checkout.`
      );
    } else if (approvedConfig.effectiveFrom && new Date() < new Date(approvedConfig.effectiveFrom)) {
      validationErrors.push(
        `Tax configuration for '${product.title}' is not yet effective (starts ${new Date(approvedConfig.effectiveFrom).toISOString().split("T")[0]}). Checkout is restricted.`
      );
    } else if (approvedConfig.effectiveTo && new Date() > new Date(approvedConfig.effectiveTo)) {
      validationErrors.push(
        `Tax configuration for '${product.title}' has expired. Administrator review required.`
      );
    }

    const isStockSufficient = variant.availableStock >= item.quantity;
    if (!isStockSufficient) {
      validationErrors.push(
        `Only ${variant.availableStock} units remaining for '${product.title}' (${variant.sizeName}).`
      );
    }

    const lineTotal = variant.price * item.quantity;
    subtotal += lineTotal;

    const appliedTaxRate = approvedConfig ? approvedConfig.approvedGstRate : 0;
    const itemTaxAmount = Math.round(lineTotal * appliedTaxRate);
    totalTaxAmount += itemTaxAmount;

    const shippingMethod = product.shippingMethod || ShippingMethod.PLATFORM_STANDARD;
    const sellerDeliveryCharge = product.sellerDeliveryCharge || 0;

    repricedItems.push({
      variantId: variant.id,
      productId: product.id,
      productTitle: product.title,
      sellerId: product.sellerId,
      sellerStoreName: sellerStoreName || "Boutique Atelier",
      colorName: variant.colorName,
      sizeName: variant.sizeName,
      sku: variant.sku,
      unitPrice: variant.price,
      quantity: item.quantity,
      lineTotal,
      inStock: isStockSufficient,
      availableStock: variant.availableStock,
      imageUrl: product.images?.[0] || undefined,
      hsnCode: approvedConfig?.hsnCode || product.proposedHsn || undefined,
      appliedGstRate: appliedTaxRate,
      itemTaxAmount,
      shippingMethod,
      sellerDeliveryCharge,
    });
  }

  const shippingFee = [...allocateShipping(repricedItems, policyConfig).values()]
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

export function buildDemoUsersList(env: NodeJS.ProcessEnv = process.env): UserRecord[] {
  const sellerPasswordHash = bcrypt.hashSync("WeaverPass2026!#", 10);
  const adminPasswordHash = bcrypt.hashSync("SuperAdminPass2026!#", 10);
  const customerPasswordHash = bcrypt.hashSync("PatronPass2026!#", 10);
  const now = new Date();

  return [
    {
      id: "user_weaver_banaras",
      email: "weaver@banaras.local",
      phone: "+919876543210",
      passwordHash: sellerPasswordHash,
      role: UserRole.APPROVED_SELLER,
      isActive: true,
      isMfaEnabled: false,
      mfaSecret: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "admin_owner_vespera",
      email: "owner@vespera.local",
      phone: "+919876500001",
      passwordHash: adminPasswordHash,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      isMfaEnabled: true,
      mfaSecret: MfaService.encryptSecret(MfaService.generateTotpSecret(), env),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "customer_patron_demo",
      email: "patron@heritage.local",
      phone: "+919876599999",
      passwordHash: customerPasswordHash,
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      mfaSecret: null,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function buildDefaultCategoriesList(): CategoryRecord[] {
  return [
    {
      id: "cat_ethnic",
      name: "Ethnic Wear",
      slug: "ethnic-wear",
      description: "Timeless handcrafted saris, kurtas, and traditional lehengas.",
      displayOrder: 1,
      subtitle: "Mithila Tussar & Banarasi Weaves",
      merchandisingTag: "Ancestral Looms",
      image: "/assets/campaigns/campaign-sarees.jpg",
      isActive: true,
      showOnHomepage: true,
      subcategories: [
        { id: "sub_sarees_tussar", name: "Tussar Silk Sarees", slug: "tussar-silk-sarees" },
        { id: "sub_sarees_katan", name: "Banarasi Katan Sarees", slug: "banarasi-katan-sarees" },
        { id: "sub_kurtas", name: "Handcrafted Kurtas", slug: "handcrafted-kurtas" },
      ],
    },
    {
      id: "cat_wedding",
      name: "Wedding & Festive",
      slug: "wedding-festive",
      description: "Opulent wedding couture, sherwanis, and bridal heirlooms.",
      displayOrder: 2,
      subtitle: "Mulberry Silk Bridal Lehengas",
      merchandisingTag: "Ceremonial Splendor",
      image: "/assets/campaigns/campaign-bridal.jpg",
      isActive: true,
      showOnHomepage: true,
      subcategories: [
        { id: "sub_bridal_lehengas", name: "Bridal Lehengas", slug: "bridal-lehengas" },
        { id: "sub_sherwanis", name: "Groom Sherwanis", slug: "groom-sherwanis" },
        { id: "sub_festive_dupatta", name: "Ceremonial Odhnas & Dupattas", slug: "ceremonial-dupattas" },
      ],
    },
    {
      id: "cat_women",
      name: "Women's Fashion",
      slug: "womens-fashion",
      description: "Contemporary luxury designer silhouettes and artisanal separates.",
      displayOrder: 3,
      subtitle: "Handcrafted Zari Angrakhas",
      merchandisingTag: "Artisanal Silhouettes",
      image: "/assets/campaigns/campaign-womens-couture.jpg",
      isActive: true,
      showOnHomepage: true,
      subcategories: [
        { id: "sub_angrakha", name: "Angrakha Anarkalis", slug: "angrakha-anarkalis" },
        { id: "sub_separates", name: "Couture Tunics & Trousers", slug: "couture-tunics" },
      ],
    },
    {
      id: "cat_men",
      name: "Men's Fashion",
      slug: "mens-fashion",
      description: "Bespoke tailoring, Bandhgalas, fine linen shirts, and Nehru jackets.",
      displayOrder: 4,
      subtitle: "Bespoke Silk Bandhgalas",
      merchandisingTag: "Bespoke Atelier",
      image: "/assets/campaigns/campaign-menswear.jpg",
      isActive: true,
      showOnHomepage: true,
      subcategories: [
        { id: "sub_bandhgalas", name: "Royal Bandhgalas", slug: "royal-bandhgalas" },
        { id: "sub_nehru_jackets", name: "Nehru Waistcoats", slug: "nehru-waistcoats" },
        { id: "sub_kurtas_men", name: "Raw Silk Kurtas", slug: "raw-silk-kurtas" },
      ],
    },
    {
      id: "cat_kids",
      name: "Kids' Clothing",
      slug: "kids-clothing",
      description: "Gentle organic cottons and festive miniature ethnic attire.",
      displayOrder: 5,
      subtitle: "Miniature Festive Ensembles",
      merchandisingTag: "Pure & Gentle",
      image: "/assets/campaigns/campaign-craft-storytelling.jpg",
      isActive: true,
      showOnHomepage: true,
      subcategories: [
        { id: "sub_boys_kurta", name: "Boys' Festive Kurtas", slug: "boys-festive-kurtas" },
        { id: "sub_girls_lehenga", name: "Girls' Miniature Pattu Pavadai", slug: "girls-pattu-pavadai" },
      ],
    },
    {
      id: "cat_footwear",
      name: "Footwear",
      slug: "footwear",
      description: "Handcrafted leather juttis, mojaris, and contemporary evening mules.",
      displayOrder: 6,
      subtitle: "Zardozi Bullion Mojaris",
      merchandisingTag: "Artisanal Details",
      image: "/assets/campaigns/campaign-accessories.jpg",
      isActive: true,
      showOnHomepage: true,
      subcategories: [
        { id: "sub_mojaris", name: "Zardozi Mojaris", slug: "zardozi-mojaris" },
        { id: "sub_juttis", name: "Embroidered Juttis", slug: "embroidered-juttis" },
      ],
    },
    {
      id: "cat_accessories",
      name: "Bags & Accessories",
      slug: "accessories",
      description: "Potli bags, raw silk stoles, dupattas, and handcrafted jewellery.",
      displayOrder: 7,
      subtitle: "Handpainted Silk Stoles & Potlis",
      merchandisingTag: "Craft Accents",
      image: "/assets/campaigns/campaign-accessories.jpg",
      isActive: true,
      showOnHomepage: true,
      subcategories: [
        { id: "sub_stoles", name: "Handpainted Silk Stoles", slug: "handpainted-silk-stoles" },
        { id: "sub_potlis", name: "Embroidered Potli Bags", slug: "embroidered-potli-bags" },
      ],
    },
    {
      id: "cat_royal_jewelry",
      name: "Jewellery",
      slug: "jewellery",
      description: "Browse jewellery from approved IKIO sellers.",
      displayOrder: 8,
      isActive: true,
      showOnHomepage: true,
      subcategories: [
        { id: "sub_jadau", name: "Jadau", slug: "jadau" },
        { id: "sub_polki", name: "Polki", slug: "polki" },
      ],
    },
  ];
}
