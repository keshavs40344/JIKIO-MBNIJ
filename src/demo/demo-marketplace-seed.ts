/**
 * Isolated, deterministic synthetic demonstration marketplace dataset (Agent 5).
 * Every record carries `isSyntheticDemo: true` so it can NEVER be confused with live data.
 */

export interface DemoSeller {
  id: string;
  name: string;
  slug: string;
  region: string;
  specialty: string;
  isSyntheticDemo: true;
}

export interface DemoCategory {
  id: string;
  name: string;
  slug: string;
  displayOrder: number;
  isSyntheticDemo: true;
}

export interface DemoProduct {
  id: string;
  sku: string;
  sellerId: string;
  categoryId: string;
  title: string;
  titleHi: string;
  fabric: string;
  occasion: string;
  color: string;
  pricePaise: number;
  availableStock: number;
  marketplaceListed: boolean;
  storeListed: boolean;
  isSyntheticDemo: true;
}

export interface DemoDatasetSnapshot {
  version: string;
  isSyntheticDemo: true;
  disclaimer: string;
  sellers: DemoSeller[];
  categories: DemoCategory[];
  products: DemoProduct[];
  sampleCustomers: { id: string; label: string; isSyntheticDemo: true }[];
  sampleOrders: { id: string; sellerId: string; customerId: string; status: string; totalPaise: number; isSyntheticDemo: true }[];
  campaigns: { id: string; title: string; channel: "MARKETPLACE" | "STOREFRONT"; status: "DRAFT" | "SCHEDULED"; isSyntheticDemo: true }[];
  staffRoles: { role: string; scope: string; isSyntheticDemo: true }[];
}

export const DEMO_SELLERS: DemoSeller[] = [
  { id: "demo_seller_icm", name: "ICM Madhubani Atelier", slug: "icm-madhubani", region: "Mithila, Bihar", specialty: "Handpainted Tussar & Madhubani Textiles", isSyntheticDemo: true },
  { id: "demo_seller_kashi", name: "Kashi Heritage Looms", slug: "kashi-heritage", region: "Varanasi, Uttar Pradesh", specialty: "Banarasi Katan & Zari Weaves", isSyntheticDemo: true },
  { id: "demo_seller_jaipur", name: "Jaipur Blockprint Collective", slug: "jaipur-blockprint", region: "Jaipur, Rajasthan", specialty: "Hand-block Cotton & Festive Tailoring", isSyntheticDemo: true },
];

export const DEMO_CATEGORIES: DemoCategory[] = [
  { id: "demo_cat_ethnic", name: "Ethnic Wear", slug: "ethnic-wear", displayOrder: 1, isSyntheticDemo: true },
  { id: "demo_cat_wedding", name: "Wedding & Festive", slug: "wedding-festive", displayOrder: 2, isSyntheticDemo: true },
  { id: "demo_cat_women", name: "Women's Couture", slug: "womens-couture", displayOrder: 3, isSyntheticDemo: true },
  { id: "demo_cat_men", name: "Men's Tailoring", slug: "mens-tailoring", displayOrder: 4, isSyntheticDemo: true },
  { id: "demo_cat_kids", name: "Kids' Festive", slug: "kids-festive", displayOrder: 5, isSyntheticDemo: true },
  { id: "demo_cat_footwear", name: "Footwear", slug: "footwear", displayOrder: 6, isSyntheticDemo: true },
  { id: "demo_cat_bags", name: "Bags & Accessories", slug: "bags-accessories", displayOrder: 7, isSyntheticDemo: true },
  { id: "demo_cat_jewellery", name: "Jewellery", slug: "jewellery", displayOrder: 8, isSyntheticDemo: true },
  { id: "demo_cat_handloom", name: "Regional Handloom", slug: "regional-handloom", displayOrder: 9, isSyntheticDemo: true },
  { id: "demo_cat_mithila", name: "Mithila Art & Textiles", slug: "mithila-art", displayOrder: 10, isSyntheticDemo: true },
  { id: "demo_cat_linens", name: "Ceremonial Linens", slug: "ceremonial-linens", displayOrder: 11, isSyntheticDemo: true },
  { id: "demo_cat_dupattas", name: "Dupattas & Stoles", slug: "dupattas-stoles", displayOrder: 12, isSyntheticDemo: true },
];

const FABRICS = ["Tussar Silk", "Katan Silk", "Organic Cotton", "Raw Silk", "Chanderi", "Linen"];
const OCCASIONS = ["Festive", "Wedding", "Ceremonial", "Daywear", "Evening"];
const COLORS = ["Ivory", "Crimson", "Emerald", "Antique Gold", "Indigo", "Sandstone"];
const TITLES = [
  { en: "Heritage Saree", hi: "विरासत साड़ी" },
  { en: "Artisan Dupatta", hi: "कारीगर दुपट्टा" },
  { en: "Handloom Kurta", hi: "हैंडलूम कुर्ता" },
  { en: "Ceremonial Stole", hi: "समारोह स्टोल" },
];

/**
 * Generates a 100% deterministic isolated demo dataset:
 * - 3 fictional sellers
 * - 12 categories
 * - 156 synthetic products (52 per seller)
 */
export function buildDemoMarketplaceDataset(): DemoDatasetSnapshot {
  const products: DemoProduct[] = [];
  let seq = 1;

  for (const seller of DEMO_SELLERS) {
    for (let i = 0; i < 52; i++) {
      const cat = DEMO_CATEGORIES[i % DEMO_CATEGORIES.length];
      const fabric = FABRICS[i % FABRICS.length];
      const occasion = OCCASIONS[i % OCCASIONS.length];
      const color = COLORS[i % COLORS.length];
      const noun = TITLES[i % TITLES.length];
      const num = String(seq++).padStart(3, "0");

      products.push({
        id: `demo_prod_${num}`,
        sku: `DEMO-${seller.slug.toUpperCase().slice(0, 5)}-${num}`,
        sellerId: seller.id,
        categoryId: cat.id,
        title: `${color} ${fabric} ${noun.en} #${num}`,
        titleHi: `${noun.hi} #${num}`,
        fabric,
        occasion,
        color,
        pricePaise: 250000 + ((i * 75000) % 1800000),
        // Deterministic stock distribution including sold-out (0) and final-unit (1)
        availableStock: i === 0 ? 1 : i % 13 === 0 ? 0 : (i % 7) + 1,
        marketplaceListed: i % 11 !== 0, // some shop-only
        storeListed: i % 9 !== 0, // some marketplace-only
        isSyntheticDemo: true,
      });
    }
  }

  return {
    version: "phase8-v1",
    isSyntheticDemo: true,
    disclaimer: "Synthetic demonstration dataset only. No real customers, payments, orders, or live public reviews.",
    sellers: DEMO_SELLERS,
    categories: DEMO_CATEGORIES,
    products,
    sampleCustomers: [
      { id: "demo_cust_01", label: "Demo Patron A", isSyntheticDemo: true },
      { id: "demo_cust_02", label: "Demo Patron B", isSyntheticDemo: true },
    ],
    sampleOrders: [
      { id: "demo_ord_01", sellerId: "demo_seller_icm", customerId: "demo_cust_01", status: "PLACED", totalPaise: 1250000, isSyntheticDemo: true },
      { id: "demo_ord_02", sellerId: "demo_seller_kashi", customerId: "demo_cust_01", status: "DISPATCHED", totalPaise: 890000, isSyntheticDemo: true },
      { id: "demo_ord_03", sellerId: "demo_seller_jaipur", customerId: "demo_cust_02", status: "DELIVERED", totalPaise: 460000, isSyntheticDemo: true },
      { id: "demo_ord_04", sellerId: "demo_seller_icm", customerId: "demo_cust_02", status: "CANCELLED", totalPaise: 320000, isSyntheticDemo: true },
    ],
    campaigns: [
      { id: "demo_camp_01", title: "Mithila Craft Showcase (Demo)", channel: "STOREFRONT", status: "SCHEDULED", isSyntheticDemo: true },
      { id: "demo_camp_02", title: "Seasonal Handloom Edit (Demo)", channel: "MARKETPLACE", status: "DRAFT", isSyntheticDemo: true },
    ],
    staffRoles: [
      { role: "OWNER", scope: "Full platform governance", isSyntheticDemo: true },
      { role: "SELLER_MANAGER", scope: "Single-store catalog & fulfilment", isSyntheticDemo: true },
      { role: "SUPPORT_REVIEWER", scope: "Scoped case replies & escalation", isSyntheticDemo: true },
    ],
  };
}

export function summarizeDemoDataset(snapshot: DemoDatasetSnapshot = buildDemoMarketplaceDataset()) {
  const bySeller: Record<string, number> = {};
  let lowStockCount = 0;
  let soldOutCount = 0;
  for (const p of snapshot.products) {
    bySeller[p.sellerId] = (bySeller[p.sellerId] ?? 0) + 1;
    if (p.availableStock === 0) soldOutCount += 1;
    else if (p.availableStock <= 2) lowStockCount += 1;
  }
  return {
    version: snapshot.version,
    isSyntheticDemo: true,
    disclaimer: snapshot.disclaimer,
    sellerCount: snapshot.sellers.length,
    categoryCount: snapshot.categories.length,
    productCount: snapshot.products.length,
    bySeller,
    lowStockCount,
    soldOutCount,
    sampleOrderCount: snapshot.sampleOrders.length,
    campaignCount: snapshot.campaigns.length,
  };
}
