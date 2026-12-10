import { NextFunction, Request, Response } from "express";
import { resolveRuntimeEnvironment } from "../config/security-config.js";

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_OBJECT_DEPTH = 20;

const NO_STORE_API_PREFIXES = [
  "/api/v1/auth",
  "/api/v1/customer",
  "/api/v1/seller",
  "/api/v1/admin",
  "/api/v1/payments",
  "/api/v1/private-storage",
  "/api/v1/checkout",
];

const PAYMENT_CALLBACK_PATHS = new Set([
  "/api/v1/payments/paytm/callback",
  "/api/v1/payments/paytm/webhook",
]);

export function containsDangerousKeysOrExcessDepth(value: unknown, depth: number = 0): { bad: boolean; reason?: string } {
  if (depth > MAX_OBJECT_DEPTH) {
    return { bad: true, reason: "Payload nesting depth exceeds security limit." };
  }
  if (!value || typeof value !== "object") {
    return { bad: false };
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const res = containsDangerousKeysOrExcessDepth(item, depth + 1);
      if (res.bad) return res;
    }
    return { bad: false };
  }

  for (const key of Object.getOwnPropertyNames(value)) {
    if (DANGEROUS_KEYS.has(key) || key.split(/[.[\]]/).some((seg) => DANGEROUS_KEYS.has(seg))) {
      return { bad: true, reason: `Prohibited key '${key}' rejected.` };
    }
    const prop = (value as Record<string, unknown>)[key];
    const res = containsDangerousKeysOrExcessDepth(prop, depth + 1);
    if (res.bad) return res;
  }

  return { bad: false };
}

export function rejectPrototypePollutionMiddleware(req: Request, res: Response, next: NextFunction): void {
  const bodyCheck = containsDangerousKeysOrExcessDepth(req.body);
  if (bodyCheck.bad) {
    res.status(400).json({
      success: false,
      error: {
        code: "INVALID_PAYLOAD_STRUCTURE",
        message: bodyCheck.reason || "Invalid request payload.",
      },
      meta: { requestId: req.requestId },
    });
    return;
  }

  const queryCheck = containsDangerousKeysOrExcessDepth(req.query);
  if (queryCheck.bad) {
    res.status(400).json({
      success: false,
      error: {
        code: "INVALID_QUERY_STRUCTURE",
        message: queryCheck.reason || "Invalid query parameters.",
      },
      meta: { requestId: req.requestId },
    });
    return;
  }

  next();
}

export function applySecurityHeadersMiddleware(env: NodeJS.ProcessEnv = process.env) {
  const runtime = resolveRuntimeEnvironment(env);

  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-XSS-Protection", "0");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' https: data:",
        "connect-src 'self'",
        "object-src 'none'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join("; ")
    );

    // Stage strict script policy without breaking existing inline storefront handlers.
    res.setHeader("Content-Security-Policy-Report-Only", [
      "default-src 'self'",
      "script-src 'self'",
      "script-src-attr 'none'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' https: data:",
      "connect-src 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "));

    if (runtime.isProduction || req.secure || req.headers["x-forwarded-proto"] === "https") {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }

    if (NO_STORE_API_PREFIXES.some((prefix) => req.path.startsWith(prefix))) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
      res.setHeader("Pragma", "no-cache");
    }

    next();
  };
}

export function createCorsAndOriginGuard(env: NodeJS.ProcessEnv = process.env) {
  const runtime = resolveRuntimeEnvironment(env);
  const configuredOrigins = new Set(
    (env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );

  function isOriginPermitted(originHeader: string, reqHost?: string, reqProtocol?: string): boolean {
    let parsed: URL;
    try {
      parsed = new URL(originHeader);
    } catch {
      return false;
    }

    if (!["http:", "https:"].includes(parsed.protocol) || parsed.origin !== originHeader) {
      return false;
    }

    if (configuredOrigins.has(parsed.origin)) {
      return true;
    }

    if (reqHost && parsed.protocol === `${reqProtocol}:` && parsed.host.toLowerCase() === reqHost.toLowerCase()) {
      return true;
    }

    if (!runtime.isProduction) {
      if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
        return true;
      }
    }

    return false;
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    const origin = req.headers.origin;
    if (!origin) {
      next();
      return;
    }

    const hostHeader = typeof req.headers.host === "string" ? req.headers.host : undefined;
    const allowed = isOriginPermitted(origin, hostHeader, req.protocol);

    if (allowed) {
      res.vary("Origin");
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Idempotency-Key");
      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }
      next();
      return;
    }

    if (req.method === "OPTIONS") {
      res.status(403).json({
        success: false,
        error: { code: "CORS_ORIGIN_DENIED", message: "Cross-origin request denied by security policy." },
        meta: { requestId: req.requestId },
      });
      return;
    }

    // Block untrusted cross-site state changes (anti-CSRF), excluding signed external payment callbacks
    const isUnsafeMethod = ["POST", "PUT", "PATCH", "DELETE"].includes(req.method.toUpperCase());
    if (isUnsafeMethod && !PAYMENT_CALLBACK_PATHS.has(req.path)) {
      res.status(403).json({
        success: false,
        error: { code: "CORS_ORIGIN_DENIED", message: "Untrusted cross-origin state-changing request denied." },
        meta: { requestId: req.requestId },
      });
      return;
    }

    next();
  };
}
