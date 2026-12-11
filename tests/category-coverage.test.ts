import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/server/app.js";
import { FoundationRepository } from "../src/database/repository.js";
import { buildDefaultCategoriesList } from "../src/database/marketplace-helpers.js";

const existing = ["cat_ethnic", "cat_wedding", "cat_women", "cat_men", "cat_kids", "cat_footwear", "cat_accessories", "cat_royal_jewelry"];
describe("IKIO public category coverage", () => {
  it("keeps every existing navigation category in the shared taxonomy", async () => {
    const canonical = buildDefaultCategoriesList();
    expect(canonical.map(category => category.id)).toEqual(expect.arrayContaining(existing));
    expect(new Set(canonical.map(category => category.slug)).size).toBe(canonical.length);
    const html = readFileSync("public/index.html", "utf8");
    const staticCategories = [...html.matchAll(/href="\/category\/(cat_[a-z_]+)"/g)].map(match => match[1]);
    expect(canonical.map(category => category.id)).toEqual(expect.arrayContaining(staticCategories));
    const http = request(createApp({ repo: new FoundationRepository(undefined, { seedDemoCatalog: true }) }));
    const categories = (await http.get("/api/v1/categories").expect(200)).body.data;
    expect(categories.map((c: { id: string }) => c.id)).toEqual(canonical.map(c => c.id));
    for (const category of canonical) {
      await http.get("/category/" + category.id).expect(200);
      await http.get("/api/v1/products").query({ categoryId: category.slug }).expect(200);
      for (const sub of category.subcategories ?? []) {
        await http.get("/api/v1/products").query({ categoryId: category.id, subcategoryId: sub.slug }).expect(200);
      }
    }
    expect(categories.find((c: { id: string }) => c.id === "cat_royal_jewelry").productCount).toBe(0);
  });

  it("keeps empty categories visible and counts only marketplace listings", async () => {
    const repo = new FoundationRepository(undefined, { seedDemoCatalog: true });
    const http = request(createApp({ repo }));
    const before = await repo.listCategories();
    const [listing] = await repo.listApprovedProducts({ categoryId: "cat_ethnic" });
    await repo.updateProduct(listing.product.id, { marketplaceListed: false });
    const [publicCats, sellerListing] = await Promise.all([
      http.get("/api/v1/categories").expect(200),
      http.get("/api/v1/products").query({ categoryId: "cat_ethnic", store: listing.product.sellerId }).expect(200),
    ]);
    expect(publicCats.body.data.find((c: { id: string }) => c.id === "cat_ethnic").productCount)
      .toBe((before.find(c => c.id === "cat_ethnic")?.productCount ?? 0) - 1);
    expect(publicCats.body.data.find((c: { id: string }) => c.id === "cat_kids").productCount).toBe(0);
    expect(sellerListing.body.data.map((row: { product: { id: string } }) => row.product.id)).toContain(listing.product.id);
  });
});
