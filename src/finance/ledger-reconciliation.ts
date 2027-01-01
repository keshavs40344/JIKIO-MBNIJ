import crypto from "node:crypto";

export type CurrencyCode = "INR";

export function assertPaise(value: number, label = "amountPaise"): number {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Invalid ${label}: must be a safe integer in minor units (paise).`);
  }
  return value;
}

export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) throw new Error("Amount in rupees must be finite.");
  return assertPaise(Math.round(rupees * 100));
}

export function paiseToRupees(paise: number): string {
  assertPaise(paise);
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  return `${sign}${(abs / 100).toFixed(2)}`;
}

/**
 * Deterministically allocates an integer paise total across positive weights
 * so that sum(allocations) === totalPaise with zero rounding loss.
 * Residual paise are assigned by largest remainder, breaking ties by key order.
 */
export function allocatePaiseProportionally(
  totalPaise: number,
  shares: { key: string; weight: number }[]
): Record<string, number> {
  assertPaise(totalPaise, "totalPaise");
  if (!shares.length) {
    if (totalPaise !== 0) throw new Error("Cannot allocate non-zero total across empty shares.");
    return {};
  }
  const totalWeight = shares.reduce((sum, s) => {
    if (!Number.isFinite(s.weight) || s.weight < 0) throw new Error(`Invalid weight for '${s.key}'.`);
    return sum + s.weight;
  }, 0);
  if (totalWeight <= 0) throw new Error("Total weight must be greater than zero.");

  const sorted = [...shares].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const raw = sorted.map((s) => {
    const exact = (totalPaise * s.weight) / totalWeight;
    const floored = Math.trunc(exact);
    return { key: s.key, floored, remainder: exact - floored };
  });

  let remaining = totalPaise - raw.reduce((sum, r) => sum + r.floored, 0);
  const byRemainder = [...raw].sort((a, b) => {
    const diff = Math.abs(b.remainder) - Math.abs(a.remainder);
    if (diff !== 0) return diff;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });

  const step = remaining >= 0 ? 1 : -1;
  for (let i = 0; i < Math.abs(remaining); i++) {
    byRemainder[i % byRemainder.length].floored += step;
  }

  const out: Record<string, number> = {};
  for (const r of raw) out[r.key] = r.floored;
  return out;
}

export type JournalEventType =
  | "SALE_CREDIT"
  | "DISCOUNT_DEBIT"
  | "PLATFORM_FEE_DEBIT"
  | "SHIPPING_REIMBURSEMENT_CREDIT"
  | "HOLD_PLACED"
  | "HOLD_RELEASED"
  | "REFUND_REVERSAL_DEBIT"
  | "PAYOUT_DISBURSEMENT_DEBIT";

export interface JournalEntry {
  id: string;
  sourceRef: string;
  sellerId: string;
  orderId: string | null;
  currency: CurrencyCode;
  entryType: JournalEventType;
  /** Signed integer paise delta to seller balance (credit > 0, debit < 0). */
  deltaPaise: number;
  actorId: string;
  note: string;
  reversesEntryId: string | null;
  occurredAt: Date;
}

/**
 * Append-only, idempotent financial journal in integer paise.
 * Paid history is NEVER mutated in place; corrections create linked reversals.
 */
export class AuditableJournal {
  private readonly entries: JournalEntry[] = [];
  private readonly sourceRefs = new Set<string>();

  append(input: Omit<JournalEntry, "id" | "reversesEntryId" | "occurredAt"> & {
    reversesEntryId?: string | null;
    occurredAt?: Date;
  }): { appended: boolean; entry: JournalEntry } {
    assertPaise(input.deltaPaise, "deltaPaise");
    if (!input.sourceRef.trim()) throw new Error("sourceRef is required for idempotency.");
    if (this.sourceRefs.has(input.sourceRef)) {
      const existing = this.entries.find((e) => e.sourceRef === input.sourceRef)!;
      return { appended: false, entry: structuredClone(existing) };
    }
    const entry: JournalEntry = {
      id: crypto.randomUUID(),
      sourceRef: input.sourceRef.trim(),
      sellerId: input.sellerId,
      orderId: input.orderId,
      currency: input.currency,
      entryType: input.entryType,
      deltaPaise: input.deltaPaise,
      actorId: input.actorId,
      note: input.note,
      reversesEntryId: input.reversesEntryId ?? null,
      occurredAt: input.occurredAt ?? new Date(),
    };
    this.entries.push(entry);
    this.sourceRefs.add(entry.sourceRef);
    return { appended: true, entry: structuredClone(entry) };
  }

  reverse(originalEntryId: string, sourceRef: string, actorId: string, note: string, occurredAt?: Date) {
    const original = this.entries.find((e) => e.id === originalEntryId);
    if (!original) throw new Error("Original journal entry not found.");
    return this.append({
      sourceRef,
      sellerId: original.sellerId,
      orderId: original.orderId,
      currency: original.currency,
      entryType: "REFUND_REVERSAL_DEBIT",
      deltaPaise: -original.deltaPaise,
      actorId,
      note,
      reversesEntryId: original.id,
      occurredAt,
    });
  }

  listForSeller(sellerId: string): JournalEntry[] {
    return this.entries.filter((e) => e.sellerId === sellerId).map((e) => structuredClone(e));
  }

  listAll(): JournalEntry[] {
    return this.entries.map((e) => structuredClone(e));
  }

  computeSellerStatement(sellerId: string, options?: { openingBalancePaise?: number; heldPaise?: number }) {
    const rows = this.entries.filter((e) => e.sellerId === sellerId);
    const openingBalancePaise = assertPaise(options?.openingBalancePaise ?? 0, "openingBalancePaise");
    const heldPaise = assertPaise(options?.heldPaise ?? 0, "heldPaise");

    let salesPaise = 0;
    let discountsPaise = 0;
    let feesPaise = 0;
    let shippingReimbursementPaise = 0;
    let reversalsPaise = 0;
    let payoutsPaise = 0;

    for (const r of rows) {
      switch (r.entryType) {
        case "SALE_CREDIT": salesPaise += r.deltaPaise; break;
        case "DISCOUNT_DEBIT": discountsPaise += r.deltaPaise; break;
        case "PLATFORM_FEE_DEBIT": feesPaise += r.deltaPaise; break;
        case "SHIPPING_REIMBURSEMENT_CREDIT": shippingReimbursementPaise += r.deltaPaise; break;
        case "REFUND_REVERSAL_DEBIT": reversalsPaise += r.deltaPaise; break;
        case "PAYOUT_DISBURSEMENT_DEBIT": payoutsPaise += r.deltaPaise; break;
        default: break;
      }
    }

    const closingBalancePaise =
      openingBalancePaise +
      salesPaise +
      discountsPaise +
      feesPaise +
      shippingReimbursementPaise +
      reversalsPaise +
      payoutsPaise;

    const eligiblePaise = Math.max(0, closingBalancePaise - heldPaise);

    return {
      sellerId,
      currency: "INR" as const,
      openingBalancePaise,
      salesPaise,
      discountsPaise,
      feesPaise,
      shippingReimbursementPaise,
      reversalsPaise,
      payoutsPaise,
      heldPaise,
      eligiblePaise,
      closingBalancePaise,
      unexplainedDifferencePaise: 0,
      entryCount: rows.length,
    };
  }
}

export interface ReconciliationInput {
  orderTotalPaise: number;
  capturedPaymentPaise: number;
  journalNetPaise: number;
  payoutTotalPaise: number;
  reference: string;
}

export interface ReconciliationFinding {
  reference: string;
  issue: "AMOUNT_MISMATCH" | "MISSING_PAYMENT" | "JOURNAL_DRIFT";
  expectedPaise: number;
  actualPaise: number;
  deltaPaise: number;
}

export function reconcileOrders(records: ReconciliationInput[]) {
  const findings: ReconciliationFinding[] = [];
  for (const r of records) {
    if (r.capturedPaymentPaise === 0 && r.orderTotalPaise > 0) {
      findings.push({
        reference: r.reference,
        issue: "MISSING_PAYMENT",
        expectedPaise: r.orderTotalPaise,
        actualPaise: 0,
        deltaPaise: -r.orderTotalPaise,
      });
    } else if (r.capturedPaymentPaise !== r.orderTotalPaise) {
      findings.push({
        reference: r.reference,
        issue: "AMOUNT_MISMATCH",
        expectedPaise: r.orderTotalPaise,
        actualPaise: r.capturedPaymentPaise,
        deltaPaise: r.capturedPaymentPaise - r.orderTotalPaise,
      });
    }
    if (r.journalNetPaise !== r.capturedPaymentPaise - r.payoutTotalPaise) {
      findings.push({
        reference: r.reference,
        issue: "JOURNAL_DRIFT",
        expectedPaise: r.capturedPaymentPaise - r.payoutTotalPaise,
        actualPaise: r.journalNetPaise,
        deltaPaise: r.journalNetPaise - (r.capturedPaymentPaise - r.payoutTotalPaise),
      });
    }
  }
  return { balanced: findings.length === 0, findings };
}

/**
 * Neutralizes spreadsheet formula injection prefixes (=, +, -, @, \t, \r)
 * and preserves UTF-8 Hindi text safely.
 */
export function sanitizeCsvCell(raw: string | number | null | undefined): string {
  const str = raw == null ? "" : String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function exportFormulaSafeCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][]
): string {
  const lines = [headers.map(sanitizeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(sanitizeCsvCell).join(","));
  }
  return lines.join("\n");
}

// ----------------------------------------------------------------------------
// Agent 4 (Next Update): Maker-checker payout simulation workflow
// Real bank payout execution stays explicitly disabled (simulationOnly: true).
// ----------------------------------------------------------------------------

export type PayoutStage =
  | "REQUESTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "PENDING_RECONCILIATION"
  | "CONFIRMED_SIMULATION";

export interface PayoutRequestRecord {
  id: string;
  idempotencyKey: string;
  sellerId: string;
  amountPaise: number;
  currency: CurrencyCode;
  stage: PayoutStage;
  requestedBy: string;
  reviewedBy: string | null;
  approvedBy: string | null;
  simulationOnly: true;
  createdAt: Date;
  updatedAt: Date;
}

export class PayoutWorkflowStore {
  private readonly payouts = new Map<string, PayoutRequestRecord>();
  private readonly byKey = new Map<string, string>();

  requestPayout(input: {
    sellerId: string;
    amountPaise: number;
    idempotencyKey: string;
    requestedBy: string;
    now?: Date;
  }): { created: boolean; payout: PayoutRequestRecord } {
    assertPaise(input.amountPaise, "amountPaise");
    if (input.amountPaise <= 0) throw new Error("Payout amount must be positive.");
    const scope = `${input.sellerId}::${input.idempotencyKey.trim()}`;
    const existingId = this.byKey.get(scope);
    if (existingId) {
      return { created: false, payout: structuredClone(this.payouts.get(existingId)!) };
    }
    const now = input.now ?? new Date();
    const record: PayoutRequestRecord = {
      id: crypto.randomUUID(),
      idempotencyKey: input.idempotencyKey.trim(),
      sellerId: input.sellerId,
      amountPaise: input.amountPaise,
      currency: "INR",
      stage: "REQUESTED",
      requestedBy: input.requestedBy,
      reviewedBy: null,
      approvedBy: null,
      simulationOnly: true,
      createdAt: now,
      updatedAt: now,
    };
    this.payouts.set(record.id, record);
    this.byKey.set(scope, record.id);
    return { created: true, payout: structuredClone(record) };
  }

  reviewAndApprove(input: {
    payoutId: string;
    reviewerId: string;
    requireDistinctReviewer?: boolean;
    now?: Date;
  }): PayoutRequestRecord {
    const p = this.payouts.get(input.payoutId);
    if (!p) throw new Error("Payout request not found.");
    if (p.stage !== "REQUESTED") throw new Error("CONFLICT: Payout already reviewed or finalized.");
    if ((input.requireDistinctReviewer ?? true) && input.reviewerId === p.requestedBy) {
      throw new Error("MAKER_CHECKER_VIOLATION: Reviewer must be distinct from requester.");
    }
    p.reviewedBy = input.reviewerId;
    p.approvedBy = input.reviewerId;
    p.stage = "APPROVED";
    p.updatedAt = input.now ?? new Date();
    return structuredClone(p);
  }

  markTimeoutPendingReconciliation(payoutId: string, now?: Date): PayoutRequestRecord {
    const p = this.payouts.get(payoutId);
    if (!p) throw new Error("Payout request not found.");
    if (p.stage !== "APPROVED") throw new Error("Only approved payouts can enter pending reconciliation.");
    p.stage = "PENDING_RECONCILIATION";
    p.updatedAt = now ?? new Date();
    return structuredClone(p);
  }
}
