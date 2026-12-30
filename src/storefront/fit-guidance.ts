export type MeasurementUnit = "cm" | "in";

const CM_PER_INCH = 2.54;

export function cmToInches(cm: number): number {
  if (!Number.isFinite(cm) || cm < 0) throw new Error("Measurement must be a non-negative finite number.");
  return Math.round((cm / CM_PER_INCH) * 100) / 100;
}

export function inchesToCm(inches: number): number {
  if (!Number.isFinite(inches) || inches < 0) throw new Error("Measurement must be a non-negative finite number.");
  return Math.round(inches * CM_PER_INCH * 100) / 100;
}

export function convertMeasurement(value: number, from: MeasurementUnit, to: MeasurementUnit): number {
  if (from === to) return value;
  return from === "cm" ? cmToInches(value) : inchesToCm(value);
}

export interface SareeMeasurementsInput {
  lengthCm?: number | null;
  widthCm?: number | null;
  blousePieceIncluded?: boolean | null;
  blouseLengthCm?: number | null;
}

export interface SareeFitGuidanceView {
  available: boolean;
  unit: MeasurementUnit;
  length: number | null;
  width: number | null;
  blousePieceIncluded: boolean | null;
  blouseLength: number | null;
  message: string;
}

/**
 * Formats saree fit dimensions from real catalogue fields only.
 * Never fabricates dimensions or fit guarantees when data is missing.
 */
export function buildSareeFitGuidance(
  input: SareeMeasurementsInput | null | undefined,
  unit: MeasurementUnit = "cm"
): SareeFitGuidanceView {
  const hasLength = typeof input?.lengthCm === "number" && input.lengthCm > 0;
  const hasWidth = typeof input?.widthCm === "number" && input.widthCm > 0;
  const hasBlouse = typeof input?.blouseLengthCm === "number" && input.blouseLengthCm > 0;

  if (!hasLength && !hasWidth && input?.blousePieceIncluded == null && !hasBlouse) {
    return {
      available: false,
      unit,
      length: null,
      width: null,
      blousePieceIncluded: null,
      blouseLength: null,
      message: "Measurements are unavailable for this listing. Contact the seller before ordering.",
    };
  }

  return {
    available: true,
    unit,
    length: hasLength ? convertMeasurement(input!.lengthCm!, "cm", unit) : null,
    width: hasWidth ? convertMeasurement(input!.widthCm!, "cm", unit) : null,
    blousePieceIncluded: input?.blousePieceIncluded ?? null,
    blouseLength: hasBlouse ? convertMeasurement(input!.blouseLengthCm!, "cm", unit) : null,
    message: "Measurements are supplier-provided; minor handloom variations may occur.",
  };
}

export interface ComparableProduct {
  id: string;
  title: string;
  sellerId: string;
  sellerStoreName: string;
  categoryId: string;
  fabricMaterial: string;
  occasion: string;
  pricePaise: number;
  inStock: boolean;
  colorNames: string[];
}

export const MAX_COMPARE_ITEMS = 3;

export function buildComparisonTable(products: ComparableProduct[]) {
  if (products.length > MAX_COMPARE_ITEMS) {
    throw new Error(`You can compare up to ${MAX_COMPARE_ITEMS} products at a time.`);
  }
  const uniqueIds = new Set(products.map((p) => p.id));
  if (uniqueIds.size !== products.length) {
    throw new Error("Duplicate products cannot be compared.");
  }
  return {
    count: products.length,
    attributes: ["sellerStoreName", "fabricMaterial", "occasion", "pricePaise", "inStock", "colorNames"] as const,
    columns: products.map((p) => ({
      id: p.id,
      title: p.title,
      sellerId: p.sellerId,
      sellerStoreName: p.sellerStoreName,
      fabricMaterial: p.fabricMaterial || "Not specified",
      occasion: p.occasion || "Not specified",
      pricePaise: p.pricePaise,
      inStock: p.inStock,
      colorNames: p.colorNames,
    })),
  };
}

export interface RecommendationResult {
  product: ComparableProduct;
  reason: string;
  score: number;
}

/**
 * Deterministic catalogue-attribute recommendations (zero third-party tracking).
 */
export function recommendRelatedProducts(
  target: ComparableProduct,
  candidates: ComparableProduct[],
  limit = 3
): RecommendationResult[] {
  const targetFabric = target.fabricMaterial.trim().toLowerCase();
  const targetOccasion = target.occasion.trim().toLowerCase();

  return candidates
    .filter((c) => c.id !== target.id && c.inStock)
    .map((product) => {
      let score = 0;
      const reasons: string[] = [];
      if (product.categoryId === target.categoryId) {
        score += 3;
        reasons.push("same category");
      }
      if (targetFabric && product.fabricMaterial.trim().toLowerCase() === targetFabric) {
        score += 4;
        reasons.push(`matching ${product.fabricMaterial} fabric`);
      }
      if (targetOccasion && product.occasion.trim().toLowerCase() === targetOccasion) {
        score += 2;
        reasons.push(`suited for ${product.occasion}`);
      }
      if (score === 0) {
        reasons.push("in-stock catalogue pick");
      }
      return { product, score, reason: reasons.join(" · ") };
    })
    .sort((a, b) => b.score - a.score || (a.product.id < b.product.id ? -1 : 1))
    .slice(0, limit);
}

// ----------------------------------------------------------------------------
// Agent 2 (Next Addition): Shareable multi-facet filters & removable chips
// ----------------------------------------------------------------------------

export type DiscoverySort = "relevance" | "price_asc" | "price_desc";

export interface DiscoveryFilterState {
  fabric?: string;
  occasion?: string;
  color?: string;
  minPricePaise?: number;
  maxPricePaise?: number;
  inStockOnly?: boolean;
  sortBy?: DiscoverySort;
}

export interface RemovableFilterChip {
  key: keyof DiscoveryFilterState;
  label: string;
  resetQuery: string;
}

export function serializeDiscoveryFilters(filters: DiscoveryFilterState): string {
  const params = new URLSearchParams();
  if (filters.fabric?.trim()) params.set("fabric", filters.fabric.trim());
  if (filters.occasion?.trim()) params.set("occasion", filters.occasion.trim());
  if (filters.color?.trim()) params.set("color", filters.color.trim());
  if (typeof filters.minPricePaise === "number" && Number.isSafeInteger(filters.minPricePaise) && filters.minPricePaise >= 0) {
    params.set("minPrice", String(filters.minPricePaise));
  }
  if (typeof filters.maxPricePaise === "number" && Number.isSafeInteger(filters.maxPricePaise) && filters.maxPricePaise >= 0) {
    params.set("maxPrice", String(filters.maxPricePaise));
  }
  if (filters.inStockOnly) params.set("inStock", "1");
  if (filters.sortBy && filters.sortBy !== "relevance") params.set("sort", filters.sortBy);
  params.sort();
  return params.toString();
}

export function parseDiscoveryFilters(queryString: string): DiscoveryFilterState {
  const params = new URLSearchParams(queryString.startsWith("?") ? queryString.slice(1) : queryString);
  const out: DiscoveryFilterState = {};
  const fabric = params.get("fabric")?.trim();
  const occasion = params.get("occasion")?.trim();
  const color = params.get("color")?.trim();
  if (fabric) out.fabric = fabric;
  if (occasion) out.occasion = occasion;
  if (color) out.color = color;

  const minRaw = params.get("minPrice");
  if (minRaw !== null && /^\d+$/.test(minRaw)) out.minPricePaise = Number(minRaw);
  const maxRaw = params.get("maxPrice");
  if (maxRaw !== null && /^\d+$/.test(maxRaw)) out.maxPricePaise = Number(maxRaw);
  if (params.get("inStock") === "1") out.inStockOnly = true;

  const sort = params.get("sort");
  if (sort === "price_asc" || sort === "price_desc" || sort === "relevance") {
    out.sortBy = sort;
  }
  return out;
}

export function buildRemovableFilterChips(filters: DiscoveryFilterState): RemovableFilterChip[] {
  const chips: RemovableFilterChip[] = [];
  const push = (key: keyof DiscoveryFilterState, label: string) => {
    const next: DiscoveryFilterState = { ...filters };
    delete next[key];
    chips.push({ key, label, resetQuery: serializeDiscoveryFilters(next) });
  };
  if (filters.fabric) push("fabric", `Fabric: ${filters.fabric}`);
  if (filters.occasion) push("occasion", `Occasion: ${filters.occasion}`);
  if (filters.color) push("color", `Colour: ${filters.color}`);
  if (filters.minPricePaise !== undefined) push("minPricePaise", `Min ₹${(filters.minPricePaise / 100).toFixed(0)}`);
  if (filters.maxPricePaise !== undefined) push("maxPricePaise", `Max ₹${(filters.maxPricePaise / 100).toFixed(0)}`);
  if (filters.inStockOnly) push("inStockOnly", "In stock only");
  return chips;
}

export function applyDiscoveryFilters(
  products: ComparableProduct[],
  filters: DiscoveryFilterState
): { items: ComparableProduct[]; total: number; zeroResultRecovery: boolean } {
  const fabric = filters.fabric?.trim().toLowerCase();
  const occasion = filters.occasion?.trim().toLowerCase();
  const color = filters.color?.trim().toLowerCase();

  let items = products.filter((p) => {
    if (fabric && p.fabricMaterial.trim().toLowerCase() !== fabric) return false;
    if (occasion && p.occasion.trim().toLowerCase() !== occasion) return false;
    if (color && !p.colorNames.some((c) => c.trim().toLowerCase() === color)) return false;
    if (filters.minPricePaise !== undefined && p.pricePaise < filters.minPricePaise) return false;
    if (filters.maxPricePaise !== undefined && p.pricePaise > filters.maxPricePaise) return false;
    if (filters.inStockOnly && !p.inStock) return false;
    return true;
  });

  if (filters.sortBy === "price_asc") {
    items = [...items].sort((a, b) => a.pricePaise - b.pricePaise || (a.id < b.id ? -1 : 1));
  } else if (filters.sortBy === "price_desc") {
    items = [...items].sort((a, b) => b.pricePaise - a.pricePaise || (a.id < b.id ? -1 : 1));
  }

  return {
    items,
    total: items.length,
    zeroResultRecovery: items.length === 0 && Object.keys(filters).length > 0,
  };
}
