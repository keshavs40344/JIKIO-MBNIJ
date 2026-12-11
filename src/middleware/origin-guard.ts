import type { NextFunction, Request, Response } from "express";
import { resolveRuntimeEnvironment } from "../config/security-config.js";

const PAYMENT_CALLBACK_PATHS = new Set([
  "/api/v1/payments/paytm/callback",
  "/api/v1/payments/paytm/webhook",
]);

export function createCorsAndOriginGuard(env: NodeJS.ProcessEnv = process.env) {
  const runtime = resolveRuntimeEnvironment(env);
  const configuredOrigins = new Set(
    [env.ALLOWED_ORIGINS, env.IKIO_LIVE_ORIGIN, env.IKIO_DEMO_ORIGIN].filter(Boolean).join(",")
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
      if (runtime.isExplicitDevelopment && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]")) {
        return true;
      }
    }

    return false;
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    res.vary("Origin");
    const origin = req.headers.origin;
    if (!origin) {
      next();
      return;
    }

    const hostHeader = typeof req.headers.host === "string" ? req.headers.host : undefined;
    const allowed = isOriginPermitted(origin, hostHeader, req.protocol);

    if (allowed) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS");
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
    const isUnsafeMethod = !["GET", "HEAD", "OPTIONS"].includes(req.method.toUpperCase());
    if (isUnsafeMethod && !PAYMENT_CALLBACK_PATHS.has(req.baseUrl + req.path)) {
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
