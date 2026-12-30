import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import request from "supertest";
import { createApp } from "../src/server/app.js";
import { FoundationRepository } from "../src/database/repository.js";
import { TokenService } from "../src/auth/token.service.js";
import { SessionManager } from "../src/auth/session-manager.js";
import { SafeStorageService, LocalProtectedStorageProvider } from "../src/storage/storage.service.js";
import { AuditLogger } from "../src/audit/audit-logger.js";
import { buildDemoMarketplaceDataset, summarizeDemoDataset } from "../src/demo/demo-marketplace-seed.js";
import { buildHomepageExperience, validateNewsletterSubscription } from "../src/storefront/marketplace-experience.js";
import { buildSellerStockAlerts, computeSellerCommissionBreakdownPaise, validateStoreBuilderConfig } from "../src/seller/seller-os.js";
import { ContentWorkflowStore, evaluateRiskSignals } from "../src/admin/operations-hub.js";

describe("Phase 8 & 9: Complete Marketplace Experience & Luxury Design System", () => {
  it("Agent 5: builds deterministic isolated demo dataset (3 sellers, 12 categories, 156 products)", () => {
    const snapA = buildDemoMarketplaceDataset();
    const snapB = buildDemoMarketplaceDataset();
    expect(snapA).toEqual(snapB); // deterministic reset
    expect(snapA.isSyntheticDemo).toBe(true);
    expect(snapA.sellers).toHaveLength(3);
    expect(snapA.categories).toHaveLength(12);
    expect(snapA.products).toHaveLength(156);
    expect(snapA.products.every((p) => p.isSyntheticDemo)).toBe(true);

    const summary = summarizeDemoDataset(snapA);
    expect(summary.productCount).toBe(156);
    expect(summary.soldOutCount).toBeGreaterThan(0);
    expect(summary.lowStockCount).toBeGreaterThan(0);
  });

  it("Agent 1 & 2: serves editorial homepage, enforces newsletter consent, stock alerts & store builder", () => {
    const home = buildHomepageExperience();
    expect(home.sections.some((s) => s.id === "hero_mithila")).toBe(true);
    expect(validateNewsletterSubscription({ email: "a@b.com", consentGranted: false }).ok).toBe(false);
    expect(validateNewsletterSubscription({ email: "a@b.com", consentGranted: true }).ok).toBe(true);

    const alerts = buildSellerStockAlerts([
      { sku: "SKU-0", availableStock: 0, dailySalesVelocity: 2 },
      { sku: "SKU-1", availableStock: 1, dailySalesVelocity: null },
      { sku: "SKU-OK", availableStock: 20, dailySalesVelocity: 1 },
    ]);
    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toMatchObject({ sku: "SKU-0", severity: "OUT_OF_STOCK", daysOfCover: 0 });
    expect(alerts[1]).toMatchObject({ sku: "SKU-1", severity: "CRITICAL", daysOfCover: null });

    expect(
      validateStoreBuilderConfig({
        sellerId: "demo_seller_icm",
        storeName: "ICM Madhubani Atelier",
        tagline: "Handpainted Mithila heritage textiles",
        themePreset: "HERITAGE_FOREST",
        seoTitle: "ICM Madhubani | IKIO",
        seoDescription: "Verified Mithila handloom sarees and dupattas.",
        featuredSections: ["hero", "collections"],
      }).ok
    ).toBe(true);

    expect(computeSellerCommissionBreakdownPaise(1000000, 0.12)).toEqual({
      grossSalesPaise: 1000000,
      commissionRate: 0.12,
      commissionPaise: 120000,
      netProceedsPaise: 880000,
    });
  });

  it("Agent 3 & 4: includes reduced-motion luxury CSS tokens, CMS revisions, and read-only risk signals", () => {
    const css = fs.readFileSync(path.resolve("public/jikio-design-system.css"), "utf8");
    expect(css).toContain("--ikio-accent-forest");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain("min-width: 1920px");
    const indexHtml = fs.readFileSync(path.resolve("public/index.html"), "utf8");
    expect(indexHtml).toContain('href="/jikio-design-system.css"');

    const cms = new ContentWorkflowStore();
    cms.saveDraft({ sectionKey: "hero_mithila", title: "Draft 1", body: "Story", actorId: "owner_1" });
    const pub = cms.publish("hero_mithila", "owner_1");
    expect(pub.current.status).toBe("PUBLISHED");
    expect(pub.history).toHaveLength(1);

    const signals = evaluateRiskSignals({
      sellerCancellationCounts: [{ sellerId: "s1", cancellations24h: 6 }],
      paymentMismatches: [{ orderId: "o1", expectedPaise: 10000, receivedPaise: 9000 }],
    });
    expect(signals).toHaveLength(2);
    expect(signals.every((s) => s.requiresManualReview)).toBe(true);
  });

  it("strictly blocks /api/v1/demo/dataset-summary in live mode while allowing in demo/dev", async () => {
    const makeApp = (secret: string) => {
      const repo = new FoundationRepository();
      return createApp({
        repo,
        tokenService: new TokenService(secret, "15m"),
        sessionManager: new SessionManager(repo),
        storageService: new SafeStorageService(new LocalProtectedStorageProvider(undefined, secret)),
        auditLogger: new AuditLogger(repo),
      });
    };

    const devApp = makeApp(crypto.randomBytes(32).toString("hex"));
    const devRes = await request(devApp).get("/api/v1/demo/dataset-summary");
    expect(devRes.status).toBe(200);
    expect(devRes.body.data.productCount).toBe(156);

    const homeRes = await request(devApp).get("/api/v1/experience/homepage");
    expect(homeRes.status).toBe(200);

    const catRes = await request(devApp).get("/api/v1/demo/catalog?seller=demo_seller_icm&inStock=1&page=1&limit=10");
    expect(catRes.status).toBe(200);
    expect(catRes.body.isSyntheticDemo).toBe(true);
    expect(catRes.body.data.items).toHaveLength(10);
    expect(catRes.body.data.items.every((p: any) => p.sellerId === "demo_seller_icm" && p.availableStock > 0)).toBe(true);

    const hiRes = await request(devApp).get(`/api/v1/demo/catalog?q=${encodeURIComponent("साड़ी")}`);
    expect(hiRes.status).toBe(200);
    expect(hiRes.body.data.total).toBeGreaterThan(0);

    const prevEnv = process.env.NODE_ENV;
    const prevMode = process.env.IKIO_MODE;
    process.env.NODE_ENV = "production";
    process.env.IKIO_MODE = "live";
    try {
      const liveApp = makeApp(crypto.randomBytes(32).toString("hex"));
      const liveRes = await request(liveApp).get("/api/v1/demo/dataset-summary");
      expect(liveRes.status).toBe(403);
      expect(liveRes.body.error.code).toBe("DEMO_DISABLED_IN_LIVE");

      const liveCat = await request(liveApp).get("/api/v1/demo/catalog");
      expect(liveCat.status).toBe(403);
      expect(liveCat.body.error.code).toBe("DEMO_DISABLED_IN_LIVE");
    } finally {
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
      if (prevMode === undefined) delete process.env.IKIO_MODE;
      else process.env.IKIO_MODE = prevMode;
    }
  });
});
