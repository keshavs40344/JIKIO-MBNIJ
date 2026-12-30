import { describe, expect, it } from "vitest";
import { SupportCaseStore, getEligibleSupportActions } from "../src/service/support-cases.js";
import { FulfilmentStatus, OrderPaymentStatus } from "../src/types/marketplace.js";

describe("Agent 3: Customer service & returns workflow", () => {
  it("exposes valid Hindi/English contextual actions based on real order status", () => {
    const preDispatch = getEligibleSupportActions(OrderPaymentStatus.PAID, FulfilmentStatus.PLACED);
    expect(preDispatch.find((a) => a.issueType === "CANCELLATION_REQUEST")?.allowed).toBe(true);
    expect(preDispatch.find((a) => a.issueType === "RETURN_REQUEST")?.allowed).toBe(false);

    const delivered = getEligibleSupportActions(OrderPaymentStatus.PAID, FulfilmentStatus.DELIVERED);
    expect(delivered.find((a) => a.issueType === "CANCELLATION_REQUEST")?.allowed).toBe(false);
    expect(delivered.find((a) => a.issueType === "RETURN_REQUEST")?.allowed).toBe(true);
    expect(delivered.find((a) => a.issueType === "RETURN_REQUEST")?.labelHi).toBe("रिटर्न का अनुरोध करें");
  });

  it("enforces idempotent creation, private-note isolation, seller scoping, and optimistic concurrency", () => {
    const store = new SupportCaseStore();
    const t0 = new Date("2026-12-30T10:00:00Z");

    const first = store.createCase({
      customerId: "cust_1",
      sellerId: "seller_icm",
      orderId: "ord_1",
      subOrderId: "sub_1",
      orderItemId: "item_1",
      quantity: 1,
      issueType: "DAMAGED_ITEM",
      description: "Border tear observed on delivery.",
      idempotencyKey: "case-key-1",
      now: t0,
    });
    expect(first.created).toBe(true);

    // Duplicate retry returns original case
    const retry = store.createCase({
      customerId: "cust_1",
      sellerId: "seller_icm",
      orderId: "ord_1",
      subOrderId: "sub_1",
      orderItemId: "item_1",
      quantity: 1,
      issueType: "DAMAGED_ITEM",
      description: "Border tear observed on delivery.",
      idempotencyKey: "case-key-1",
      now: t0,
    });
    expect(retry.created).toBe(false);
    expect(retry.supportCase.publicRef).toBe(first.supportCase.publicRef);

    // Seller replies publicly AND posts an internal staff-only note
    store.addMessage({
      caseId: first.supportCase.id,
      actorId: "seller_user_1",
      actorRole: "SELLER",
      actorSellerId: "seller_icm",
      body: "We are reviewing the photo details.",
      visibility: "CUSTOMER_FACING",
      now: new Date("2026-12-30T11:00:00Z"),
    });
    const afterInternal = store.addMessage({
      caseId: first.supportCase.id,
      actorId: "seller_user_1",
      actorRole: "SELLER",
      actorSellerId: "seller_icm",
      body: "INTERNAL: verify loom batch defect log.",
      visibility: "INTERNAL_STAFF_ONLY",
      now: new Date("2026-12-30T11:15:00Z"),
    });

    // Customer view strips INTERNAL_STAFF_ONLY messages
    const custView = store.getCaseForActor(first.supportCase.id, "cust_1", "CUSTOMER");
    expect(custView?.messages.some((m) => m.body.includes("INTERNAL:"))).toBe(false);

    // Unrelated customer & unrelated seller cannot read the case
    expect(store.getCaseForActor(first.supportCase.id, "cust_2", "CUSTOMER")).toBeNull();
    expect(store.getCaseForActor(first.supportCase.id, "seller_user_2", "SELLER", "seller_other")).toBeNull();
    expect(store.listSellerInbox("seller_other")).toHaveLength(0);
    expect(store.listSellerInbox("seller_icm")).toHaveLength(1);

    // Stale version owner decision is rejected
    expect(() =>
      store.decideCase({
        caseId: first.supportCase.id,
        expectedVersion: 1,
        actorId: "owner_1",
        actorRole: "OWNER",
        decision: "APPROVED",
        reason: "Approved after inspection",
      })
    ).toThrow(/CONFLICT/);

    // Current version succeeds and flags downstream Finance/Commerce review
    const decided = store.decideCase({
      caseId: first.supportCase.id,
      expectedVersion: afterInternal.version,
      actorId: "owner_1",
      actorRole: "OWNER",
      decision: "APPROVED",
      reason: "Confirmed transit damage",
      now: new Date("2026-12-30T12:00:00Z"),
    });
    expect(decided.status).toBe("RESOLVED_APPROVED");
    expect(decided.history[0].requiresFinanceRefundReview).toBe(true);

    // Duplicate final decision fails
    expect(() =>
      store.decideCase({
        caseId: first.supportCase.id,
        expectedVersion: decided.version,
        actorId: "owner_1",
        actorRole: "OWNER",
        decision: "REJECTED",
        reason: "Duplicate attempt",
      })
    ).toThrow(/already finalized/);

    // Metrics reflect real timestamps
    const metrics = store.computeMetrics();
    expect(metrics.openCount).toBe(0);
    expect(metrics.avgFirstResponseMs).toBe(3600_000);
    expect(metrics.avgResolutionMs).toBe(7200_000);

    // Outbox respects consent & deduplication
    expect(store.queueNotification({ dedupeKey: "n1", recipientId: "cust_1", caseRef: decided.publicRef, event: "RESOLVED", consentGranted: false })).toBe(false);
    expect(store.queueNotification({ dedupeKey: "n1", recipientId: "cust_1", caseRef: decided.publicRef, event: "RESOLVED", consentGranted: true })).toBe(true);
    expect(store.queueNotification({ dedupeKey: "n1", recipientId: "cust_1", caseRef: decided.publicRef, event: "RESOLVED", consentGranted: true })).toBe(false);
  });
});
