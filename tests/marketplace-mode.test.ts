import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/server/app.js";
import { resolveMarketplaceMode } from "../src/config/marketplace-mode.js";
import { createMarketplaceRepository } from "../src/database/repository-factory.js";
import { FoundationRepository } from "../src/database/repository.js";
import { TokenService } from "../src/auth/token.service.js";
import { UserRole } from "../src/types/auth.js";

afterEach(() => vi.unstubAllEnvs());

describe("IKIO deployment mode isolation", () => {
  it("refuses demo when a database is present or the runtime is production", () => {
    expect(() => resolveMarketplaceMode({ IKIO_MODE: "demo", NODE_ENV: "production" })).toThrow("only in IKIO Live");
    expect(() => resolveMarketplaceMode({ IKIO_MODE: "demo", DATABASE_URL: "postgresql://localhost/example" })).toThrow("cannot connect");
    expect(() => resolveMarketplaceMode({ IKIO_MODE: "demo", DIRECT_URL: "postgresql://localhost/example" })).toThrow("cannot connect");
    expect(() => resolveMarketplaceMode({ IKIO_MODE: "live", NODE_ENV: "test" })).toThrow("NODE_ENV=production");
    expect(() => createMarketplaceRepository({ IKIO_MODE: "live", NODE_ENV: "production" })).toThrow("DATABASE_URL");
  });
  it("keeps demo and live on distinct HTTPS origins", () => {
    expect(() => resolveMarketplaceMode({ IKIO_DEMO_ORIGIN: "https://shop.example", IKIO_LIVE_ORIGIN: "https://shop.example/" })).toThrow("different");
    for (const value of ["http://shop.example", "https://shop.example/demo", "https://shop.example/?x=1", "https://example.test@shop.example"]) {
      expect(() => resolveMarketplaceMode({ IKIO_LIVE_ORIGIN: value })).toThrow("HTTPS origin");
    }
    expect(resolveMarketplaceMode({ JIKIO_DEMO_MODE: "true" }).mode).toBe("demo");
    expect(resolveMarketplaceMode({ NODE_ENV: "production" }).mode).toBe("live");
    expect(createMarketplaceRepository({ IKIO_MODE: "demo" }).backend).toBe("memory");
  });
  it("shows only mode publicly and returns deployment links only to the signed-in owner", async () => {
    // The workflow provides PostgreSQL for a different test step; this test is deliberately isolated.
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("DIRECT_URL", "");
    vi.stubEnv("PERSISTENCE_BACKEND", "");
    vi.stubEnv("IKIO_MODE", "demo");
    vi.stubEnv("IKIO_DEMO_ORIGIN", "https://demo.example");
    vi.stubEnv("IKIO_LIVE_ORIGIN", "https://shop.example");
    const repo = new FoundationRepository(undefined, { seedDemoCatalog: true });
    const tokens = new TokenService("test-runtime-environment-ikio-token-only", "15m");
    const api = request(createApp({ repo, tokenService: tokens, allowSimulatedCheckout: true }));
    const token = async (role: UserRole) => {
      const id = "mode-user-" + role;
      const email = id + "@example.test";
      const sessionId = id + "-session";
      await repo.createUser({ id, email, passwordHash: "fixture-only", role, isActive: true, isMfaEnabled: false, createdAt: new Date(), updatedAt: new Date() });
      await repo.createSession({ id: sessionId, userId: id, tokenHash: id, expiresAt: new Date(Date.now() + 300000), createdAt: new Date() });
      return "Bearer " + tokens.signAccessToken({ userId: id, email, role, sessionId });
    };
    await api.get("/api/v1/runtime-mode").expect(200).expect({ mode: "demo", simulatedCheckout: true });
    await api.get("/api/v1/admin/environments").expect(401);
    await api.get("/api/v1/admin/environments").set("Authorization", await token(UserRole.CUSTOMER)).expect(403);
    await api.get("/api/v1/admin/environments").set("Authorization", await token(UserRole.SUPER_ADMIN)).expect(200)
      .expect({ mode: "demo", links: { demo: "https://demo.example", live: "https://shop.example" }, liveCheckout: false });
  });
});
