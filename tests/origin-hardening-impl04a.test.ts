import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createCorsAndOriginGuard } from "../src/middleware/origin-guard.js";

function app() {
  const server = express();
  server.use((_req, res, next) => { res.vary("Accept-Encoding"); next(); });
  server.use(createCorsAndOriginGuard({ NODE_ENV: "production", ALLOWED_ORIGINS: "https://shop.example.com" }));
  server.post("/change", (_req, res) => { res.sendStatus(200); });
  return server;
}

describe("IMPL-04A origin hardening", () => {
  it("accepts an explicitly configured canonical origin and preserves Vary", async () => {
    const res = await request(app()).post("/change").set("Origin", "https://shop.example.com");
    expect(res.status).toBe(200);
    expect(res.headers.vary).toContain("Accept-Encoding");
    expect(res.headers.vary).toContain("Origin");
  });
  it.each(["https://shop.example.com/path", "https://shop.example.com?x=1", "https://user@shop.example.com", "ftp://shop.example.com", "null"])("rejects invalid or untrusted origin %s", async (origin) => {
    expect((await request(app()).post("/change").set("Origin", origin)).status).toBe(403);
  });
  it("rejects same host with a different scheme", async () => {
    expect((await request(app()).post("/change").set("Host", "store.example.com").set("Origin", "https://store.example.com")).status).toBe(403);
  });
  it("accepts the same host and scheme", async () => {
    expect((await request(app()).post("/change").set("Host", "store.example.com").set("Origin", "http://store.example.com")).status).toBe(200);
  });
});

describe("marketplace integration", () => {
  it("allows configured live HTTPS through a reverse proxy without trusting forwarded headers", async () => {
    const server = express();
    server.use(createCorsAndOriginGuard({ NODE_ENV: "production", IKIO_LIVE_ORIGIN: "https://shop.example.com" }));
    server.post("/change", (_req, res) => { res.sendStatus(200); });
    await request(server).post("/change").set("Host", "shop.example.com").set("Origin", "https://shop.example.com").expect(200);
    await request(server).post("/change").set("Host", "shop.example.com").set("X-Forwarded-Host", "evil.example.com").set("Origin", "https://evil.example.com").expect(403);
  });
  it("denies cross-origin preflight and permits requests without Origin", async () => {
    await request(app()).options("/change").set("Origin", "https://evil.example.com").expect(403);
    await request(app()).post("/change").expect(200);
    const allowed = await request(app()).options("/change").set("Origin", "https://shop.example.com").expect(204);
    expect(allowed.headers["access-control-allow-origin"]).toBe("https://shop.example.com");
  });
});
