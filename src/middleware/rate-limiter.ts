import crypto from "crypto";
import { NextFunction, Request, Response } from "express";
import { AuditLogger } from "../audit/audit-logger.js";

export interface RateLimitConsumeResult {
  count: number;
  resetAtMs: number;
}

export interface IRateLimitStore {
  readonly storeName: string;
  readonly isDistributed: boolean;
  increment(key: string, windowMs: number, nowMs?: number): Promise<RateLimitConsumeResult>;
  reset?(key: string): Promise<void>;
}

interface MemoryBucket {
  count: number;
  resetAtMs: number;
}

/**
 * Single-instance in-memory fixed-window rate-limit store.
 * NOTE: Suitable for local development, isolated tests, or single-process nodes.
 * Multi-instance production deployments MUST inject a distributed IRateLimitStore
 * (e.g. Redis / database-backed atomic counter) via AppDependencies.rateLimitStore.
 */
export class InMemoryRateLimitStore implements IRateLimitStore {
  public readonly storeName = "InMemoryRateLimitStore";
  public readonly isDistributed = false;
  private buckets: Map<string, MemoryBucket> = new Map();
  private lastPruneAtMs = 0;

  public async increment(key: string, windowMs: number, nowMs: number = Date.now()): Promise<RateLimitConsumeResult> {
    if (!Number.isSafeInteger(windowMs) || windowMs <= 0) throw new Error("Invalid rate limit window.");
    this.pruneExpired(nowMs);

    const existing = this.buckets.get(key);
    if (!existing || existing.resetAtMs <= nowMs) {
      const created: MemoryBucket = { count: 1, resetAtMs: nowMs + windowMs };
      this.buckets.set(key, created);
      return { ...created };
    }

    existing.count += 1;
    return { count: existing.count, resetAtMs: existing.resetAtMs };
  }

  public async reset(key: string): Promise<void> {
    this.buckets.delete(key);
  }

  private pruneExpired(nowMs: number): void {
    if (nowMs - this.lastPruneAtMs < 60_000 && this.buckets.size < 2000) {
      return;
    }
    this.lastPruneAtMs = nowMs;
    for (const [k, bucket] of this.buckets.entries()) {
      if (bucket.resetAtMs <= nowMs) {
        this.buckets.delete(k);
      }
    }
  }
}

export interface RateLimitRule {
  scope: string;
  windowMs: number;
  maxRequests: number;
  extractKey: (req: Request) => string | null;
}

export interface RateLimiterOptions {
  limiterName: string;
  store: IRateLimitStore;
  rules: RateLimitRule[];
  auditLogger?: AuditLogger;
}

export function extractClientIp(req: Request): string {
  return (req.ip || req.socket?.remoteAddress || "unknown").trim().toLowerCase();
}

export function hashIdentifierForRateLimit(value: string): string {
  return crypto.createHash("sha256").update(value.trim().toLowerCase()).digest("hex").slice(0, 16);
}

/**
 * Auth & MFA brute-force protection middleware.
 * Counts ALL attempts (including HTTP 200 successes) so valid logins cannot
 * reset or weaken rate-limit protection, and emits uniform HTTP 429 responses
 * with Retry-After headers that never leak whether an account exists.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const nowMs = Date.now();
      let tightestRemaining = Number.POSITIVE_INFINITY;
      let tightestLimit = 0;
      let tightestResetAtMs = nowMs;
      let exceededRule: { scope: string; resetAtMs: number } | null = null;

      for (const rule of options.rules) {
        const rawKey = rule.extractKey(req);
        if (!rawKey) continue;

        const scopedKey = `rl:${options.limiterName}:${rule.scope}:${rawKey}`;
        const result = await options.store.increment(scopedKey, rule.windowMs, nowMs);
        const remaining = Math.max(0, rule.maxRequests - result.count);

        if (remaining < tightestRemaining) {
          tightestRemaining = remaining;
          tightestLimit = rule.maxRequests;
          tightestResetAtMs = result.resetAtMs;
        }

        if (result.count > rule.maxRequests && (!exceededRule || result.resetAtMs > exceededRule.resetAtMs)) {
          exceededRule = { scope: rule.scope, resetAtMs: result.resetAtMs };
        }
      }

      if (tightestLimit > 0) {
        res.setHeader("RateLimit-Limit", String(tightestLimit));
        res.setHeader("RateLimit-Remaining", String(Math.max(0, tightestRemaining)));
        res.setHeader("RateLimit-Reset", String(Math.ceil(tightestResetAtMs / 1000)));
      }

      if (exceededRule) {
        const retryAfterSeconds = Math.max(1, Math.ceil((exceededRule.resetAtMs - nowMs) / 1000));
        res.setHeader("Retry-After", String(retryAfterSeconds));
        res.setHeader("Cache-Control", "no-store");

        if (options.auditLogger) {
          await options.auditLogger.logSecurityEvent({
            actorId: req.user?.userId || null,
            actorRole: req.user?.role || "ANONYMOUS",
            action: "AUTH_RATE_LIMIT_EXCEEDED",
            targetType: "RateLimit",
            targetId: `${options.limiterName}:${exceededRule.scope}`,
            clientIp: req.ip,
            details: {
              limiter: options.limiterName,
              scope: exceededRule.scope,
              retryAfterSeconds,
            },
          });
        }

        res.status(429).json({
          success: false,
          error: {
            code: "RATE_LIMIT_EXCEEDED",
            message: "Too many requests. Please wait before trying again.",
            retryAfterSeconds,
          },
          meta: { requestId: req.requestId },
        });
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
