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
  resolveIntegrationsMasterKey,
  resolveJwtSecret,
  resolveRateLimitConfig,
  resolveStorageSigningSecret,
  validateRuntimeSecurityConfig,
  ValidatedRuntimeConfigSummary,
} from "./config/security-config.js";

// Lifecycle logs intentionally omit raw exceptions and environment secrets.
function lifecycleLog(level: "info" | "warn" | "error", event: string, fields: Record<string, string | number | boolean> = {}): void {
  const entry = JSON.stringify({ timestamp: new Date().toISOString(), level, event, ...fields });
  if (level === "error") console.error(entry);
  else if (level === "warn") console.warn(entry);
  else console.log(entry);
}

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
    lifecycleLog("warn", "distributed_rate_limit_not_configured");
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
      seedResult.catch(() => lifecycleLog("error", "demo_seed_failed"));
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
      lifecycleLog("info", "server_started", { port: PORT, environment: configSummary.environment, backend, demoSeedEnabled: configSummary.demoSeedEnabled });
    });

    server.requestTimeout = 30_000;
    server.headersTimeout = 15_000;
    server.keepAliveTimeout = 5_000;

    let shuttingDown = false;
    const shutdown = (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      lifecycleLog("info", "shutdown_started", { signal });
      server.close(async (err) => {
        try {
          await repo.disconnect?.();
        } catch {
          process.exitCode = 1;
          lifecycleLog("error", "repository_disconnect_failed");
        }
        if (err) {
          lifecycleLog("error", "http_server_close_failed");
          process.exit(1);
        }
        process.exit(process.exitCode || 0);
      });
      setTimeout(() => process.exit(1), 10_000).unref();
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  })().catch(() => {
    lifecycleLog("error", "startup_failed");
    process.exit(1);
  });
}
