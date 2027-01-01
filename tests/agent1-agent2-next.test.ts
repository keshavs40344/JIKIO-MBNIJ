import { describe, expect, it } from "vitest";
import { buildCheckoutRecoveryDiff, isReservationExpired } from "../src/commerce/commerce-contracts.js";
import {
  applyDiscoveryFilters,
  buildRemovableFilterChips,
  parseDiscoveryFilters,
  serializeDiscoveryFilters,
  type ComparableProduct,
} from "../src/storefront/fit-guidance.js";

describe("Agent 1 & Agent 2 next additions", () => {
  it("builds checkout recovery diff preserving cart and reporting changed lines & new total", () => {
    const recovery = buildCheckoutRecoveryDiff(
      [
        { variantId: "v_price", quantity: 1, expectedUnitPricePaise: 100000 },
        { variantId: "v_stock", quantity: 3, expectedUnitPricePaise: 50000 },
        { variantId: "v_gone", quantity: 1, expectedUnitPricePaise: 80000 },
      ],
      [
        { variantId: "v_price", productTitle: "Mithila Saree", unitPricePaise: 120000, availableStock: 2, purchasable: true },
        { variantId: "v_stock", productTitle: "Tussar Dupatta", unitPricePaise: 50000, availableStock: 1, purchasable: true },
      ]
    );

    expect(recovery.canResubmitAsIs).toBe(false);
    expect(recovery.requiresCustomerReview).toBe(true);
    expect(recovery.preservedCartLines).toHaveLength(3);
    expect(recovery.changedLines.map((c) => c.reason)).toEqual([
      "PRICE_CHANGED",
      "INSUFFICIENT_STOCK",
      "UNAVAILABLE",
    ]);
    // Adjusted total: 1 * 120000 + 1 * 50000 + 0 = 170000
    expect(recovery.adjustedTotalPaise).toBe(170000);

    const t0 = new Date("2026-12-30T10:00:00Z");
    expect(isReservationExpired(new Date("2026-12-30T10:05:00Z"), t0)).toBe(false);
    expect(isReservationExpired(new Date("2026-12-30T09:59:59Z"), t0)).toBe(true);
  });

  it("serializes, parses, builds removable chips, and applies multi-facet discovery filters", () => {
    const catalog: ComparableProduct[] = [
      { id: "p1", title: "Mithila Tussar Saree", sellerId: "s1", sellerStoreName: "ICM", categoryId: "cat_ethnic", fabricMaterial: "Tussar Silk", occasion: "Festive", pricePaise: 1250000, inStock: true, colorNames: ["Ivory"] },
      { id: "p2", title: "Kashi Cotton Kurta", sellerId: "s2", sellerStoreName: "Kashi", categoryId: "cat_men", fabricMaterial: "Cotton", occasion: "Casual", pricePaise: 250000, inStock: true, colorNames: ["White"] },
      { id: "p3", title: "Sold-out Tussar Saree", sellerId: "s1", sellerStoreName: "ICM", categoryId: "cat_ethnic", fabricMaterial: "Tussar Silk", occasion: "Festive", pricePaise: 990000, inStock: false, colorNames: ["Ivory"] },
    ];

    const filters = {
      fabric: "Tussar Silk",
      color: "Ivory",
      inStockOnly: true,
      sortBy: "price_asc" as const,
    };
    const qs = serializeDiscoveryFilters(filters);
    expect(parseDiscoveryFilters(qs)).toEqual(filters);

    const chips = buildRemovableFilterChips(filters);
    expect(chips.map((c) => c.label)).toEqual(["Fabric: Tussar Silk", "Colour: Ivory", "In stock only"]);
    expect(chips[0].resetQuery).not.toContain("fabric=");

    const filtered = applyDiscoveryFilters(catalog, filters);
    expect(filtered.total).toBe(1);
    expect(filtered.items[0].id).toBe("p1");
    expect(filtered.zeroResultRecovery).toBe(false);

    const empty = applyDiscoveryFilters(catalog, { fabric: "Denim" });
    expect(empty.total).toBe(0);
    expect(empty.zeroResultRecovery).toBe(true);
  });
});
