import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../src/server/app.js";
import { FoundationRepository } from "../src/database/repository.js";
import { TokenService } from "../src/auth/token.service.js";
import { SessionManager } from "../src/auth/session-manager.js";
import { SafeStorageService, LocalProtectedStorageProvider } from "../src/storage/storage.service.js";
import { AuditLogger } from "../src/audit/audit-logger.js";

describe("Phase 3 PLP & PDP Customer Experience Integration Tests", () => {
  let repo: FoundationRepository;
  let tokenService: TokenService;
  let sessionManager: SessionManager;
  let storageService: SafeStorageService;
  let auditLogger: AuditLogger;
  let app: any;

  beforeEach(async () => {
    repo = new FoundationRepository();
    tokenService = new TokenService("test-jwt-secret-min-32-chars-vespera-http-test", "15m");
    sessionManager = new SessionManager(repo);
    storageService = new SafeStorageService(new LocalProtectedStorageProvider());
    auditLogger = new AuditLogger(repo);

    app = createApp({
      repo,
      tokenService,
      sessionManager,
      storageService,
      auditLogger,
    });
  });

  // --------------------------------------------------------------------------
  // 1. CATALOG / PLP DISCOVERY & FILTERING
  // --------------------------------------------------------------------------
  it("GET /api/v1/products returns all approved products with authentic pricing & variant structures", async () => {
    const res = await request(app).get("/api/v1/products");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(7);

    // Verify each item has consistent pricing integrity: mrp >= price
    res.body.data.forEach((item: any) => {
      expect(item.product).toBeDefined();
      expect(item.product.id).toBeDefined();
      expect(item.product.title).toBeDefined();
      expect(item.product.fabricMaterial).toBeDefined();
      expect(Array.isArray(item.variants)).toBe(true);
      expect(item.variants.length).toBeGreaterThan(0);

      item.variants.forEach((v: any) => {
        expect(v.price).toBeGreaterThan(0);
        if (v.mrp) {
          expect(v.mrp).toBeGreaterThanOrEqual(v.price);
        }
      });
    });
  });

  it("filters products correctly by categoryId", async () => {
    const res = await request(app).get("/api/v1/products?categoryId=cat_ethnic");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    res.body.data.forEach((item: any) => {
      expect(item.product.categoryId).toBe("cat_ethnic");
    });
  });

  it("filters products correctly by occasion", async () => {
    const res = await request(app).get("/api/v1/products?occasion=Wedding");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    res.body.data.forEach((item: any) => {
      expect(item.product.occasion).toBe("Wedding");
    });
  });

  it("filters products correctly by fabric", async () => {
    const res = await request(app).get("/api/v1/products?fabric=Tussar Silk");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    res.body.data.forEach((item: any) => {
      expect(item.product.fabricMaterial).toBe("Tussar Silk");
    });
  });

  it("sorts products ascending by price", async () => {
    const res = await request(app).get("/api/v1/products?sort=price_asc");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const prices = res.body.data.map((item: any) => item.variants[0].price);
    for (let i = 0; i < prices.length - 1; i++) {
      expect(prices[i]).toBeLessThanOrEqual(prices[i + 1]);
    }
  });

  it("sorts products descending by price", async () => {
    const res = await request(app).get("/api/v1/products?sort=price_desc");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const prices = res.body.data.map((item: any) => item.variants[0].price);
    for (let i = 0; i < prices.length - 1; i++) {
      expect(prices[i]).toBeGreaterThanOrEqual(prices[i + 1]);
    }
  });

  // --------------------------------------------------------------------------
  // 2. PRODUCT DETAIL PAGE (PDP) LOOKUP & INTEGRITY
  // --------------------------------------------------------------------------
  it("GET /api/v1/products/:slug returns full PDP payload with variant matrix", async () => {
    const res = await request(app).get("/api/v1/products/handpainted-madhubani-tussar-silk-saree");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const data = res.body.data;
    expect(data.product.id).toBe("prod_madhubani_tussar_sari");
    expect(data.product.fabricMaterial).toBe("Tussar Silk");
    expect(data.product.careInstructions).toBeDefined();
    expect(data.sellerStoreName).toBeDefined();
    expect(data.variants.length).toBe(2); // Ecru and Madder Red
  });

  it("identifies multi-size garments requiring customer size selection", async () => {
    // Mojaris has 3 sizes: UK 8, UK 9, UK 10
    const resMojaris = await request(app).get("/api/v1/products/handcrafted-zardozi-leather-mojaris");
    expect(resMojaris.status).toBe(200);
    const mojarisSizes = Array.from(new Set(resMojaris.body.data.variants.map((v: any) => v.sizeName || v.size)));
    expect(mojarisSizes.length).toBeGreaterThan(1);
    expect(mojarisSizes).toContain("UK 8");
    expect(mojarisSizes).toContain("UK 9");
    expect(mojarisSizes).toContain("UK 10");

    // Bandhgala has 3 sizes: 38 (S), 40 (M), 42 (L)
    const resBandhgala = await request(app).get("/api/v1/products/tussar-silk-embroidered-bandhgala");
    expect(resBandhgala.status).toBe(200);
    const bandhgalaSizes = Array.from(new Set(resBandhgala.body.data.variants.map((v: any) => v.sizeName || v.size)));
    expect(bandhgalaSizes.length).toBeGreaterThan(1);

    // Madhubani Silk Saree is Free Size
    const resSaree = await request(app).get("/api/v1/products/handpainted-madhubani-tussar-silk-saree");
    expect(resSaree.status).toBe(200);
    const sareeSizes = Array.from(new Set(resSaree.body.data.variants.map((v: any) => v.sizeName || v.size)));
    expect(sareeSizes).toEqual(["Free Size"]);
  });

  it("returns 404 with error message for non-existent product slug", async () => {
    const res = await request(app).get("/api/v1/products/non-existent-heirloom-garment");
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error?.message).toMatch(/not found/i);
  });
});
