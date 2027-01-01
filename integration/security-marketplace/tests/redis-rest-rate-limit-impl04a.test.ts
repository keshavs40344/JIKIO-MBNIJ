import { describe, expect, it, vi } from "vitest";
import { RedisRestRateLimitStore, createConfiguredRateLimitStore } from "../src/middleware/redis-rest-rate-limit-store.js";

describe("Redis REST rate limit store", () => {
  it("uses an atomic EVAL command and returns the shared counter", async () => {
    const transport = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ result: [3, 900] })));
    const store = new RedisRestRateLimitStore("https://redis.invalid", "synthetic-token", transport as typeof fetch);
    expect(await store.increment("rl:test", 1000, 100)).toEqual({ count: 3, resetAtMs: 1000 });
    const args = JSON.parse(String(transport.mock.calls[0][1].body));
    expect(args[0]).toBe("EVAL");
    expect(args.slice(2)).toEqual([1, "rl:test", 1000]);
  });
  it("rejects insecure transport", () => {
    expect(() => new RedisRestRateLimitStore("http://redis.invalid", "synthetic-token")).toThrow();
  });
  it("fails closed when the provider is unavailable", async () => {
    const transport = vi.fn(async () => new Response("", { status: 503 }));
    const store = new RedisRestRateLimitStore("https://redis.invalid", "synthetic-token", transport as typeof fetch);
    await expect(store.increment("rl:test", 1000)).rejects.toThrow();
  });
  it("rejects malformed counter results", async () => {
    const transport = vi.fn(async () => new Response(JSON.stringify({ result: [0, -1] })));
    const store = new RedisRestRateLimitStore("https://redis.invalid", "synthetic-token", transport as typeof fetch);
    await expect(store.increment("rl:test", 1000)).rejects.toThrow();
  });
  it("requires complete distributed configuration", () => {
    expect(() => createConfiguredRateLimitStore({ RATE_LIMIT_REQUIRE_DISTRIBUTED: "true" })).toThrow();
    expect(() => createConfiguredRateLimitStore({ RATE_LIMIT_REDIS_REST_URL: "https://redis.invalid" })).toThrow();
  });
  it("retains local memory mode when distributed mode is not required", () => {
    expect(createConfiguredRateLimitStore({}).isDistributed).toBe(false);
  });
});
