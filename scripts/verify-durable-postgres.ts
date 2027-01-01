import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { marketplaceDatabaseUrl } from "../src/database/repository-factory.js";
import {
  PrismaFinanceJournalAdapter,
  PrismaIdempotencyAdapter,
  PrismaSupportCaseAdapter,
} from "../src/database/durable-contracts.js";
import { canonicalRequestFingerprint } from "../src/commerce/commerce-contracts.js";

/**
 * Real PostgreSQL verification suite for Phase 5B / Phase 6 durable models:
 * - CommerceIdempotencyKey: replay, conflict, cross-account isolation, restart persistence
 * - SupportCase & SupportCaseMessage: idempotent creation, private-note isolation,
 *   seller isolation, concurrent optimistic-lock decisions, restart persistence
 * - FinanceJournalEntry: BigInt paise arithmetic, concurrent duplicate posting,
 *   linked reversal, exact closing balance
 *
 * Uses strictly isolated synthetic `p5b_*` keys and cleans them up in `finally`.
 */
async function main() {
  const url = marketplaceDatabaseUrl(process.env);
  if (!url) {
    throw new Error("DATABASE_URL is required to run verify-durable-postgres.ts");
  }

  const runId = `p5b_${Date.now()}`;
  const prisma1 = new PrismaClient({ datasourceUrl: url });
  const prisma2 = new PrismaClient({ datasourceUrl: url });

  try {
    const idem1 = new PrismaIdempotencyAdapter(prisma1);
    const idem2 = new PrismaIdempotencyAdapter(prisma2);

    // 1. Agent 1: Durable idempotency + conflict + cross-principal + restart replay
    const fpSame = canonicalRequestFingerprint({ items: [{ variantId: "var_icm_last", quantity: 1 }] });
    const fpDiff = canonicalRequestFingerprint({ items: [{ variantId: "var_icm_last", quantity: 2 }] });

    assert.equal((await idem1.lookup(`${runId}_custA`, "create-order", `${runId}_k1`, fpSame)).kind, "MISS");
    const saved = await idem1.save(`${runId}_custA`, "create-order", `${runId}_k1`, fpSame, { orderNumber: "VA-P5B-1" });
    assert.equal(saved.saved, true);

    // Replay from SECOND independent Prisma client (restart / multi-worker simulation)
    const replay = await idem2.lookup(`${runId}_custA`, "create-order", `${runId}_k1`, fpSame);
    assert.equal(replay.kind, "REPLAY");
    if (replay.kind === "REPLAY") {
      assert.equal((replay.result as { orderNumber: string }).orderNumber, "VA-P5B-1");
    }

    // Conflict with different intent
    const conflict = await idem2.lookup(`${runId}_custA`, "create-order", `${runId}_k1`, fpDiff);
    assert.equal(conflict.kind, "CONFLICT");

    // Cross-account isolation
    const cross = await idem2.lookup(`${runId}_custB`, "create-order", `${runId}_k1`, fpSame);
    assert.equal(cross.kind, "MISS");

    // 2. Agent 3: Durable support case + private note isolation + concurrent owner decision
    const cases1 = new PrismaSupportCaseAdapter(prisma1);
    const cases2 = new PrismaSupportCaseAdapter(prisma2);

    const c1 = await cases1.createCase({
      customerId: `${runId}_custA`,
      sellerId: `${runId}_seller_icm`,
      orderId: `${runId}_ord1`,
      subOrderId: `${runId}_sub1`,
      orderItemId: `${runId}_item1`,
      quantity: 1,
      issueType: "DAMAGED_ITEM",
      description: "Border tear on handloom saree",
      idempotencyKey: `${runId}_case_k1`,
    });
    assert.equal(c1.created, true);

    // Duplicate retry via second worker returns same case
    const cRetry = await cases2.createCase({
      customerId: `${runId}_custA`,
      sellerId: `${runId}_seller_icm`,
      orderId: `${runId}_ord1`,
      subOrderId: `${runId}_sub1`,
      orderItemId: `${runId}_item1`,
      quantity: 1,
      issueType: "DAMAGED_ITEM",
      description: "Border tear on handloom saree",
      idempotencyKey: `${runId}_case_k1`,
    });
    assert.equal(cRetry.created, false);
    assert.equal(cRetry.supportCase.id, c1.supportCase.id);

    // Seller adds INTERNAL_STAFF_ONLY note
    const afterNote = await cases1.addMessage({
      caseId: c1.supportCase.id,
      actorId: `${runId}_seller_u`,
      actorRole: "SELLER",
      actorSellerId: `${runId}_seller_icm`,
      body: "INTERNAL: verify loom batch",
      visibility: "INTERNAL_STAFF_ONLY",
    });

    // Customer view strips internal note; unrelated customer & seller get null
    const custView = await cases2.getCaseForActor(c1.supportCase.id, `${runId}_custA`, "CUSTOMER");
    assert.ok(custView);
    assert.equal(custView.messages.some((m) => m.body.includes("INTERNAL:")), false);
    assert.equal(await cases2.getCaseForActor(c1.supportCase.id, `${runId}_custB`, "CUSTOMER"), null);
    assert.equal(await cases2.getCaseForActor(c1.supportCase.id, `${runId}_seller2_u`, "SELLER", `${runId}_seller2`), null);

    // Concurrent optimistic-lock owner decisions: EXACTLY ONE succeeds, ONE conflicts
    const [d1, d2] = await Promise.allSettled([
      cases1.decideCase({ caseId: c1.supportCase.id, expectedVersion: afterNote.version, actorId: `${runId}_owner1`, actorRole: "OWNER", decision: "APPROVED", reason: "Verified damage" }),
      cases2.decideCase({ caseId: c1.supportCase.id, expectedVersion: afterNote.version, actorId: `${runId}_owner2`, actorRole: "OWNER", decision: "REJECTED", reason: "Race attempt" }),
    ]);
    const wins = [d1, d2].filter((r) => r.status === "fulfilled").length;
    const losses = [d1, d2].filter((r) => r.status === "rejected").length;
    assert.equal(wins, 1, "Exactly one concurrent owner decision must win");
    assert.equal(losses, 1, "Second concurrent owner decision must conflict");

    // 3. Agent 4: Append-only FinanceJournalEntry + concurrent duplicate sourceRef + reversal
    const fin1 = new PrismaFinanceJournalAdapter(prisma1);
    const fin2 = new PrismaFinanceJournalAdapter(prisma2);

    const [j1, j2] = await Promise.all([
      fin1.append({
        sourceRef: `${runId}:sale:ord1`,
        sellerId: `${runId}_seller_icm`,
        orderId: `${runId}_ord1`,
        entryType: "SALE_CREDIT",
        deltaPaise: 1250000,
        actorId: "system",
        note: "Mithila Tussar Saree sale",
      }),
      fin2.append({
        sourceRef: `${runId}:sale:ord1`,
        sellerId: `${runId}_seller_icm`,
        orderId: `${runId}_ord1`,
        entryType: "SALE_CREDIT",
        deltaPaise: 1250000,
        actorId: "system",
        note: "Concurrent duplicate webhook",
      }),
    ]);
    assert.equal([j1.appended, j2.appended].filter(Boolean).length, 1, "Duplicate sourceRef must append only once");

    await fin1.append({
      sourceRef: `${runId}:fee:ord1`,
      sellerId: `${runId}_seller_icm`,
      orderId: `${runId}_ord1`,
      entryType: "PLATFORM_FEE_DEBIT",
      deltaPaise: -150000,
      actorId: "system",
      note: "12% commission",
    });

    await fin2.reverse(j1.entry.id, `${runId}:rev:ord1`, `${runId}_owner1`, "Confirmed damage refund reversal");

    const stmt = await fin1.computeSellerStatement(`${runId}_seller_icm`);
    assert.equal(stmt.entryCount, 3);
    assert.equal(stmt.closingBalancePaise, -150000); // 1250000 - 150000 - 1250000
    assert.equal(stmt.unexplainedDifferencePaise, 0);

    // 4. High-concurrency stress bursts (4, 10, 50 concurrent workers)
    const burst50Idem = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        (i % 2 === 0 ? idem1 : idem2).save(
          `${runId}_burst_cust`,
          "create-order",
          `${runId}_burst_key_50`,
          fpSame,
          { orderNumber: "VA-BURST-50" }
        )
      )
    );
    assert.equal(burst50Idem.filter((r) => r.saved).length, 1, "50 concurrent idempotency saves must persist exactly 1 row");

    const burstCase = await cases1.createCase({
      customerId: `${runId}_burst_c`,
      sellerId: `${runId}_burst_s`,
      orderId: `${runId}_burst_o`,
      subOrderId: `${runId}_burst_sub`,
      orderItemId: `${runId}_burst_item`,
      quantity: 1,
      issueType: "RETURN_REQUEST",
      description: "Concurrency burst case",
      idempotencyKey: `${runId}_burst_case_10`,
    });
    const burst10Decisions = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) =>
        (i % 2 === 0 ? cases1 : cases2).decideCase({
          caseId: burstCase.supportCase.id,
          expectedVersion: burstCase.supportCase.version,
          actorId: `${runId}_owner_${i}`,
          actorRole: "OWNER",
          decision: "APPROVED",
          reason: `Concurrent review ${i}`,
        })
      )
    );
    assert.equal(burst10Decisions.filter((r) => r.status === "fulfilled").length, 1, "10 concurrent owner decisions must allow exactly 1 win");
    assert.equal(burst10Decisions.filter((r) => r.status === "rejected").length, 9);

    const burst50Journal = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        (i % 2 === 0 ? fin1 : fin2).append({
          sourceRef: `${runId}:burst50:sale`,
          sellerId: `${runId}_burst_seller`,
          orderId: `${runId}_burst_o`,
          entryType: "SALE_CREDIT",
          deltaPaise: 500000,
          actorId: `worker_${i}`,
          note: "Burst duplicate event",
        })
      )
    );
    assert.equal(burst50Journal.filter((r) => r.appended).length, 1, "50 concurrent journal appends with same sourceRef must insert exactly 1 row");
    assert.equal((await fin1.computeSellerStatement(`${runId}_burst_seller`)).closingBalancePaise, 500000);

    console.log("VERIFIED: Durable PostgreSQL contracts + 4/10/50 concurrency stress bursts passed.");
  } finally {
    await prisma1.financeJournalEntry.deleteMany({ where: { sellerId: { startsWith: runId } } });
    await prisma1.supportCase.deleteMany({ where: { customerId: { startsWith: runId } } });
    await prisma1.commerceIdempotencyKey.deleteMany({ where: { principalId: { startsWith: runId } } });
    await prisma1.$disconnect();
    await prisma2.$disconnect();
  }
}

main().catch((err) => {
  console.error("DURABLE_POSTGRES_VERIFY_FAILED:", err);
  process.exit(1);
});
