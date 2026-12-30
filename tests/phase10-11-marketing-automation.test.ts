import { describe, expect, it } from "vitest";
import crypto from "node:crypto";
import request from "supertest";
import { createApp } from "../src/server/app.js";
import { FoundationRepository } from "../src/database/repository.js";
import { TokenService } from "../src/auth/token.service.js";
import { SessionManager } from "../src/auth/session-manager.js";
import { PasswordService } from "../src/auth/password.service.js";
import { SafeStorageService, LocalProtectedStorageProvider } from "../src/storage/storage.service.js";
import { AuditLogger } from "../src/audit/audit-logger.js";
import { UserRole } from "../src/types/auth.js";
import {
  CampaignStore,
  computeMarketingMetrics,
  evaluateCouponDiscountPaise,
  evaluateCrmEligibility,
} from "../src/marketing/marketing-agency.js";
import { AutomationEngine, buildDefaultAutomationWorkflows } from "../src/automation/workflow-engine.js";

describe("Phase 11: Integrated Marketing Agency & Business Automation", () => {
  it("enforces campaign approval, seller isolation, CRM consent, coupon paise math and null-safe analytics", () => {
    const store = new CampaignStore();
    const c = store.createDraft({
      id: "camp_1",
      title: "Mithila Festive Edit",
      scope: "SELLER",
      sellerId: "seller_icm",
      objective: "FESTIVAL",
      budgetPaise: 500000,
      startAt: "2026-12-01T00:00:00Z",
      endAt: "2026-12-15T00:00:00Z",
      createdBy: "seller_u1",
    });
    expect(c.simulationOnly).toBe(true);
    expect(store.listForActor("SELLER", "seller_other")).toHaveLength(0);
    expect(store.listForActor("SELLER", "seller_icm")).toHaveLength(1);
    expect(store.approve(c.id, "owner_1").status).toBe("APPROVED");

    expect(evaluateCrmEligibility({ customerId: "c1", marketingConsent: false, suppressed: false, unsubscribed: false }).eligible).toBe(false);
    expect(evaluateCrmEligibility({ customerId: "c2", marketingConsent: true, suppressed: true, unsubscribed: false }).eligible).toBe(false);
    expect(evaluateCrmEligibility({ customerId: "c3", marketingConsent: true, suppressed: false, unsubscribed: true }).eligible).toBe(false);
    expect(evaluateCrmEligibility({ customerId: "c4", marketingConsent: true, suppressed: false, unsubscribed: false }).eligible).toBe(true);

    const discount = evaluateCouponDiscountPaise(
      { code: "MITHILA10", kind: "PERCENT", value: 10, minOrderPaise: 200000, maxDiscountPaise: 150000, usageLimit: 10, usedCount: 0, expiresAt: new Date("2027-12-31T00:00:00Z") },
      1000000
    );
    expect(discount).toEqual({ valid: true, discountPaise: 100000 });

    const honest = computeMarketingMetrics({});
    expect(honest.conversionRatePct).toBeNull();
    expect(honest.roas).toBeNull();
    expect(honest.cacPaise).toBeNull();
    expect(honest.insufficientData).toBe(true);
  });

  it("enforces automation idempotency, retry limits, manual disable, and demo/live isolation", () => {
    const engine = new AutomationEngine();
    for (const wf of buildDefaultAutomationWorkflows("DEMO")) engine.register(wf);

    let runs = 0;
    const first = engine.run({ workflowId: "wf_low_stock", idempotencyKey: "alert-1", environment: "DEMO", handler: () => { runs++; } });
    const dup = engine.run({ workflowId: "wf_low_stock", idempotencyKey: "alert-1", environment: "DEMO", handler: () => { runs++; } });
    expect(first.outcome).toBe("SUCCEEDED");
    expect(dup.outcome).toBe("SKIPPED_DUPLICATE");
    expect(runs).toBe(1);

    // Disabled workflow skipped
    expect(engine.run({ workflowId: "wf_campaign_sched", idempotencyKey: "camp-1", environment: "DEMO", handler: () => { runs++; } }).outcome).toBe("SKIPPED_DISABLED");

    // Cross-environment execution blocked
    expect(() => engine.run({ workflowId: "wf_low_stock", idempotencyKey: "live-1", environment: "LIVE", handler: () => {} })).toThrow(/ENVIRONMENT_ISOLATION/);

    // Retry exhaustion recorded cleanly
    const fail = engine.run({
      workflowId: "wf_low_stock",
      idempotencyKey: "fail-1",
      environment: "DEMO",
      handler: () => { throw new Error("boom"); },
    });
    expect(fail.outcome).toBe("FAILED_RETRY_EXHAUSTED");
    expect(fail.attempt).toBe(3); // 1 initial + 2 retries
  });

  it("enforces owner authorization on marketing analytics & automation APIs and evaluates demo coupon", async () => {
    const repo = new FoundationRepository();
    const secret = crypto.randomBytes(32).toString("hex");
    const tokenService = new TokenService(secret, "15m");
    const pw = await PasswordService.hash("TestPass2026!#");
    const now = new Date();
    await repo.createUser({ id: "p11_owner", email: "o@p11.local", phone: "+919000000051", passwordHash: pw, role: UserRole.SUPER_ADMIN, isActive: true, isMfaEnabled: false, createdAt: now, updatedAt: now });
    await repo.createUser({ id: "p11_cust", email: "c@p11.local", phone: "+919000000052", passwordHash: pw, role: UserRole.CUSTOMER, isActive: true, isMfaEnabled: false, createdAt: now, updatedAt: now });

    const issue = async (userId: string, email: string, role: UserRole) => {
      const sid = crypto.randomUUID();
      await repo.createSession({ id: sid, userId, tokenHash: TokenService.hashToken(sid), expiresAt: new Date(Date.now() + 900_000), ipHash: "t", userAgent: "v", createdAt: now });
      return tokenService.signAccessToken({ userId, email, role, sessionId: sid, sellerId: null });
    };
    const ownerTok = await issue("p11_owner", "o@p11.local", UserRole.SUPER_ADMIN);
    const custTok = await issue("p11_cust", "c@p11.local", UserRole.CUSTOMER);

    const app = createApp({
      repo,
      tokenService,
      sessionManager: new SessionManager(repo),
      storageService: new SafeStorageService(new LocalProtectedStorageProvider(undefined, secret)),
      auditLogger: new AuditLogger(repo),
    });

    expect((await request(app).get("/api/v1/admin/marketing/analytics").set("Authorization", `Bearer ${custTok}`)).status).toBe(403);
    expect((await request(app).get("/api/v1/admin/automation/workflows").set("Authorization", `Bearer ${custTok}`)).status).toBe(403);

    const mRes = await request(app).get("/api/v1/admin/marketing/analytics").set("Authorization", `Bearer ${ownerTok}`);
    expect(mRes.status).toBe(200);
    expect(mRes.body.data.roas).toBeNull();

    const wRes = await request(app).get("/api/v1/admin/automation/workflows").set("Authorization", `Bearer ${ownerTok}`);
    expect(wRes.status).toBe(200);
    expect(wRes.body.data.workflows.length).toBeGreaterThanOrEqual(5);

    const cpRes = await request(app).post("/api/v1/marketing/coupons/evaluate").send({ code: "MITHILA10", orderSubtotalPaise: 500000 });
    expect(cpRes.status).toBe(200);
    expect(cpRes.body.data.discountPaise).toBe(50000);
  });
});
