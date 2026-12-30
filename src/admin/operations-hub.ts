/**
 * Agent 4: Owner Content Management (Draft/Publish/Revisions) & Risk Monitoring.
 * Read-only risk signals never auto-ban accounts or alter financial history.
 */

export type ContentStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export interface ContentRevisionRecord {
  revision: number;
  status: ContentStatus;
  title: string;
  body: string;
  updatedBy: string;
  updatedAt: string;
}

export interface ManagedContentEntry {
  id: string;
  sectionKey: string;
  current: ContentRevisionRecord;
  history: ContentRevisionRecord[];
}

export class ContentWorkflowStore {
  private readonly entries = new Map<string, ManagedContentEntry>();

  saveDraft(input: { sectionKey: string; title: string; body: string; actorId: string; now?: Date }): ManagedContentEntry {
    const key = input.sectionKey.trim();
    if (!key) throw new Error("sectionKey is required.");
    const existing = this.entries.get(key);
    const rev: ContentRevisionRecord = {
      revision: (existing?.current.revision ?? 0) + 1,
      status: "DRAFT",
      title: input.title.trim(),
      body: input.body.trim(),
      updatedBy: input.actorId,
      updatedAt: (input.now ?? new Date()).toISOString(),
    };
    const next: ManagedContentEntry = {
      id: existing?.id ?? `cms_${key}`,
      sectionKey: key,
      current: rev,
      history: existing ? [...existing.history, existing.current] : [],
    };
    this.entries.set(key, next);
    return structuredClone(next);
  }

  publish(sectionKey: string, actorId: string, now?: Date): ManagedContentEntry {
    const existing = this.entries.get(sectionKey);
    if (!existing) throw new Error("Content section not found.");
    const rev: ContentRevisionRecord = {
      ...existing.current,
      revision: existing.current.revision + 1,
      status: "PUBLISHED",
      updatedBy: actorId,
      updatedAt: (now ?? new Date()).toISOString(),
    };
    existing.history.push(existing.current);
    existing.current = rev;
    return structuredClone(existing);
  }

  listRevisions(sectionKey?: string): ManagedContentEntry[] {
    const values = sectionKey
      ? [this.entries.get(sectionKey)].filter((v): v is ManagedContentEntry => Boolean(v))
      : [...this.entries.values()];
    return values.map((e) => structuredClone(e));
  }
}

export interface RiskSignal {
  code: "HIGH_VALUE_CANCELLATION_SPIKE" | "PAYMENT_AMOUNT_MISMATCH";
  severity: "MEDIUM" | "HIGH";
  subjectId: string;
  detail: string;
  requiresManualReview: true;
}

export function evaluateRiskSignals(input: {
  sellerCancellationCounts: { sellerId: string; cancellations24h: number }[];
  paymentMismatches: { orderId: string; expectedPaise: number; receivedPaise: number }[];
}): RiskSignal[] {
  const signals: RiskSignal[] = [];
  for (const row of input.sellerCancellationCounts) {
    if (row.cancellations24h >= 5) {
      signals.push({
        code: "HIGH_VALUE_CANCELLATION_SPIKE",
        severity: "MEDIUM",
        subjectId: row.sellerId,
        detail: `${row.cancellations24h} cancellations recorded in 24h.`,
        requiresManualReview: true,
      });
    }
  }
  for (const m of input.paymentMismatches) {
    if (m.expectedPaise !== m.receivedPaise) {
      signals.push({
        code: "PAYMENT_AMOUNT_MISMATCH",
        severity: "HIGH",
        subjectId: m.orderId,
        detail: `Expected ${m.expectedPaise} paise, received ${m.receivedPaise} paise.`,
        requiresManualReview: true,
      });
    }
  }
  return signals;
}
