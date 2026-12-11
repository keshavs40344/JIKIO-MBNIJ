import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/server/app.js";
import { FoundationRepository } from "../src/database/repository.js";

describe("phase 1 catalogue API contracts", () => {
  const api = request(createApp({ repo: new FoundationRepository(undefined, { seedDemoCatalog: true }) }));
  it("validates filter shape, range and paging", async () => {
    for (const query of ["q=a&q=b", "limit=0", "limit=101", "offset=-1", "offset=1.5", "minPrice=oops", "minPrice=200&maxPrice=100", "sort=unknown", "minPrice=-1", "q=" + "x".repeat(201)]) {
      await api.get("/api/v1/products?" + query).expect(400).expect(res => expect(res.body.error.code).toBe("INVALID_CATALOGUE_QUERY"));
    }
  });
  it("returns bounded pages of the same public catalogue", async () => {
    const full = (await api.get("/api/v1/products").expect(200)).body;
    const first = (await api.get("/api/v1/products?limit=2").expect(200)).body;
    const next = (await api.get("/api/v1/products?limit=2&offset=2").expect(200)).body;
    expect(first.count).toBe(Math.min(2, full.count));
    expect(first.total).toBe(full.count);
    expect(first.hasMore).toBe(full.count > 2);
    expect([...first.data, ...next.data]).toEqual(full.data.slice(0,4));
  });
  it("returns readiness separately from health and no internal connection details", async () => {
    const repo = new FoundationRepository();
    const api = request(createApp({ repo }));
    await api.get("/api/v1/health").expect(200);
    await api.get("/api/v1/ready").expect("Cache-Control", "no-store").expect(res => {
      expect([200,503]).toContain(res.status);
      expect(Object.keys(res.body)).toEqual(["status"]);
    });
  });
});
