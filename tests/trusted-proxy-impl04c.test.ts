import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { resolveTrustedProxies } from "../src/config/trusted-proxy.js";

describe("Trusted reverse proxy", () => {
  it("defaults to no proxy trust", () => expect(resolveTrustedProxies({})).toBe(false));
  it("accepts explicit IPs and CIDRs", () => {
    expect(resolveTrustedProxies({ TRUSTED_PROXY_CIDRS: "127.0.0.1, 10.0.0.0/24, ::1" }))
      .toEqual(["127.0.0.1", "10.0.0.0/24", "::1"]);
  });
  it.each(["true", "1", "0.0.0.0/0", "::/0", "10.0.0.1/33", "bad", "127.0.0.1,"])("rejects %s", value => {
    expect(() => resolveTrustedProxies({ TRUSTED_PROXY_CIDRS: value })).toThrow();
  });
  it("ignores forged forwarded headers by default", async () => {
    const app = express();
    app.set("trust proxy", resolveTrustedProxies({}));
    app.get("/", (req, res) => res.json({ ip: req.ip, secure: req.secure }));
    const response = await request(app).get("/").set("X-Forwarded-For", "203.0.113.5").set("X-Forwarded-Proto", "https");
    expect(response.body.ip).not.toBe("203.0.113.5");
    expect(response.body.secure).toBe(false);
  });
});
