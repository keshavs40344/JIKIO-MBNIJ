import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";

type Bucket = { count: number; expires: number };
export class AuthAttemptBudget {
  private readonly buckets = new Map<string, Bucket>();
  private lastSweep = 0;
  constructor(private readonly capacity = 20000, private readonly now = Date.now) {}
  consume(key: string, limit: number, windowMs: number): number {
    const now = this.now();
    if (now - this.lastSweep >= 60000 || this.buckets.size >= this.capacity) {
      for (const [id,b] of this.buckets) if (b.expires <= now) this.buckets.delete(id);
      this.lastSweep = now;
    }
    let b = this.buckets.get(key);
    if (!b || b.expires <= now) {
      if (this.buckets.size >= this.capacity && !b) return 60;
      b = { count: 0, expires: now + windowMs };
      this.buckets.set(key,b);
    }
    if (b.count >= limit) return Math.max(1, Math.ceil((b.expires-now)/1000));
    b.count++;
    return 0;
  }
}
export function createAuthAttemptGuard() {
  const budget = new AuthAttemptBudget();
  return (kind: "customer" | "admin" | "register") => (req: Request,res: Response,next: NextFunction): void => {
    // Do not use caller-supplied forwarding headers. Behind a proxy this is a shared
    // budget until an operator configures trusted proxy handling in a separate rollout.
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const ipKey = crypto.createHash("sha256").update(ip).digest("hex");
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0,254) : "";
    const accountKey = crypto.createHash("sha256").update(ipKey + ":" + email).digest("hex");
    const retry = budget.consume(kind + ":ip:" + ipKey, kind === "customer" ? 30 : 10,60000) ||
      (kind !== "register" && email ? budget.consume(kind + ":account:" + accountKey,8,15*60000) : 0);
    if (retry) {
      res.set("Retry-After",String(retry)).status(429).json({success:false,error:{code:"AUTH_RATE_LIMITED",message:"Too many attempts. Try again later."}});
      return;
    }
    next();
  };
}
