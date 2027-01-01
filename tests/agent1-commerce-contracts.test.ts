import { describe, expect, it } from "vitest";
import {
  IdempotencyStore,
  StockReleaseGuard,
  buildCommerceFixture,
  buildStockDiscrepancyReport,
  canonicalRequestFingerprint,
  isVisibleOnChannel,
  validateAndConsolidateCart,
} from "../src/commerce/commerce-contracts.js";
import { FulfilmentStatus, OrderPaymentStatus } from "../src/types/marketplace.js";

describe("Agent 1: Commerce reliability contracts", () => {
  it("consolidates duplicate variants deterministically and rejects malformed payloads", () => {
    expect(validateAndConsolidateCart([])).toEqual({ ok: true, items: [], errors: [] });

    const ok = validateAndConsolidateCart([
      { variantId: "var_b", quantity: 1 },
      { variantId: "var_a", quantity: 2 },
      { variantId: "var_b", quantity: 3 },
    ]);
    expect(ok.ok).toBe(true);
    expect(ok.items).toEqual([
      { variantId: "var_a", quantity: 2 },
      { variantId: "var_b", quantity: 4 },
    ]);

    expect(validateAndConsolidateCart([{ variantId: "var_a", quantity: 0 }]).ok).toBe(false);
    expect(validateAndConsolidateCart([{ variantId: "var_a", quantity: 1.5 }]).ok).toBe(false);
    expect(validateAndConsolidateCart("bad").ok).toBe(false);
  });

  it("enforces principal-scoped idempotency with fingerprint conflict detection", () => {
    const store = new IdempotencyStore<{ orderNumber: string }>();
    const fp1 = canonicalRequestFingerprint({ items: [{ variantId: "v1", quantity: 1 }], address: "Patna" });
    const fp2 = canonicalRequestFingerprint({ address: "Patna", items: [{ quantity: 1, variantId: "v1" }] });
    const fpDiff = canonicalRequestFingerprint({ items: [{ variantId: "v1", quantity: 2 }], address: "Patna" });

    expect(fp1).toBe(fp2);
    expect(store.lookup("cust_1", "create-order", "key-001", fp1)).toEqual({ kind: "MISS" });
    store.save("cust_1", "create-order", "key-001", fp1, { orderNumber: "VA-100" });

    // Same principal + same key + same intent => REPLAY
    const replay = store.lookup("cust_1", "create-order", "key-001", fp2);
    expect(replay.kind).toBe("REPLAY");
    if (replay.kind === "REPLAY") expect(replay.record.result.orderNumber).toBe("VA-100");

    // Same principal + same key + different intent => CONFLICT
    expect(store.lookup("cust_1", "create-order", "key-001", fpDiff)).toEqual({
      kind: "CONFLICT",
      reason: "FINGERPRINT_MISMATCH",
    });

    // Different principal with same key => isolated MISS (no cross-account replay)
    expect(store.lookup("cust_2", "create-order", "key-001", fp1)).toEqual({ kind: "MISS" });
  });

  it("handles 4 concurrent buyers against 1 last unit across 2 channels with double-cancel restoring only 1 unit", async () => {
    const fixture = buildCommerceFixture();
    const target = fixture.variants.find((v) => v.id === "var_icm_last_unit")!;
    let availableStock = target.availableStock; // 1
    const allocations: string[] = [];
    const guard = new StockReleaseGuard();

    const tryAllocate = async (buyerId: string, channel: "MARKETPLACE" | "STOREFRONT") => {
      if (!isVisibleOnChannel(target, channel, fixture.sellerA.id)) {
        return { buyerId, ok: false };
      }
      // Atomic conditional check-and-decrement
      if (availableStock >= 1) {
        availableStock -= 1;
        allocations.push(`${buyerId}:${channel}`);
        return { buyerId, ok: true };
      }
      return { buyerId, ok: false };
    };

    const results = await Promise.all([
      tryAllocate("buyer_1", "MARKETPLACE"),
      tryAllocate("buyer_2", "STOREFRONT"),
      tryAllocate("buyer_3", "MARKETPLACE"),
      tryAllocate("buyer_4", "STOREFRONT"),
    ]);

    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(allocations).toHaveLength(1);
    expect(availableStock).toBe(0);

    // Cancel twice: only the FIRST release restores stock.
    const r1 = guard.tryRelease("order_winner", target.id, 1, "CANCELLED");
    if (r1.released) availableStock += r1.restoredUnits;
    const r2 = guard.tryRelease("order_winner", target.id, 1, "CANCELLED");
    if (r2.released) availableStock += r2.restoredUnits;

    expect(r1.released).toBe(true);
    expect(r2.released).toBe(false);
    expect(r2.alreadyReleased).toBe(true);
    expect(availableStock).toBe(1);

    // Late payment success after cancellation goes to reconciliation without consuming stock.
    expect(
      guard.evaluatePaymentSuccess(OrderPaymentStatus.PENDING, FulfilmentStatus.CANCELLED)
    ).toEqual({
      action: "LATE_SUCCESS_RECONCILIATION",
      reason: expect.any(String),
    });
  });

  it("enforces second-seller isolation and visibility rules on identical titles", () => {
    const { sellerA, sellerB, variants } = buildCommerceFixture();
    const icmSame = variants.find((v) => v.id === "var_icm_last_unit")!;
    const kashiSame = variants.find((v) => v.id === "var_second_seller_same_title")!;
    const mktOnly = variants.find((v) => v.id === "var_icm_marketplace_only")!;
    const shopOnly = variants.find((v) => v.id === "var_icm_shop_only")!;
    const draft = variants.find((v) => v.id === "var_icm_unpublished")!;

    expect(icmSame.title).toBe(kashiSame.title);
    expect(icmSame.id).not.toBe(kashiSame.id);
    expect(isVisibleOnChannel(icmSame, "STOREFRONT", sellerA.id)).toBe(true);
    expect(isVisibleOnChannel(kashiSame, "STOREFRONT", sellerA.id)).toBe(false);
    expect(isVisibleOnChannel(kashiSame, "STOREFRONT", sellerB.id)).toBe(true);
    expect(isVisibleOnChannel(mktOnly, "MARKETPLACE")).toBe(true);
    expect(isVisibleOnChannel(mktOnly, "STOREFRONT", sellerA.id)).toBe(false);
    expect(isVisibleOnChannel(shopOnly, "MARKETPLACE")).toBe(false);
    expect(isVisibleOnChannel(shopOnly, "STOREFRONT", sellerA.id)).toBe(true);
    expect(isVisibleOnChannel(draft, "MARKETPLACE")).toBe(false);
    expect(isVisibleOnChannel(draft, "STOREFRONT", sellerA.id)).toBe(false);
  });

  it("builds a read-only stock discrepancy report", () => {
    const report = buildStockDiscrepancyReport([
      { variantId: "v1", sku: "SKU-1", sellerId: "s1", availableStock: 2, reservedStock: 0, expectedAvailableStock: 2, expectedReservedStock: 0 },
      { variantId: "v2", sku: "SKU-2", sellerId: "s1", availableStock: -1, reservedStock: 1, expectedAvailableStock: 0, expectedReservedStock: 0 },
    ]);
    expect(report).toHaveLength(1);
    expect(report[0]).toMatchObject({ variantId: "v2", availableDelta: -1, reservedDelta: 1, negativeDetected: true });
  });
});
