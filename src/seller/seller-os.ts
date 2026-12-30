/**
 * Agent 2: Seller Business Operating System & Store Builder Contracts.
 * Never fabricates velocity or forecast numbers when insufficient data exists.
 */

export interface InventorySkuInput {
  sku: string;
  availableStock: number;
  dailySalesVelocity?: number | null;
  lowStockThreshold?: number;
}

export interface StockAlertItem {
  sku: string;
  availableStock: number;
  severity: "OUT_OF_STOCK" | "CRITICAL" | "LOW";
  daysOfCover: number | null;
}

export function buildSellerStockAlerts(skus: InventorySkuInput[]): StockAlertItem[] {
  const alerts: StockAlertItem[] = [];
  for (const item of skus) {
    const threshold = item.lowStockThreshold ?? 3;
    if (item.availableStock > threshold) continue;
    const velocity = item.dailySalesVelocity;
    const daysOfCover =
      typeof velocity === "number" && velocity > 0
        ? Math.floor(item.availableStock / velocity)
        : null;
    alerts.push({
      sku: item.sku,
      availableStock: item.availableStock,
      severity:
        item.availableStock === 0 ? "OUT_OF_STOCK" : item.availableStock === 1 ? "CRITICAL" : "LOW",
      daysOfCover,
    });
  }
  return alerts.sort((a, b) => a.availableStock - b.availableStock || a.sku.localeCompare(b.sku));
}

export interface StoreBuilderConfig {
  sellerId: string;
  storeName: string;
  tagline: string;
  themePreset: "HERITAGE_FOREST" | "SANDSTONE_ATELIER" | "IVORY_EDITORIAL";
  seoTitle: string;
  seoDescription: string;
  featuredSections: string[];
}

export function validateStoreBuilderConfig(input: StoreBuilderConfig): {
  ok: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!input.sellerId.trim()) errors.push("sellerId is required.");
  if (!input.storeName.trim() || input.storeName.length > 80) errors.push("storeName must be 1-80 chars.");
  if (input.tagline.length > 160) errors.push("tagline must be 160 chars or fewer.");
  if (input.seoTitle.length > 70) errors.push("seoTitle must be 70 chars or fewer.");
  if (input.seoDescription.length > 160) errors.push("seoDescription must be 160 chars or fewer.");
  if (!["HERITAGE_FOREST", "SANDSTONE_ATELIER", "IVORY_EDITORIAL"].includes(input.themePreset)) {
    errors.push("Unsupported theme preset.");
  }
  if (input.featuredSections.length > 8) errors.push("Maximum 8 featured sections allowed.");
  return { ok: errors.length === 0, errors };
}

export function computeSellerCommissionBreakdownPaise(grossSalesPaise: number, commissionRate: number) {
  if (!Number.isSafeInteger(grossSalesPaise) || grossSalesPaise < 0) {
    throw new Error("grossSalesPaise must be a non-negative integer.");
  }
  if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 1) {
    throw new Error("commissionRate must be between 0 and 1.");
  }
  const commissionPaise = Math.round(grossSalesPaise * commissionRate);
  return {
    grossSalesPaise,
    commissionRate,
    commissionPaise,
    netProceedsPaise: grossSalesPaise - commissionPaise,
  };
}
