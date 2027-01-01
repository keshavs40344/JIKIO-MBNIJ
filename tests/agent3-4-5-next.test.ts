import { describe, expect, it } from "vitest";
import { SupportCaseStore, validatePrivateEvidenceAttachment } from "../src/service/support-cases.js";
import { PayoutWorkflowStore } from "../src/finance/ledger-reconciliation.js";
import { evaluateReleaseGate } from "../src/quality/release-gate.js";

describe("Agents 3, 4 & 5 next updates", () => {
  it("Agent 3: enforces reopening policy window and private evidence validation", () => {
    const store = new SupportCaseStore();
    const created = store.createCase({
      customerId: "c1",
      sellerId: "s1",
      orderId: "o1",
      subOrderId: "sub1",
      orderItemId: "i1",
      quantity: 1,
      issueType: "DAMAGED_ITEM",
      description: "Corner tear",
      idempotencyKey: "k1",
      now: new Date("2026-12-01T10:00:00Z"),
    });
    const resolved = store.decideCase({
      caseId: created.supportCase.id,
      expectedVersion: created.supportCase.version,
      actorId: "owner_1",
      actorRole: "OWNER",
      decision: "REJECTED",
      reason: "Insufficient photo evidence",
      now: new Date("2026-12-02T10:00:00Z"),
    });

    // Within 7-day window succeeds
    const reopened = store.reopenCase({
      caseId: resolved.id,
      actorId: "c1",
      actorRole: "CUSTOMER",
      reason: "Added clearer lighting photos",
      now: new Date("2026-12-05T10:00:00Z"),
    });
    expect(reopened.reopenCount).toBe(1);
    expect(reopened.status).toBe("ESCALATED_TO_OWNER");
    expect(reopened.resolvedAt).toBeNull();

    // Evidence validation blocks traversal & oversized files
    expect(validatePrivateEvidenceAttachment({ fileName: "../secret.pdf", mimeType: "application/pdf", sizeBytes: 100 }).ok).toBe(false);
    expect(validatePrivateEvidenceAttachment({ fileName: "proof.exe", mimeType: "application/x-msdownload", sizeBytes: 100 }).ok).toBe(false);
    expect(validatePrivateEvidenceAttachment({ fileName: "proof.jpg", mimeType: "image/jpeg", sizeBytes: 10 * 1024 * 1024 }).ok).toBe(false);
    expect(validatePrivateEvidenceAttachment({ fileName: "proof.webp", mimeType: "image/webp", sizeBytes: 24000 }).ok).toBe(true);
  });

  it("Agent 4: enforces maker-checker payout approval, idempotency & timeout reconciliation", () => {
    const store = new PayoutWorkflowStore();
    const req1 = store.requestPayout({
      sellerId: "seller_icm",
      amountPaise: 500000,
      idempotencyKey: "pay-001",
      requestedBy: "admin_maker",
    });
    expect(req1.created).toBe(true);
    expect(req1.payout.simulationOnly).toBe(true);

    // Duplicate idempotency key replays original request
    const replay = store.requestPayout({
      sellerId: "seller_icm",
      amountPaise: 500000,
      idempotencyKey: "pay-001",
      requestedBy: "admin_maker",
    });
    expect(replay.created).toBe(false);
    expect(replay.payout.id).toBe(req1.payout.id);

    // Same user cannot self-approve
    expect(() =>
      store.reviewAndApprove({ payoutId: req1.payout.id, reviewerId: "admin_maker" })
    ).toThrow(/MAKER_CHECKER_VIOLATION/);

    const approved = store.reviewAndApprove({ payoutId: req1.payout.id, reviewerId: "admin_checker" });
    expect(approved.stage).toBe("APPROVED");

    const pending = store.markTimeoutPendingReconciliation(approved.id);
    expect(pending.stage).toBe("PENDING_RECONCILIATION");
  });

  it("Agent 5: separates Demo, Integration, and Live go/no-go release gates", () => {
    const decision = evaluateReleaseGate([
      { id: "demo_smoke", scope: "DEMO", status: "VERIFIED", owner: "agent5" },
      { id: "storefront_checks", scope: "DEMO", status: "VERIFIED", owner: "agent2" },
      { id: "vitest_all", scope: "INTEGRATION", status: "VERIFIED", owner: "agent5" },
      { id: "postgres_concurrency", scope: "LIVE", status: "UNVERIFIED", owner: "agent1" },
      { id: "backup_restore", scope: "LIVE", status: "UNVERIFIED", owner: "agent5" },
    ]);
    expect(decision.demoReady).toBe("GO");
    expect(decision.integrationTested).toBe("GO");
    expect(decision.liveReady).toBe("NO-GO");
    expect(decision.blockers.map((b) => b.id)).toEqual(["postgres_concurrency", "backup_restore"]);
  });
});
