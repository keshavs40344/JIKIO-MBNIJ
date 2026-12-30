import { FoundationRepository } from "./repository.js";
import { IMarketplaceRepository, MarketplacePolicyConfig } from "./repository.interface.js";
import { PrismaMarketplaceRepository, PrismaRepositoryOptions } from "./prisma-repository.js";
import { resolveDatabaseUrl } from "../config/security-config.js";

export type PersistenceBackend = "postgres" | "memory";

export interface RepositoryFactoryResult {
  backend: PersistenceBackend;
  repository: IMarketplaceRepository;
}

/**
 * Resolves the persistence backend from environment configuration.
 * - Production: enforces valid non-placeholder DATABASE_URL (throws SecurityConfigurationError otherwise)
 *   and always selects PostgreSQL + PrismaMarketplaceRepository.
 * - Development / Test: selects PrismaMarketplaceRepository when DATABASE_URL is configured;
 *   falls back to in-memory FoundationRepository only when DATABASE_URL is unset and not in production.
 */
export function createMarketplaceRepository(
  env: NodeJS.ProcessEnv = process.env,
  options?: {
    policyConfig?: Partial<MarketplacePolicyConfig>;
    prisma?: PrismaRepositoryOptions["prisma"];
  }
): RepositoryFactoryResult {
  const databaseUrl = resolveDatabaseUrl(env);
  if (databaseUrl || options?.prisma) {
    return {
      backend: "postgres",
      repository: new PrismaMarketplaceRepository({
        prisma: options?.prisma,
        policyConfig: options?.policyConfig,
        env,
      }),
    };
  }

  return {
    backend: "memory",
    repository: new FoundationRepository(options?.policyConfig),
  };
}
