import { InMemoryRateLimitStore, type IRateLimitStore, type RateLimitConsumeResult } from "./rate-limiter.js";

const INCREMENT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {count, ttl}
`;

export class RedisRestRateLimitStore implements IRateLimitStore {
  readonly storeName = "RedisRestRateLimitStore";
  readonly isDistributed = true;
  private readonly endpoint: string;
  constructor(endpoint: string, private readonly token: string, private readonly transport: typeof fetch = fetch) {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || !token.trim()) {
      throw new Error("Invalid Redis REST rate limit configuration.");
    }
    this.endpoint = url.toString();
  }

  private async command(args: Array<string | number>): Promise<unknown> {
    const response = await this.transport(this.endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(3000),
      redirect: "error",
    });
    if (!response.ok) throw new Error("Rate limit store unavailable.");
    const payload = await response.json() as { result?: unknown; error?: unknown };
    if (payload.error || !("result" in payload)) throw new Error("Rate limit store command failed.");
    return payload.result;
  }

  async increment(key: string, windowMs: number, nowMs = Date.now()): Promise<RateLimitConsumeResult> {
    if (!Number.isSafeInteger(windowMs) || windowMs <= 0) throw new Error("Invalid rate limit window.");
    const result = await this.command(["EVAL", INCREMENT_SCRIPT, 1, key, windowMs]);
    if (!Array.isArray(result) || result.length !== 2 ||
        !Number.isSafeInteger(result[0]) || result[0] < 1 ||
        !Number.isSafeInteger(result[1]) || result[1] < 0 || result[1] > windowMs) {
      throw new Error("Invalid rate limit store response.");
    }
    return { count: result[0], resetAtMs: nowMs + result[1] };
  }

  async reset(key: string): Promise<void> {
    await this.command(["DEL", key]);
  }
}

export function createConfiguredRateLimitStore(env: NodeJS.ProcessEnv = process.env): IRateLimitStore {
  const endpoint = env.RATE_LIMIT_REDIS_REST_URL;
  const token = env.RATE_LIMIT_REDIS_REST_TOKEN;
  if (endpoint || token) {
    if (!endpoint || !token) throw new Error("Both Redis REST rate limit settings are required.");
    return new RedisRestRateLimitStore(endpoint, token);
  }
  if (env.RATE_LIMIT_REQUIRE_DISTRIBUTED === "true" || env.REDIS_URL || env.RATE_LIMIT_SHARED_STORE_URL) {
    throw new Error("Distributed rate limiting requires a configured Redis REST store or injected adapter.");
  }
  return new InMemoryRateLimitStore();
}
