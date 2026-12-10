import { resolveDatabaseUrl, isPlaceholderDatabaseUrl } from "../config/security-config.js";
import { FoundationRepository } from "./repository.js";
import { PrismaMarketplaceRepository } from "./prisma-repository.js";

const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function marketplaceDatabaseUrl(env = process.env, migrate = false): string | undefined {
  const raw = (migrate ? env.DIRECT_URL : undefined) || env.DATABASE_URL;
  if (!raw?.trim()) {
    resolveDatabaseUrl(env);
    return undefined;
  }
  if (isPlaceholderDatabaseUrl(raw)) throw new Error("Configure a valid JIKIO database connection.");
  const url = new URL(raw);
  url.searchParams.set("schema", "jikio_app");
  if (!localHosts.has(url.hostname)) {
    url.searchParams.set("sslmode", "require");
    url.searchParams.set("sslaccept", "strict");
    if (env.DATABASE_CA_FILE) url.searchParams.set("sslcert", env.DATABASE_CA_FILE);
    if (!url.searchParams.has("connect_timeout")) url.searchParams.set("connect_timeout", "10");
  }
  return resolveDatabaseUrl({ ...env, DATABASE_URL: url.toString() }) ?? undefined;
}

export function createMarketplaceRepository(env = process.env) {
  const demo = env.JIKIO_DEMO_MODE === "true";
  const url = marketplaceDatabaseUrl(env);
  if (demo && (env.NODE_ENV === "production" || (url && !localHosts.has(new URL(url).hostname)))) {
    throw new Error("Demo checkout requires a local development runtime and a local database.");
  }
  if (!url) {
    const repo = new FoundationRepository(undefined, { seedDemoCatalog: demo });
    if (demo) repo.seedDemoUsers();
    return { repo, backend: "memory" as const, demo };
  }
  return { repo: new PrismaMarketplaceRepository({ env, url }), backend: "postgres" as const, demo };
}
