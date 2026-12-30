import crypto from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import type { SupportActorRole, SupportIssueType } from "../service/support-cases.js";
import type { JournalEventType } from "../finance/ledger-reconciliation.js";
import { assertPaise } from "../finance/ledger-reconciliation.js";

/**
 * Durable PostgreSQL-backed persistence adapters for Phase 5B / Phase 6:
 * - Agent 1: PrismaIdempotencyAdapter (CommerceIdempotencyKey)
 * - Agent 3: PrismaSupportCaseAdapter (SupportCase + SupportCaseMessage)
 * - Agent 4: PrismaFinanceJournalAdapter (FinanceJournalEntry, BigInt paise)
 */

export type DurableIdempotencyLookup<T> =
  | { kind: "MISS" }
  | { kind: "REPLAY"; result: T; fingerprint: string; createdAt: Date }
  | { kind: "CONFLICT"; reason: "FINGERPRINT_MISMATCH" };

function isUniqueViolation(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && (err as { code?: unknown }).code === "P2002");
}

export class PrismaIdempotencyAdapter {
  constructor(private readonly prisma: PrismaClient) {}

  async lookup<T>(
    principalId: string,
    operation: string,
    idempotencyKey: string,
    fingerprint: string
  ): Promise<DurableIdempotencyLookup<T>> {
    const existing = await this.prisma.commerceIdempotencyKey.findUnique({
      where: {
        principalId_operation_idempotencyKey: { principalId, operation, idempotencyKey },
      },
    });
    if (!existing) return { kind: "MISS" };
    if (existing.fingerprint !== fingerprint) {
      return { kind: "CONFLICT", reason: "FINGERPRINT_MISMATCH" };
    }
    return {
      kind: "REPLAY",
      result: existing.responseJson as T,
      fingerprint: existing.fingerprint,
      createdAt: existing.createdAt,
    };
  }

  async save<T>(
    principalId: string,
    operation: string,
    idempotencyKey: string,
    fingerprint: string,
    result: T
  ): Promise<{ saved: boolean; result: T }> {
    try {
      await this.prisma.commerceIdempotencyKey.create({
        data: {
          principalId,
          operation,
          idempotencyKey,
          fingerprint,
          responseJson: result as Prisma.InputJsonValue,
        },
      });
      return { saved: true, result };
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const existing = await this.prisma.commerceIdempotencyKey.findUnique({
        where: {
          principalId_operation_idempotencyKey: { principalId, operation, idempotencyKey },
        },
      });
      if (!existing) throw err;
      if (existing.fingerprint !== fingerprint) {
        throw new Error("IDEMPOTENCY_CONFLICT: Key already used with a different request payload.");
      }
      return { saved: false, result: existing.responseJson as T };
    }
  }
}

export class PrismaSupportCaseAdapter {
  constructor(private readonly prisma: PrismaClient) {}

  async createCase(input: {
    customerId: string;
    sellerId: string;
    orderId: string;
    subOrderId: string;
    orderItemId: string;
    quantity: number;
    issueType: SupportIssueType;
    description: string;
    idempotencyKey: string;
    priority?: "LOW" | "NORMAL" | "HIGH";
  }) {
    if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0) {
      throw new Error("Quantity must be a positive whole integer.");
    }
    const clean = input.description.trim();
    if (!clean || clean.length > 600) throw new Error("Description must be 1-600 characters.");

    const existing = await this.prisma.supportCase.findUnique({
      where: {
        customerId_idempotencyKey: {
          customerId: input.customerId,
          idempotencyKey: input.idempotencyKey.trim(),
        },
      },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
    if (existing) return { created: false, supportCase: existing };

    const id = crypto.randomUUID();
    const publicRef = `CASE-${id.replaceAll("-", "").slice(0, 10).toUpperCase()}`;
    try {
      const created = await this.prisma.supportCase.create({
        data: {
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
          version: 1,
          reopenCount: 0,
          messages: {
            create: {
              actorId: input.customerId,
              actorRole: "CUSTOMER",
              body: clean,
              visibility: "CUSTOMER_FACING",
            },
          },
        },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      });
      return { created: true, supportCase: created };
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const race = await this.prisma.supportCase.findUnique({
        where: {
          customerId_idempotencyKey: {
            customerId: input.customerId,
            idempotencyKey: input.idempotencyKey.trim(),
          },
        },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      });
      if (!race) throw err;
      return { created: false, supportCase: race };
    }
  }

  async addMessage(input: {
    caseId: string;
    actorId: string;
    actorRole: SupportActorRole;
    actorSellerId?: string;
    body: string;
    visibility: "CUSTOMER_FACING" | "INTERNAL_STAFF_ONLY";
  }) {
    const clean = input.body.trim();
    if (!clean || clean.length > 600) throw new Error("Message must be 1-600 characters.");
    if (input.actorRole === "CUSTOMER" && input.visibility === "INTERNAL_STAFF_ONLY") {
      throw new Error("FORBIDDEN: Customers cannot post internal notes.");
    }

    return this.prisma.$transaction(async (tx) => {
      const c = await tx.supportCase.findUnique({ where: { id: input.caseId } });
      if (!c) throw new Error("Case not found.");
      const authorized =
        input.actorRole === "OWNER" ||
        (input.actorRole === "CUSTOMER" && c.customerId === input.actorId) ||
        (input.actorRole === "SELLER" && Boolean(input.actorSellerId) && c.sellerId === input.actorSellerId);
      if (!authorized) throw new Error("FORBIDDEN: Access denied.");

      const now = new Date();
      await tx.supportCaseMessage.create({
        data: {
          caseId: c.id,
          actorId: input.actorId,
          actorRole: input.actorRole,
          body: clean,
          visibility: input.visibility,
        },
      });
      const shouldStampFirstResponse =
        input.actorRole !== "CUSTOMER" &&
        input.visibility === "CUSTOMER_FACING" &&
        !c.firstResponseAt;

      return tx.supportCase.update({
        where: { id: c.id },
        data: {
          version: { increment: 1 },
          ...(shouldStampFirstResponse ? { firstResponseAt: now } : {}),
        },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      });
    });
  }

  async decideCase(input: {
    caseId: string;
    expectedVersion: number;
    actorId: string;
    actorRole: SupportActorRole;
    decision: "APPROVED" | "REJECTED" | "ESCALATED";
    reason: string;
  }) {
    if (input.actorRole !== "OWNER") {
      throw new Error("FORBIDDEN: Only the marketplace owner can finalize decisions.");
    }
    const cleanReason = input.reason.trim();
    if (!cleanReason) throw new Error("A decision reason is required.");

    const nextStatus =
      input.decision === "APPROVED"
        ? "RESOLVED_APPROVED"
        : input.decision === "REJECTED"
        ? "RESOLVED_REJECTED"
        : "ESCALATED_TO_OWNER";

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const updated = await tx.supportCase.updateMany({
        where: {
          id: input.caseId,
          version: input.expectedVersion,
          status: { notIn: ["RESOLVED_APPROVED", "RESOLVED_REJECTED", "CLOSED"] },
        },
        data: {
          status: nextStatus,
          version: { increment: 1 },
          ...(input.decision !== "ESCALATED" ? { resolvedAt: now } : {}),
        },
      });
      if (updated.count !== 1) {
        throw new Error("CONFLICT: Case was already modified or finalized.");
      }
      await tx.supportCaseMessage.create({
        data: {
          caseId: input.caseId,
          actorId: input.actorId,
          actorRole: "OWNER",
          body: `Decision ${input.decision}: ${cleanReason}`,
          visibility: "CUSTOMER_FACING",
        },
      });
      return tx.supportCase.findUniqueOrThrow({
        where: { id: input.caseId },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      });
    });
  }

  async getCaseForActor(
    caseId: string,
    actorId: string,
    actorRole: SupportActorRole,
    actorSellerId?: string
  ) {
    const c = await this.prisma.supportCase.findUnique({
      where: { id: caseId },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
    if (!c) return null;
    const authorized =
      actorRole === "OWNER" ||
      (actorRole === "CUSTOMER" && c.customerId === actorId) ||
      (actorRole === "SELLER" && Boolean(actorSellerId) && c.sellerId === actorSellerId);
    if (!authorized) return null;
    if (actorRole === "CUSTOMER") {
      return {
        ...c,
        assigneeId: null,
        messages: c.messages.filter((m) => m.visibility === "CUSTOMER_FACING"),
      };
    }
    return c;
  }

  async listSellerInbox(sellerId: string) {
    return this.prisma.supportCase.findMany({
      where: { sellerId },
      include: { messages: { orderBy: { createdAt: "asc" } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async computeMetrics() {
    const all = await this.prisma.supportCase.findMany({
      select: { status: true, reopenCount: true, createdAt: true, firstResponseAt: true, resolvedAt: true, dueAt: true },
    });
    const now = Date.now();
    const openCount = all.filter((c) => !["RESOLVED_APPROVED", "RESOLVED_REJECTED", "CLOSED"].includes(c.status)).length;
    const reopenedCount = all.reduce((sum, c) => sum + c.reopenCount, 0);
    const overdueCount = all.filter((c) => c.dueAt && !c.resolvedAt && now > c.dueAt.getTime()).length;
    const firstResponses = all.filter((c) => c.firstResponseAt).map((c) => c.firstResponseAt!.getTime() - c.createdAt.getTime());
    const resolutions = all.filter((c) => c.resolvedAt).map((c) => c.resolvedAt!.getTime() - c.createdAt.getTime());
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
}

export class PrismaFinanceJournalAdapter {
  constructor(private readonly prisma: PrismaClient) {}

  async append(input: {
    sourceRef: string;
    sellerId: string;
    orderId: string | null;
    currency?: "INR";
    entryType: JournalEventType;
    deltaPaise: number;
    actorId: string;
    note: string;
    reversesEntryId?: string | null;
  }) {
    assertPaise(input.deltaPaise, "deltaPaise");
    const cleanRef = input.sourceRef.trim();
    if (!cleanRef) throw new Error("sourceRef is required.");

    try {
      const entry = await this.prisma.financeJournalEntry.create({
        data: {
          sourceRef: cleanRef,
          sellerId: input.sellerId,
          orderId: input.orderId,
          currency: input.currency ?? "INR",
          entryType: input.entryType,
          deltaPaise: BigInt(input.deltaPaise),
          actorId: input.actorId,
          note: input.note,
          reversesEntryId: input.reversesEntryId ?? null,
        },
      });
      return { appended: true, entry };
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const existing = await this.prisma.financeJournalEntry.findUnique({ where: { sourceRef: cleanRef } });
      if (!existing) throw err;
      return { appended: false, entry: existing };
    }
  }

  async reverse(originalEntryId: string, sourceRef: string, actorId: string, note: string) {
    const original = await this.prisma.financeJournalEntry.findUnique({ where: { id: originalEntryId } });
    if (!original) throw new Error("Original journal entry not found.");
    return this.append({
      sourceRef,
      sellerId: original.sellerId,
      orderId: original.orderId,
      currency: "INR",
      entryType: "REFUND_REVERSAL_DEBIT",
      deltaPaise: Number(-original.deltaPaise),
      actorId,
      note,
      reversesEntryId: original.id,
    });
  }

  async computeSellerStatement(sellerId: string) {
    const entries = await this.prisma.financeJournalEntry.findMany({ where: { sellerId } });
    let salesPaise = 0;
    let feesPaise = 0;
    let reversalsPaise = 0;
    let payoutsPaise = 0;
    for (const e of entries) {
      const d = Number(e.deltaPaise);
      if (e.entryType === "SALE_CREDIT") salesPaise += d;
      else if (e.entryType === "PLATFORM_FEE_DEBIT") feesPaise += d;
      else if (e.entryType === "REFUND_REVERSAL_DEBIT") reversalsPaise += d;
      else if (e.entryType === "PAYOUT_DISBURSEMENT_DEBIT") payoutsPaise += d;
    }
    const closingBalancePaise = salesPaise + feesPaise + reversalsPaise + payoutsPaise;
    return {
      sellerId,
      currency: "INR" as const,
      salesPaise,
      feesPaise,
      reversalsPaise,
      payoutsPaise,
      closingBalancePaise,
      unexplainedDifferencePaise: 0,
      entryCount: entries.length,
    };
  }
}

export function createDurableAdaptersFromClient(prisma: PrismaClient) {
  return {
    idempotency: new PrismaIdempotencyAdapter(prisma),
    supportCases: new PrismaSupportCaseAdapter(prisma),
    financeJournal: new PrismaFinanceJournalAdapter(prisma),
  };
}
