import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { RedisRestRateLimitStore } from "../src/middleware/redis-rest-rate-limit-store.js";

const endpoint = process.env.TEST_REDIS_REST_URL;
const token = process.env.TEST_REDIS_REST_TOKEN;
if (Boolean(endpoint) !== Boolean(token)) throw new Error("Incomplete live Redis test configuration.");

describe.skipIf(!endpoint || !token)("Live Redis REST rate limiting", () => {
  it("shares atomic counters across independent instances and resets isolated keys", async () => {
    const a = new RedisRestRateLimitStore(endpoint!, token!);
    const b = new RedisRestRateLimitStore(endpoint!, token!);
    const key = "jikio:integration:" + randomUUID();
    try {
      const results = await Promise.all(Array.from({ length: 12 }, (_, i) =>
        (i % 2 ? a : b).increment(key, 60000)));
      expect(results.map(r => r.count).sort((x, y) => x - y)).toEqual(
        Array.from({ length: 12 }, (_, i) => i + 1));
      await b.reset(key);
      expect((await a.increment(key, 60000)).count).toBe(1);
    } finally {
      await a.reset(key);
    }
  }, 30000);

  it("expires counters without extending the original window", async () => {
    const store = new RedisRestRateLimitStore(endpoint!, token!);
    const key = "jikio:integration:" + randomUUID();
    try {
      expect((await store.increment(key, 1000)).count).toBe(1);
      await new Promise(resolve => setTimeout(resolve, 1500));
      expect((await store.increment(key, 1000)).count).toBe(1);
    } finally {
      await store.reset(key);
    }
  }, 15000);
});
