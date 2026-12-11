import { describe, expect, it } from "vitest";
import { discoveryScanLimit, rankDeliveredSales, verifiedTrendingProviders } from "../src/storefront/trending.js";

describe("organic Trending", () => {
  it("requires three distinct buyers and ranks by quantity", () => {
    const purchases = [
      ...["first", "second", "third"].flatMap(buyerId => [
        { productId: "sari", buyerId, quantity: 2 }, { productId: "kurta", buyerId, quantity: 1 },
      ]),
      ...Array.from({ length: 8 }, () => ({ productId: "dupatta", buyerId: "one-buyer", quantity: 3 })),
    ];
    expect(rankDeliveredSales(purchases)).toEqual(["sari", "kurta"]);
  });

  it("does not rank an incomplete scan or allow known simulation providers", () => {
    const large = Array.from({ length: discoveryScanLimit + 1 }, (_, i) =>
      ({ productId: "sari", buyerId: String(i), quantity: 1 }));
    expect(rankDeliveredSales(large)).toEqual([]);
    expect(verifiedTrendingProviders("PAYTM, demo, DIRECT, fixture, Fixture, sandbox, bad name")).toEqual(["FIXTURE"]);
  });
});
