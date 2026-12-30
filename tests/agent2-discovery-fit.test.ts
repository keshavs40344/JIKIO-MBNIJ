import { describe, expect, it } from "vitest";
import { candidateFor, lexicalScore, queryWords } from "../src/storefront/search-lexical.js";
import {
  buildComparisonTable,
  buildSareeFitGuidance,
  cmToInches,
  inchesToCm,
  recommendRelatedProducts,
  type ComparableProduct,
} from "../src/storefront/fit-guidance.js";

describe("Agent 2: Multilingual fashion discovery & fit guidance", () => {
  it("normalizes Hindi Devanagari and Romanized queries consistently", () => {
    expect(queryWords("साड़ी")).toEqual(["sari"]);
    expect(queryWords("saree")).toEqual(["sari"]);
    expect(queryWords("मधुबनी तसर साड़ी")).toEqual(["madhubani", "tussar", "sari"]);
    expect(queryWords("मिथिला दुपट्टा")).toEqual(["mithila", "dupatta"]);

    const exact = candidateFor(
      {
        id: "p1",
        title: "Madhubani Tussar Saree",
        description: "Handpainted Mithila heritage weave",
        fabricMaterial: "Tussar Silk",
        occasion: "Festive",
      },
      "ICM Madhubani Atelier"
    );
    const weak = candidateFor(
      {
        id: "p2",
        title: "Cotton Kurta",
        description: "Inspired by Madhubani border motifs",
        fabricMaterial: "Cotton",
        occasion: "Casual",
      },
      "Other Seller"
    );

    const terms = queryWords("मधुबनी");
    expect(lexicalScore(terms, exact)).toBeGreaterThan(lexicalScore(terms, weak));
  });

  it("converts cm and inches cleanly and handles missing saree measurements without guessing", () => {
    expect(cmToInches(550)).toBe(216.54);
    expect(Math.abs(inchesToCm(cmToInches(550)) - 550)).toBeLessThanOrEqual(0.05);

    const missing = buildSareeFitGuidance(null, "cm");
    expect(missing.available).toBe(false);
    expect(missing.length).toBeNull();
    expect(missing.message).toContain("unavailable");

    const present = buildSareeFitGuidance({ lengthCm: 550, widthCm: 112, blousePieceIncluded: true, blouseLengthCm: 80 }, "in");
    expect(present.available).toBe(true);
    expect(present.length).toBe(216.54);
    expect(present.blousePieceIncluded).toBe(true);
  });

  it("compares up to 3 products and produces deterministic attribute-based recommendations", () => {
    const items: ComparableProduct[] = [
      { id: "p1", title: "Mithila Tussar Saree", sellerId: "s1", sellerStoreName: "ICM", categoryId: "cat_ethnic", fabricMaterial: "Tussar Silk", occasion: "Festive", pricePaise: 1250000, inStock: true, colorNames: ["Ivory"] },
      { id: "p2", title: "Banarasi Silk Saree", sellerId: "s2", sellerStoreName: "Kashi", categoryId: "cat_ethnic", fabricMaterial: "Tussar Silk", occasion: "Wedding", pricePaise: 1400000, inStock: true, colorNames: ["Crimson"] },
      { id: "p3", title: "Cotton Kurta", sellerId: "s2", sellerStoreName: "Kashi", categoryId: "cat_men", fabricMaterial: "Cotton", occasion: "Casual", pricePaise: 250000, inStock: true, colorNames: ["White"] },
      { id: "p4", title: "Sold-out Saree", sellerId: "s1", sellerStoreName: "ICM", categoryId: "cat_ethnic", fabricMaterial: "Tussar Silk", occasion: "Festive", pricePaise: 990000, inStock: false, colorNames: ["Gold"] },
    ];

    const table = buildComparisonTable(items.slice(0, 3));
    expect(table.count).toBe(3);
    expect(() => buildComparisonTable(items)).toThrow(/up to 3/);

    const recs = recommendRelatedProducts(items[0], items, 2);
    expect(recs[0].product.id).toBe("p2");
    expect(recs[0].reason).toContain("Tussar Silk");
    expect(recs.some((r) => r.product.id === "p4")).toBe(false); // sold-out excluded
  });
});
