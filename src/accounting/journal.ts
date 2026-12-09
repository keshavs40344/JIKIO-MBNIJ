export interface JournalLine {
  readonly accountId: string;
  readonly debitPaise: number;
  readonly creditPaise: number;
}
export interface JournalDraft {
  readonly reference: string;
  readonly lines: readonly JournalLine[];
}
export function validateJournal(draft: JournalDraft): void {
  if (!draft.reference.trim() || draft.lines.length < 2) throw new Error("Journal requires reference and at least two lines");
  let debit = 0n, credit = 0n;
  for (const line of draft.lines) {
    if (!line.accountId.trim()) throw new Error("Account required");
    for (const amount of [line.debitPaise, line.creditPaise]) {
      if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("Amounts must be nonnegative integer paise");
    }
    if ((line.debitPaise > 0) === (line.creditPaise > 0)) throw new Error("Each line must have exactly one positive side");
    debit += BigInt(line.debitPaise);
    credit += BigInt(line.creditPaise);
  }
  if (debit !== credit || debit === 0n) throw new Error("Unbalanced journal");
}
export function reverseJournal(draft: JournalDraft, reference: string): JournalDraft {
  validateJournal(draft);
  if (reference === draft.reference) throw new Error("Reversal requires a distinct reference");
  const reversal = { reference, lines: draft.lines.map(line => ({ accountId: line.accountId, debitPaise: line.creditPaise, creditPaise: line.debitPaise })) };
  validateJournal(reversal);
  return reversal;
}
