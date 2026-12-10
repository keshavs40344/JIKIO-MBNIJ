import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import { createApp } from "./server/app.js";
import { IMarketplaceRepository } from "./database/repository.interface.js";
import { createMarketplaceRepository, PersistenceBackend } from "./database/repository-factory.js";
import { TokenService } from "./auth/token.service.js";
import { LocalProtectedStorageProvider, SafeStorageService } from "./storage/storage.service.js";
import { IntegrationManager } from "./integrations/integration-manager.js";
import {
  redactDatabaseCredentials,
  resolveIntegrationsMasterKey,
  resolveJwtSecret,
  resolveRateLimitConfig,
  resolveStorageSigningSecret,
  validateRuntimeSecurityConfig,
  ValidatedRuntimeConfigSummary,
} from "./config/security-config.js";

export interface BootstrapServerResult {
  app: express.Application;
  repo: IMarketplaceRepository;
  backend: PersistenceBackend;
  configSummary: ValidatedRuntimeConfigSummary;
}

export function bootstrapServerApplication(
  env: NodeJS.ProcessEnv = process.env,
  options?: { integrationStoragePath?: string; repo?: IMarketplaceRepository }
): BootstrapServerResult {
  const configSummary = validateRuntimeSecurityConfig(env);
  const rateLimitConfig = resolveRateLimitConfig(env);
  if (configSummary.isProduction && !rateLimitConfig.hasSharedStoreConfigured && !options?.integrationStoragePath) {
    console.warn(
      "[SECURITY WARNING] InMemoryRateLimitStore is active in production without a distributed shared store (RATE_LIMIT_REDIS_REST_URL / RATE_LIMIT_REDIS_REST_TOKEN). Cross-instance brute-force protection requires injecting a shared IRateLimitStore."
    );
  }

  let repo: IMarketplaceRepository;
  let backend: PersistenceBackend;
  if (options?.repo) {
    repo = options.repo;
    backend = configSummary.databaseBackend;
  } else {
    const factory = createMarketplaceRepository(env);
    repo = factory.repository;
    backend = factory.backend;
  }

  if (configSummary.demoSeedEnabled) {
    const seedResult = repo.seedDemoUsers(env);
    if (seedResult instanceof Promise) {
      seedResult.catch((err) => console.error("[STARTUP] Demo user seeding failed:", err?.message || err));
    }
  }

  const tokenService = new TokenService(resolveJwtSecret(env), "15m");
  const storageService = new SafeStorageService(
    new LocalProtectedStorageProvider(undefined, resolveStorageSigningSecret(env))
  );
  const integrationManager = options?.integrationStoragePath
    ? new IntegrationManager(options.integrationStoragePath, resolveIntegrationsMasterKey(env))
    : undefined;

  const app = createApp({
    repo,
    tokenService,
    storageService,
    integrationManager,
  });

  return { app, repo, backend, configSummary };
}

const isTestRuntime = process.env.VITEST === "true" || process.env.NODE_ENV === "test";
const currentModulePath = path.resolve(fileURLToPath(import.meta.url));
const entryArgPath = process.argv[1] ? path.resolve(process.argv[1]) : "";

if (entryArgPath === currentModulePath && !isTestRuntime) {
  const PORT = Number(process.env.PORT ?? "3000");
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
  const { app, repo, backend, configSummary } = bootstrapServerApplication(process.env);

  (async () => {
    await repo.initialize?.();
    if (configSummary.demoSeedEnabled) {
      await repo.seedDemoUsers(process.env);
    }

    const server = app.listen(PORT, () => {
      console.log("================================================================");
      console.log("  JIKIO MARKETPLACE ENGINE ACTIVE");
      console.log(`  Environment:          ${configSummary.environment}`);
      console.log(`  Persistence Backend:  ${backend === "postgres" ? "PostgreSQL (Prisma)" : "In-Memory (Dev Only)"}`);
      console.log(`  Storefront & Portals: http://localhost:${PORT}`);
      console.log(`  API Base URL:         http://localhost:${PORT}/api/v1`);
      console.log(`  Health Check:         http://localhost:${PORT}/api/v1/health`);
      console.log(`  Readiness Check:      http://localhost:${PORT}/api/v1/ready`);
      console.log(`  Demo User Seeding:    ${configSummary.demoSeedEnabled ? "ENABLED (Local Dev Only)" : "DISABLED"}`);
      console.log("================================================================");
    });

    server.requestTimeout = 30_000;
    server.headersTimeout = 15_000;
    server.keepAliveTimeout = 5_000;

    let shuttingDown = false;
    const shutdown = (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      console.log(`[SHUTDOWN] Received ${signal}. Closing HTTP server gracefully...`);
      server.close(async (err) => {
        try {
          await repo.disconnect?.();
        } catch (disconnectErr: any) {
          process.exitCode = 1;
          console.error(
            "[SHUTDOWN] Error disconnecting repository:",
            redactDatabaseCredentials(disconnectErr?.message || String(disconnectErr))
          );
        }
        if (err) {
          console.error("[SHUTDOWN] Error during server close:", err.message);
          process.exit(1);
        }
        process.exit(process.exitCode || 0);
      });
      setTimeout(() => process.exit(1), 10_000).unref();
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  })().catch((err) => {
    console.error("[FATAL STARTUP ERROR]", redactDatabaseCredentials(err?.message || String(err)));
    process.exit(1);
  });
}
