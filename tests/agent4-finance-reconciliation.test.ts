import { describe, expect, it } from "vitest";
import {
  AuditableJournal,
  allocatePaiseProportionally,
  exportFormulaSafeCsv,
  paiseToRupees,
  reconcileOrders,
} from "../src/finance/ledger-reconciliation.js";

describe("Agent 4: Seller finance & reconciliation", () => {
  it("allocates residual paise deterministically with zero rounding loss", () => {
    const shares = allocatePaiseProportionally(1000, [
      { key: "seller_icm", weight: 1 },
      { key: "seller_kashi", weight: 1 },
      { key: "seller_third", weight: 1 },
    ]);
    const total = Object.values(shares).reduce((a, b) => a + b, 0);
    expect(total).toBe(1000);
    expect(shares).toEqual({ seller_icm: 334, seller_kashi: 333, seller_third: 333 });
    expect(paiseToRupees(1250050)).toBe("12500.50");
  });

  it("maintains idempotent append-only journal and exact seller statement after replay & reversal", () => {
    const journal = new AuditableJournal();

    const sale = journal.append({
      sourceRef: "sale:ord_1:seller_icm",
      sellerId: "seller_icm",
      orderId: "ord_1",
      currency: "INR",
      entryType: "SALE_CREDIT",
      deltaPaise: 1250000,
      actorId: "system",
      note: "Mithila Tussar Saree sale",
    });
    expect(sale.appended).toBe(true);

    // Replay duplicate event => ignored
    const replay = journal.append({
      sourceRef: "sale:ord_1:seller_icm",
      sellerId: "seller_icm",
      orderId: "ord_1",
      currency: "INR",
      entryType: "SALE_CREDIT",
      deltaPaise: 1250000,
      actorId: "system",
      note: "Duplicate webhook replay",
    });
    expect(replay.appended).toBe(false);

    // Platform fee debit
    journal.append({
      sourceRef: "fee:ord_1:seller_icm",
      sellerId: "seller_icm",
      orderId: "ord_1",
      currency: "INR",
      entryType: "PLATFORM_FEE_DEBIT",
      deltaPaise: -150000,
      actorId: "system",
      note: "12% marketplace fee",
    });

    // Reversal linked to original sale (partial/full correction without mutating history)
    const rev = journal.reverse(sale.entry.id, "rev:ord_1:seller_icm", "owner_1", "Confirmed return reversal");
    expect(rev.entry.reversesEntryId).toBe(sale.entry.id);

    const stmt = journal.computeSellerStatement("seller_icm", { openingBalancePaise: 500000, heldPaise: 100000 });
    expect(stmt.closingBalancePaise).toBe(350000); // 500000 + 1250000 - 150000 - 1250000
    expect(stmt.eligiblePaise).toBe(250000);
    expect(stmt.unexplainedDifferencePaise).toBe(0);

    // Second seller isolation
    const otherStmt = journal.computeSellerStatement("seller_kashi");
    expect(otherStmt.entryCount).toBe(0);
    expect(otherStmt.closingBalancePaise).toBe(0);
  });

  it("reconciles orders and flags mismatches and missing payments", () => {
    const clean = reconcileOrders([
      { reference: "VA-1", orderTotalPaise: 100000, capturedPaymentPaise: 100000, journalNetPaise: 80000, payoutTotalPaise: 20000 },
    ]);
    expect(clean.balanced).toBe(true);

    const dirty = reconcileOrders([
      { reference: "VA-2", orderTotalPaise: 100000, capturedPaymentPaise: 0, journalNetPaise: 0, payoutTotalPaise: 0 },
      { reference: "VA-3", orderTotalPaise: 100000, capturedPaymentPaise: 95000, journalNetPaise: 95000, payoutTotalPaise: 0 },
    ]);
    expect(dirty.balanced).toBe(false);
    expect(dirty.findings.map((f) => f.issue)).toEqual(["MISSING_PAYMENT", "AMOUNT_MISMATCH"]);
  });

  it("exports formula-safe CSV preserving Hindi UTF-8 text", () => {
    const csv = exportFormulaSafeCsv(
      ["Seller", "Note", "AmountINR"],
      [["मधुबनी एटेलियर", "=SUM(A1:A2)", "12500.00"]]
    );
    expect(csv).toContain("मधुबनी एटेलियर");
    expect(csv).toContain("'=SUM(A1:A2)");
  });
});
