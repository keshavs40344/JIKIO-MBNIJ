import crypto from "node:crypto";
import { FulfilmentStatus, OrderPaymentStatus } from "../types/marketplace.js";

export type SupportIssueType =
  | "DELIVERY_DELAY"
  | "CANCELLATION_REQUEST"
  | "WRONG_ITEM"
  | "DAMAGED_ITEM"
  | "MISSING_ITEM"
  | "RETURN_REQUEST"
  | "PAYMENT_UNCERTAINTY";

export type SupportCaseStatus =
  | "OPEN"
  | "AWAITING_SELLER"
  | "AWAITING_CUSTOMER"
  | "ESCALATED_TO_OWNER"
  | "RESOLVED_APPROVED"
  | "RESOLVED_REJECTED"
  | "CLOSED";

export type SupportPriority = "LOW" | "NORMAL" | "HIGH";
export type SupportActorRole = "CUSTOMER" | "SELLER" | "OWNER";

export interface CaseMessage {
  id: string;
  actorId: string;
  actorRole: SupportActorRole;
  body: string;
  visibility: "CUSTOMER_FACING" | "INTERNAL_STAFF_ONLY";
  createdAt: Date;
}

export interface CaseDecisionRecord {
  id: string;
  actorId: string;
  actorRole: SupportActorRole;
  decision: "APPROVED" | "REJECTED" | "ESCALATED";
  reason: string;
  decidedAt: Date;
  previousStatus: SupportCaseStatus;
  newStatus: SupportCaseStatus;
  requiresFinanceRefundReview: boolean;
  requiresInventoryReview: boolean;
}

export interface SupportCase {
  id: string;
  publicRef: string;
  idempotencyKey: string;
  customerId: string;
  sellerId: string;
  orderId: string;
  subOrderId: string;
  orderItemId: string;
  quantity: number;
  issueType: SupportIssueType;
  status: SupportCaseStatus;
  priority: SupportPriority;
  assigneeId: string | null;
  version: number;
  reopenCount: number;
  createdAt: Date;
  updatedAt: Date;
  firstResponseAt: Date | null;
  resolvedAt: Date | null;
  dueAt: Date | null;
  messages: CaseMessage[];
  history: CaseDecisionRecord[];
}

export interface EligibleAction {
  issueType: SupportIssueType;
  labelEn: string;
  labelHi: string;
  allowed: boolean;
  reasonIfDisabled?: string;
}

/**
 * Exposes only valid self-service actions based on real order/fulfilment status.
 * Never promises a refund, deadline, or cancellation the backend cannot honor.
 */
export function getEligibleSupportActions(
  paymentStatus: OrderPaymentStatus,
  fulfilmentStatus: FulfilmentStatus
): EligibleAction[] {
  const isPaid = paymentStatus === OrderPaymentStatus.PAID;
  const isDelivered = fulfilmentStatus === FulfilmentStatus.DELIVERED;
  const awaitingDispatch =
    fulfilmentStatus === FulfilmentStatus.PLACED || fulfilmentStatus === FulfilmentStatus.PROCESSING;

  return [
    {
      issueType: "PAYMENT_UNCERTAINTY",
      labelEn: "Payment status help",
      labelHi: "भुगतान की स्थिति के लिए सहायता",
      allowed: paymentStatus === OrderPaymentStatus.PENDING || paymentStatus === OrderPaymentStatus.FAILED,
      reasonIfDisabled: "Order payment is already finalized.",
    },
    {
      issueType: "CANCELLATION_REQUEST",
      labelEn: "Request cancellation",
      labelHi: "ऑर्डर रद्द करने का अनुरोध",
      allowed: isPaid && awaitingDispatch,
      reasonIfDisabled: "Cancellation is only available for paid orders awaiting dispatch.",
    },
    {
      issueType: "DELIVERY_DELAY",
      labelEn: "Delivery inquiry",
      labelHi: "डिलीवरी में देरी की पूछताछ",
      allowed:
        isPaid &&
        (fulfilmentStatus === FulfilmentStatus.DISPATCHED || fulfilmentStatus === FulfilmentStatus.IN_TRANSIT),
      reasonIfDisabled: "Available while your package is in transit.",
    },
    {
      issueType: "WRONG_ITEM",
      labelEn: "Wrong item received",
      labelHi: "गलत सामान प्राप्त हुआ",
      allowed: isPaid && isDelivered,
      reasonIfDisabled: "Available after delivery confirmation.",
    },
    {
      issueType: "DAMAGED_ITEM",
      labelEn: "Damaged item received",
      labelHi: "क्षतिग्रस्त सामान प्राप्त हुआ",
      allowed: isPaid && isDelivered,
      reasonIfDisabled: "Available after delivery confirmation.",
    },
    {
      issueType: "MISSING_ITEM",
      labelEn: "Missing item in package",
      labelHi: "पैकेज में सामान कम है",
      allowed: isPaid && isDelivered,
      reasonIfDisabled: "Available after delivery confirmation.",
    },
    {
      issueType: "RETURN_REQUEST",
      labelEn: "Request return",
      labelHi: "रिटर्न का अनुरोध करें",
      allowed: isPaid && isDelivered,
      reasonIfDisabled: "You can request a return after your paid item is delivered.",
    },
  ];
}

export interface LocalOutboxNotification {
  dedupeKey: string;
  recipientId: string;
  caseRef: string;
  event: string;
  createdAt: Date;
}

/**
 * In-memory support case store enforcing strict role/store isolation,
 * idempotent creation, optimistic concurrency, and local notification deduplication.
 * NOTE: Creating or approving a case NEVER auto-credits money or replenishes stock.
 */
export class SupportCaseStore {
  private readonly cases = new Map<string, SupportCase>();
  private readonly byIdempotency = new Map<string, string>();
  private readonly outbox = new Map<string, LocalOutboxNotification>();

  createCase(input: {
    customerId: string;
    sellerId: string;
    orderId: string;
    subOrderId: string;
    orderItemId: string;
    quantity: number;
    issueType: SupportIssueType;
    description: string;
    idempotencyKey: string;
    priority?: SupportPriority;
    now?: Date;
  }): { created: boolean; supportCase: SupportCase } {
    if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0) {
      throw new Error("Quantity must be a positive whole integer.");
    }
    const cleanBody = input.description.trim();
    if (!cleanBody || cleanBody.length > 600) {
      throw new Error("Case description must be 1-600 characters.");
    }

    const idemScope = `${input.customerId}::${input.idempotencyKey.trim()}`;
    const existingId = this.byIdempotency.get(idemScope);
    if (existingId) {
      return { created: false, supportCase: structuredClone(this.cases.get(existingId)!) };
    }

    // Prevent duplicate open cases for the exact same order item and issue type.
    for (const c of this.cases.values()) {
      const isOpen = !["RESOLVED_APPROVED", "RESOLVED_REJECTED", "CLOSED"].includes(c.status);
      if (
        isOpen &&
        c.customerId === input.customerId &&
        c.orderItemId === input.orderItemId &&
        c.issueType === input.issueType
      ) {
        return { created: false, supportCase: structuredClone(c) };
      }
    }

    const now = input.now ?? new Date();
    const id = crypto.randomUUID();
    const publicRef = `CASE-${id.replaceAll("-", "").slice(0, 10).toUpperCase()}`;

    const record: SupportCase = {
      id,
      publicRef,
      idempotencyKey: input.idempotencyKey.trim(),
      customerId: input.customerId,
      sellerId: input.sellerId,
      orderId: input.orderId,
      subOrderId: input.subOrderId,
      orderItemId: input.orderItemId,
      quantity: input.quantity,
      issueType: input.issueType,
      status: "AWAITING_SELLER",
      priority: input.priority ?? "NORMAL",
      assigneeId: null,
      version: 1,
      reopenCount: 0,
      createdAt: now,
      updatedAt: now,
      firstResponseAt: null,
      resolvedAt: null,
      dueAt: null,
      messages: [
        {
          id: crypto.randomUUID(),
          actorId: input.customerId,
          actorRole: "CUSTOMER",
          body: cleanBody,
          visibility: "CUSTOMER_FACING",
          createdAt: now,
        },
      ],
      history: [],
    };

    this.cases.set(id, record);
    this.byIdempotency.set(idemScope, id);
    return { created: true, supportCase: structuredClone(record) };
  }

  addMessage(input: {
    caseId: string;
    actorId: string;
    actorRole: SupportActorRole;
    actorSellerId?: string;
    body: string;
    visibility: "CUSTOMER_FACING" | "INTERNAL_STAFF_ONLY";
    now?: Date;
  }): SupportCase {
    const c = this.cases.get(input.caseId);
    if (!c) throw new Error("Case not found.");
    this.assertAccess(c, input.actorId, input.actorRole, input.actorSellerId);
    if (input.actorRole === "CUSTOMER" && input.visibility === "INTERNAL_STAFF_ONLY") {
      throw new Error("Customers cannot post internal notes.");
    }
    const clean = input.body.trim();
    if (!clean || clean.length > 600) throw new Error("Message must be 1-600 characters.");

    const now = input.now ?? new Date();
    c.messages.push({
      id: crypto.randomUUID(),
      actorId: input.actorId,
      actorRole: input.actorRole,
      body: clean,
      visibility: input.visibility,
      createdAt: now,
    });
    if (
      input.actorRole !== "CUSTOMER" &&
      input.visibility === "CUSTOMER_FACING" &&
      !c.firstResponseAt
    ) {
      c.firstResponseAt = now;
    }
    c.updatedAt = now;
    c.version += 1;
    return structuredClone(c);
  }

  decideCase(input: {
    caseId: string;
    expectedVersion: number;
    actorId: string;
    actorRole: SupportActorRole;
    decision: "APPROVED" | "REJECTED" | "ESCALATED";
    reason: string;
    now?: Date;
  }): SupportCase {
    if (input.actorRole !== "OWNER") {
      throw new Error("Only the marketplace owner can finalize case decisions.");
    }
    const c = this.cases.get(input.caseId);
    if (!c) throw new Error("Case not found.");
    if (c.version !== input.expectedVersion) {
      throw new Error("CONFLICT: Case was updated by another reviewer. Reload and try again.");
    }
    if (["RESOLVED_APPROVED", "RESOLVED_REJECTED", "CLOSED"].includes(c.status)) {
      throw new Error("CONFLICT: Case is already finalized.");
    }
    const cleanReason = input.reason.trim();
    if (!cleanReason) throw new Error("A decision reason is required.");

    const now = input.now ?? new Date();
    const prev = c.status;
    const next: SupportCaseStatus =
      input.decision === "APPROVED"
        ? "RESOLVED_APPROVED"
        : input.decision === "REJECTED"
        ? "RESOLVED_REJECTED"
        : "ESCALATED_TO_OWNER";

    c.status = next;
    c.updatedAt = now;
    c.version += 1;
    if (input.decision !== "ESCALATED") {
      c.resolvedAt = now;
    }

    c.history.push({
      id: crypto.randomUUID(),
      actorId: input.actorId,
      actorRole: input.actorRole,
      decision: input.decision,
      reason: cleanReason,
      decidedAt: now,
      previousStatus: prev,
      newStatus: next,
      // Explicitly routed to Finance (Agent 4) and Commerce (Agent 1) — never auto-applied here.
      requiresFinanceRefundReview: input.decision === "APPROVED",
      requiresInventoryReview:
        input.decision === "APPROVED" &&
        ["CANCELLATION_REQUEST", "RETURN_REQUEST", "WRONG_ITEM"].includes(c.issueType),
    });

    return structuredClone(c);
  }

  /**
   * Projects a case strictly for the requesting actor. Returns null when unauthorized.
   */
  getCaseForActor(
    caseId: string,
    actorId: string,
    actorRole: SupportActorRole,
    actorSellerId?: string
  ): SupportCase | null {
    const c = this.cases.get(caseId);
    if (!c) return null;
    try {
      this.assertAccess(c, actorId, actorRole, actorSellerId);
    } catch {
      return null;
    }
    const copy = structuredClone(c);
    if (actorRole === "CUSTOMER") {
      copy.messages = copy.messages.filter((m) => m.visibility === "CUSTOMER_FACING");
      copy.assigneeId = null;
    }
    return copy;
  }

  listSellerInbox(sellerId: string): SupportCase[] {
    return [...this.cases.values()]
      .filter((c) => c.sellerId === sellerId)
      .map((c) => structuredClone(c));
  }

  queueNotification(input: {
    dedupeKey: string;
    recipientId: string;
    caseRef: string;
    event: string;
    consentGranted: boolean;
    now?: Date;
  }): boolean {
    if (!input.consentGranted) return false;
    if (this.outbox.has(input.dedupeKey)) return false;
    this.outbox.set(input.dedupeKey, {
      dedupeKey: input.dedupeKey,
      recipientId: input.recipientId,
      caseRef: input.caseRef,
      event: input.event,
      createdAt: input.now ?? new Date(),
    });
    return true;
  }

  computeMetrics(now: Date = new Date()) {
    const all = [...this.cases.values()];
    const openCount = all.filter((c) => !["RESOLVED_APPROVED", "RESOLVED_REJECTED", "CLOSED"].includes(c.status)).length;
    const reopenedCount = all.reduce((sum, c) => sum + c.reopenCount, 0);
    const overdueCount = all.filter(
      (c) => c.dueAt && !c.resolvedAt && now.getTime() > c.dueAt.getTime()
    ).length;

    const firstResponses = all
      .filter((c) => c.firstResponseAt)
      .map((c) => c.firstResponseAt!.getTime() - c.createdAt.getTime());
    const resolutions = all
      .filter((c) => c.resolvedAt)
      .map((c) => c.resolvedAt!.getTime() - c.createdAt.getTime());

    return {
      totalCases: all.length,
      openCount,
      overdueCount,
      reopenedCount,
      avgFirstResponseMs: firstResponses.length
        ? Math.round(firstResponses.reduce((a, b) => a + b, 0) / firstResponses.length)
        : null,
      avgResolutionMs: resolutions.length
        ? Math.round(resolutions.reduce((a, b) => a + b, 0) / resolutions.length)
        : null,
    };
  }

  private assertAccess(
    c: SupportCase,
    actorId: string,
    actorRole: SupportActorRole,
    actorSellerId?: string
  ): void {
    if (actorRole === "OWNER") return;
    if (actorRole === "CUSTOMER" && c.customerId === actorId) return;
    if (actorRole === "SELLER" && actorSellerId && c.sellerId === actorSellerId) return;
    throw new Error("FORBIDDEN: You do not have access to this support case.");
  }

  /**
   * Explicit reopening policy: only the owning customer or owner can reopen a
   * finalized case within the policy window (default 7 days).
   */
  reopenCase(input: {
    caseId: string;
    actorId: string;
    actorRole: SupportActorRole;
    reason: string;
    maxWindowMs?: number;
    now?: Date;
  }): SupportCase {
    const c = this.cases.get(input.caseId);
    if (!c) throw new Error("Case not found.");
    if (input.actorRole !== "OWNER" && !(input.actorRole === "CUSTOMER" && c.customerId === input.actorId)) {
      throw new Error("FORBIDDEN: Only the owning customer or owner can reopen this case.");
    }
    if (!["RESOLVED_APPROVED", "RESOLVED_REJECTED", "CLOSED"].includes(c.status)) {
      throw new Error("CONFLICT: Case is already open.");
    }
    const cleanReason = input.reason.trim();
    if (!cleanReason || cleanReason.length > 600) {
      throw new Error("A reopening reason (1-600 chars) is required.");
    }
    const now = input.now ?? new Date();
    const maxWindowMs = input.maxWindowMs ?? 7 * 24 * 60 * 60 * 1000;
    if (c.resolvedAt && now.getTime() - c.resolvedAt.getTime() > maxWindowMs) {
      throw new Error("POLICY_WINDOW_EXPIRED: Case reopening window has expired.");
    }

    const prev = c.status;
    c.status = "ESCALATED_TO_OWNER";
    c.reopenCount += 1;
    c.resolvedAt = null;
    c.updatedAt = now;
    c.version += 1;
    c.history.push({
      id: crypto.randomUUID(),
      actorId: input.actorId,
      actorRole: input.actorRole,
      decision: "ESCALATED",
      reason: `Reopened: ${cleanReason}`,
      decidedAt: now,
      previousStatus: prev,
      newStatus: c.status,
      requiresFinanceRefundReview: false,
      requiresInventoryReview: false,
    });
    return structuredClone(c);
  }
}

const ALLOWED_EVIDENCE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;

export function validatePrivateEvidenceAttachment(input: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}): { ok: boolean; reason?: string } {
  const name = input.fileName.trim();
  if (!name || name.includes("..") || name.includes("/") || name.includes("\\")) {
    return { ok: false, reason: "Invalid evidence filename." };
  }
  if (!ALLOWED_EVIDENCE_MIMES.has(input.mimeType)) {
    return { ok: false, reason: "Unsupported evidence file type." };
  }
  if (!Number.isSafeInteger(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > MAX_EVIDENCE_BYTES) {
    return { ok: false, reason: "Evidence file must be between 1 byte and 5 MB." };
  }
  return { ok: true };
}
