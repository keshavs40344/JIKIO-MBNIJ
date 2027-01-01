import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import crypto from "node:crypto";
import { createApp } from "../src/server/app.js";
import { FoundationRepository } from "../src/database/repository.js";
import { TokenService } from "../src/auth/token.service.js";
import { SessionManager } from "../src/auth/session-manager.js";
import { PasswordService } from "../src/auth/password.service.js";
import { SafeStorageService, LocalProtectedStorageProvider } from "../src/storage/storage.service.js";
import { AuditLogger } from "../src/audit/audit-logger.js";
import { UserRole } from "../src/types/auth.js";

describe("Phase 6B: Durable runtime DI & live-mode fail-closed", () => {
  it("actively routes support metrics & case lookup through injected durableAdapters", async () => {
    const repo = new FoundationRepository();
    const tokenService = new TokenService("test-jwt-secret-min-32-chars-phase6b-runtime", "15m");
    const pw = await PasswordService.hash("TestPass2026!#");
    const now = new Date();
    await repo.createUser({
      id: "p6b_owner",
      email: "owner@p6b.local",
      phone: "+919000000099",
      passwordHash: pw,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      isMfaEnabled: false,
      createdAt: now,
      updatedAt: now,
    });
    const sessionId = crypto.randomUUID();
    await repo.createSession({
      id: sessionId,
      userId: "p6b_owner",
      tokenHash: TokenService.hashToken(sessionId),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      ipHash: "test",
      userAgent: "vitest",
      createdAt: now,
    });
    const ownerToken = tokenService.signAccessToken({
      userId: "p6b_owner",
      email: "owner@p6b.local",
      role: UserRole.SUPER_ADMIN,
      sessionId,
      sellerId: null,
    });

    const computeMetrics = vi.fn().mockResolvedValue({
      totalCases: 7,
      openCount: 2,
      overdueCount: 0,
      reopenedCount: 1,
      avgFirstResponseMs: 120000,
      avgResolutionMs: 3600000,
    });
    const fakeDurable = {
      idempotency: { lookup: vi.fn(), save: vi.fn() },
      supportCases: {
        createCase: vi.fn(),
        addMessage: vi.fn(),
        decideCase: vi.fn(),
        getCaseForActor: vi.fn(),
        computeMetrics,
      },
      financeJournal: { append: vi.fn(), reverse: vi.fn(), computeSellerStatement: vi.fn() },
    } as any;

    const app = createApp({
      repo,
      tokenService,
      sessionManager: new SessionManager(repo),
      storageService: new SafeStorageService(new LocalProtectedStorageProvider()),
      auditLogger: new AuditLogger(repo),
      durableAdapters: fakeDurable,
    });

    const res = await request(app)
      .get("/api/v1/admin/cases/metrics")
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.storageBackend).toBe("postgres");
    expect(res.body.data.totalCases).toBe(7);
    expect(computeMetrics).toHaveBeenCalledTimes(1);
  });

  it("fails closed with 503 DURABLE_STORAGE_REQUIRED in live mode without durableAdapters", async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevMode = process.env.IKIO_MODE;
    process.env.NODE_ENV = "production";
    process.env.IKIO_MODE = "live";
    try {
      const repo = new FoundationRepository();
      const tokenService = new TokenService(crypto.randomBytes(32).toString("hex"), "15m");
      const pw = await PasswordService.hash("TestPass2026!#");
      const now = new Date();
      await repo.createUser({
        id: "p6b_live_owner",
        email: "liveowner@p6b.local",
        phone: "+919000000098",
        passwordHash: pw,
        role: UserRole.SUPER_ADMIN,
        isActive: true,
        isMfaEnabled: false,
        createdAt: now,
        updatedAt: now,
      });
      const sessionId = crypto.randomUUID();
      await repo.createSession({
        id: sessionId,
        userId: "p6b_live_owner",
        tokenHash: TokenService.hashToken(sessionId),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        ipHash: "test",
        userAgent: "vitest",
        createdAt: now,
      });
      const ownerToken = tokenService.signAccessToken({
        userId: "p6b_live_owner",
        email: "liveowner@p6b.local",
        role: UserRole.SUPER_ADMIN,
        sessionId,
        sellerId: null,
      });

      const app = createApp({
        repo,
        tokenService,
        sessionManager: new SessionManager(repo),
        storageService: new SafeStorageService(new LocalProtectedStorageProvider(undefined, crypto.randomBytes(32).toString("hex"))),
        auditLogger: new AuditLogger(repo),
      });

      const res = await request(app)
        .get("/api/v1/admin/cases/metrics")
        .set("Authorization", `Bearer ${ownerToken}`);
      expect(res.status).toBe(503);
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevMode === undefined) delete process.env.IKIO_MODE;
      else process.env.IKIO_MODE = prevMode;
    }
  });
});
