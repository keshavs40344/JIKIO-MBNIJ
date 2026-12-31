import { resolveRuntimeEnvironment } from "./security-config.js";

export type MarketplaceMode = "demo" | "live" | "development";

function httpsOrigin(raw: string | undefined, name: string): string | null {
  if (!raw?.trim()) return null;
  let url: URL;
  try { url = new URL(raw.trim()); }
  catch { throw new Error(`${name} must be an HTTPS origin.`); }
  if (url.protocol !== "https:" || url.href !== url.origin + "/" || url.username || url.password) {
    throw new Error(`${name} must be an HTTPS origin without credentials, a path, query or fragment.`);
  }
  return url.origin;
}

export function resolveMarketplaceMode(env: NodeJS.ProcessEnv = process.env) {
  const configured = env.IKIO_MODE?.trim();
  if (configured && !["demo", "live", "development"].includes(configured)) {
    throw new Error("IKIO_MODE must be demo, live or development.");
  }
  const legacyDemo = env.JIKIO_DEMO_MODE === "true";
  const production = env.NODE_ENV === "production";
  if (!production && resolveRuntimeEnvironment(env).isProduction) {
    throw new Error("Production requires NODE_ENV=production.");
  }
  if (legacyDemo && configured && configured !== "demo") throw new Error("Conflicting IKIO and legacy demo modes.");
  const mode = (configured || (legacyDemo ? "demo" : production ? "live" : "development")) as MarketplaceMode;
  if (production && mode !== "live") throw new Error("Production can run only in IKIO Live mode.");
  if (mode === "live" && !production) throw new Error("IKIO Live requires NODE_ENV=production.");
  if (mode === "demo" && (env.DATABASE_URL?.trim() || env.DIRECT_URL?.trim() || env.PERSISTENCE_BACKEND?.toLowerCase() === "postgres")) {
    throw new Error("IKIO Demo cannot connect to PostgreSQL. Remove database configuration and start the isolated demo.");
  }
  const demoOrigin = httpsOrigin(env.IKIO_DEMO_ORIGIN, "IKIO_DEMO_ORIGIN");
  const liveOrigin = httpsOrigin(env.IKIO_LIVE_ORIGIN, "IKIO_LIVE_ORIGIN");
  if (demoOrigin && demoOrigin === liveOrigin) throw new Error("IKIO Demo and Live must use different HTTPS origins.");
  return { mode, demoOrigin, liveOrigin };
}
