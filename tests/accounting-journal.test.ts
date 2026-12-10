import { describe, it, expect } from "vitest";
import { validateJournal, reverseJournal } from "../src/accounting/journal.js";
const draft = { reference: "order-1", lines: [
  { accountId: "cash", debitPaise: 10000, creditPaise: 0 },
  { accountId: "seller-payable", debitPaise: 0, creditPaise: 10000 }
]};
describe("accounting journal", () => {
  it("accepts balanced entries", () => expect(() => validateJournal(draft)).not.toThrow());
  it("rejects unbalanced entries", () => expect(() => validateJournal({...draft, lines: [draft.lines[0], {...draft.lines[1], creditPaise: 9999}]})).toThrow());
  it.each([-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])("rejects invalid amount %s", amount => expect(() => validateJournal({...draft, lines: [{...draft.lines[0], debitPaise: amount}, draft.lines[1]]})).toThrow());
  it("reverses both sides", () => expect(reverseJournal(draft, "refund-1").lines).toEqual([
    { accountId: "cash", debitPaise: 0, creditPaise: 10000 },
    { accountId: "seller-payable", debitPaise: 10000, creditPaise: 0 }
  ]));
  it("rejects same reference", () => expect(() => reverseJournal(draft, draft.reference)).toThrow());
});
