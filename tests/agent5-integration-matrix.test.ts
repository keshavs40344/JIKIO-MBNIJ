import { describe, expect, it } from "vitest";
import {
  IdempotencyStore,
  StockReleaseGuard,
  buildCommerceFixture,
  canonicalRequestFingerprint,
  isVisibleOnChannel,
  validateAndConsolidateCart,
} from "../src/commerce/commerce-contracts.js";
import { candidateFor, lexicalScore, queryWords } from "../src/storefront/search-lexical.js";
import { buildSareeFitGuidance } from "../src/storefront/fit-guidance.js";
import { SupportCaseStore } from "../src/service/support-cases.js";
import {
  AuditableJournal,
  allocatePaiseProportionally,
  exportFormulaSafeCsv,
  reconcileOrders,
} from "../src/finance/ledger-reconciliation.js";
import { FulfilmentStatus, OrderPaymentStatus } from "../src/types/marketplace.js";

describe("Agent 5: End-to-end cross-agent integration matrix", () => {
  it("executes discovery -> fit -> cart -> idempotent checkout -> support -> owner decision -> paise ledger & reconciliation", () => {
    // 1. Fixture & Discovery (Agent 1 + Agent 2)
    const { sellerA, sellerB, variants } = buildCommerceFixture();
    const icmLastUnit = variants.find((v) => v.id === "var_icm_last_unit")!;
    const kashiSame = variants.find((v) => v.id === "var_second_seller_same_title")!;
    const shopOnly = variants.find((v) => v.id === "var_icm_shop_only")!;

    expect(isVisibleOnChannel(shopOnly, "MARKETPLACE")).toBe(false);
    expect(isVisibleOnChannel(shopOnly, "STOREFRONT", sellerA.id)).toBe(true);

    const hindiTerms = queryWords("मिथिला साड़ी");
    const scoreA = lexicalScore(
      hindiTerms,
      candidateFor(
        { id: icmLastUnit.productId, title: icmLastUnit.title, description: "Handloom Mithila weave", fabricMaterial: "Tussar Silk" },
        sellerA.name
      )
    );
    expect(scoreA).toBeGreaterThan(0);

    // 2. Fit guidance
    const fit = buildSareeFitGuidance({ lengthCm: 550, widthCm: 112, blousePieceIncluded: true }, "in");
    expect(fit.available).toBe(true);
    expect(fit.length).toBe(216.54);

    // 3. Cart & Idempotent Checkout (Agent 1)
    const consolidated = validateAndConsolidateCart([
      { variantId: icmLastUnit.id, quantity: 1 },
      { variantId: kashiSame.id, quantity: 1 },
    ]);
    expect(consolidated.ok).toBe(true);

    const idem = new IdempotencyStore<{ orderId: string; totalPaise: number }>();
    const totalPaise = icmLastUnit.pricePaise + kashiSame.pricePaise;
    const fp = canonicalRequestFingerprint({ items: consolidated.items, totalPaise });
    idem.save("cust_alpha", "create-order", "checkout-e2e-1", fp, { orderId: "ord_e2e_1", totalPaise });
    const replay = idem.lookup("cust_alpha", "create-order", "checkout-e2e-1", fp);
    expect(replay.kind).toBe("REPLAY");
    expect(idem.lookup("cust_beta", "create-order", "checkout-e2e-1", fp).kind).toBe("MISS");

    // 4. Support Case with private-note isolation (Agent 3)
    const cases = new SupportCaseStore();
    const opened = cases.createCase({
      customerId: "cust_alpha",
      sellerId: sellerA.id,
      orderId: "ord_e2e_1",
      subOrderId: "sub_icm_1",
      orderItemId: "item_icm_1",
      quantity: 1,
      issueType: "RETURN_REQUEST",
      description: "Color shade slightly darker than expected.",
      idempotencyKey: "ret-e2e-1",
    });
    const withNote = cases.addMessage({
      caseId: opened.supportCase.id,
      actorId: "seller_a_user",
      actorRole: "SELLER",
      actorSellerId: sellerA.id,
      body: "INTERNAL: QC batch check pending",
      visibility: "INTERNAL_STAFF_ONLY",
    });
    expect(
      cases.getCaseForActor(opened.supportCase.id, "cust_alpha", "CUSTOMER")?.messages.some((m) =>
        m.body.includes("INTERNAL:")
      )
    ).toBe(false);
    expect(cases.getCaseForActor(opened.supportCase.id, "cust_beta", "CUSTOMER")).toBeNull();

    const approved = cases.decideCase({
      caseId: opened.supportCase.id,
      expectedVersion: withNote.version,
      actorId: "owner_1",
      actorRole: "OWNER",
      decision: "APPROVED",
      reason: "Return approved per policy",
    });
    expect(approved.history[0].requiresFinanceRefundReview).toBe(true);
    expect(approved.history[0].requiresInventoryReview).toBe(true);

    // 5. Stock release guard (Agent 1) + Late payment check
    const guard = new StockReleaseGuard();
    expect(guard.tryRelease("sub_icm_1", icmLastUnit.id, 1, "CANCELLED").restoredUnits).toBe(1);
    expect(guard.tryRelease("sub_icm_1", icmLastUnit.id, 1, "CANCELLED").restoredUnits).toBe(0);
    expect(
      guard.evaluatePaymentSuccess(OrderPaymentStatus.PENDING, FulfilmentStatus.CANCELLED).action
    ).toBe("LATE_SUCCESS_RECONCILIATION");

    // 6. Paise-exact discount split, Journal, Reconciliation & CSV (Agent 4)
    const discountSplit = allocatePaiseProportionally(501, [
      { key: sellerA.id, weight: icmLastUnit.pricePaise },
      { key: sellerB.id, weight: kashiSame.pricePaise },
    ]);
    expect(discountSplit[sellerA.id] + discountSplit[sellerB.id]).toBe(501);

    const journal = new AuditableJournal();
    journal.append({
      sourceRef: "e2e:sale:icm",
      sellerId: sellerA.id,
      orderId: "ord_e2e_1",
      currency: "INR",
      entryType: "SALE_CREDIT",
      deltaPaise: icmLastUnit.pricePaise,
      actorId: "system",
      note: "ICM sale",
    });
    journal.append({
      sourceRef: "e2e:sale:kashi",
      sellerId: sellerB.id,
      orderId: "ord_e2e_1",
      currency: "INR",
      entryType: "SALE_CREDIT",
      deltaPaise: kashiSame.pricePaise,
      actorId: "system",
      note: "Kashi sale",
    });
    const recon = reconcileOrders([
      { reference: "ord_e2e_1", orderTotalPaise: totalPaise, capturedPaymentPaise: totalPaise, journalNetPaise: totalPaise, payoutTotalPaise: 0 },
    ]);
    expect(recon.balanced).toBe(true);

    const csv = exportFormulaSafeCsv(["Order", "Note"], [["ord_e2e_1", "+cmd"]]);
    expect(csv).toContain("'+cmd");
  });
});
