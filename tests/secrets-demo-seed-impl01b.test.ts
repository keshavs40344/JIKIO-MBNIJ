import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  evaluateDemoSeedingPolicy,
  isInsecureOrPlaceholderSecret,
  SecurityConfigurationError,
  validateRuntimeSecurityConfig,
} from "../src/config/security-config.js";
import { FoundationRepository } from "../src/database/repository.js";
import { TokenService } from "../src/auth/token.service.js";
import { LocalProtectedStorageProvider } from "../src/storage/storage.service.js";
import { IntegrationManager } from "../src/integrations/integration-manager.js";
import { bootstrapServerApplication } from "../src/index.js";
import { PasswordService } from "../src/auth/password.service.js";
import { UserRole } from "../src/types/auth.js";

describe("IMPL-01B Production Secrets & Demo User Seeding Hardening", () => {
  const originalEnv = { ...process.env };
  let tempDir: string;

  beforeEach(() => {
    process.env = { ...originalEnv };
    IntegrationManager.resetInstance();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "impl01b-test-"));
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    IntegrationManager.resetInstance();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function makeStrongProductionEnv(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
    const base: NodeJS.ProcessEnv = {
      ...originalEnv,
      NODE_ENV: "production",
      APP_ENV: "production",
      JWT_SECRET: crypto.randomBytes(32).toString("hex"),
      INTEGRATIONS_MASTER_KEY: crypto.randomBytes(32).toString("hex"),
      STORAGE_SIGNING_SECRET: crypto.randomBytes(32).toString("hex"),
      DATABASE_URL: "postgresql://icm_prod:ProdStrongDb9xKmQ2@db.internal:5432/icm_madhubani?schema=public&sslmode=require",
    };
    delete base.ENABLE_DEMO_SEED;

    for (const [key, val] of Object.entries(overrides)) {
      if (val === undefined) {
        delete base[key];
      } else {
        base[key] = val;
      }
    }
    return base;
  }

  // --------------------------------------------------------------------------
  // 1. PRODUCTION FAILS FAST WHEN REQUIRED SECRETS ARE MISSING
  // --------------------------------------------------------------------------
  it("fails fast in production when JWT_SECRET, INTEGRATIONS_MASTER_KEY, or STORAGE_SIGNING_SECRET is missing", () => {
    const missingJwtEnv = makeStrongProductionEnv({ JWT_SECRET: undefined });
    expect(() => validateRuntimeSecurityConfig(missingJwtEnv)).toThrowError(SecurityConfigurationError);
    expect(() => bootstrapServerApplication(missingJwtEnv)).toThrowError(/JWT_SECRET/);

    process.env = missingJwtEnv;
    expect(() => new TokenService()).toThrowError(SecurityConfigurationError);

    const missingMasterEnv = makeStrongProductionEnv({ INTEGRATIONS_MASTER_KEY: undefined });
    expect(() => validateRuntimeSecurityConfig(missingMasterEnv)).toThrowError(/INTEGRATIONS_MASTER_KEY/);
    process.env = missingMasterEnv;
    expect(() => new IntegrationManager(path.join(tempDir, "enc.json"))).toThrowError(SecurityConfigurationError);

    const missingStorageEnv = makeStrongProductionEnv({ STORAGE_SIGNING_SECRET: undefined });
    expect(() => validateRuntimeSecurityConfig(missingStorageEnv)).toThrowError(/STORAGE_SIGNING_SECRET/);
    process.env = missingStorageEnv;
    expect(() => new LocalProtectedStorageProvider(tempDir)).toThrowError(SecurityConfigurationError);
  });

  // --------------------------------------------------------------------------
  // 2. PRODUCTION REJECTS PLACEHOLDER, WEAK & FALLBACK SECRETS WITHOUT LOGGING VALUES
  // --------------------------------------------------------------------------
  it("rejects placeholder, short, or fallback secrets in production without leaking secret values", () => {
    const badSecrets = [
      "replace-with-min-32-byte-cryptographically-secure-random-secret",
      "fallback-test-secret-min-32-chars-long",
      "icm-madhubani-secure-dev-master-key-32b",
      "local-storage-sign-secret-32-chars",
      "short-secret",
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    ];

    for (const bad of badSecrets) {
      expect(isInsecureOrPlaceholderSecret(bad)).toBe(true);
      const env = makeStrongProductionEnv({ JWT_SECRET: bad });

      let thrown: Error | null = null;
      try {
        validateRuntimeSecurityConfig(env);
      } catch (err) {
        thrown = err as Error;
      }
      expect(thrown).toBeInstanceOf(SecurityConfigurationError);
      expect(thrown?.message).not.toContain(bad);
    }
  });

  // --------------------------------------------------------------------------
  // 3. VALID PRODUCTION CONFIGURATION PASSES WITHOUT DEMO SEEDING
  // --------------------------------------------------------------------------
  it("passes secret validation in production with valid secrets and keeps demo seeding disabled", async () => {
    const prodEnv = makeStrongProductionEnv();
    const summary = validateRuntimeSecurityConfig(prodEnv);

    expect(summary.isProduction).toBe(true);
    expect(summary.demoSeedEnabled).toBe(false);
    expect(summary.requiredSecretsValidated).toEqual([
      "JWT_SECRET",
      "INTEGRATIONS_MASTER_KEY",
      "STORAGE_SIGNING_SECRET",
    ]);

    process.env = prodEnv;
    const { repo, configSummary } = bootstrapServerApplication(prodEnv, {
      integrationStoragePath: path.join(tempDir, "prod-integrations.enc.json"),
      repo: new FoundationRepository(),
    });

    expect(configSummary.demoSeedEnabled).toBe(false);
    expect(await repo.findUserByEmail("weaver@banaras.local")).toBeNull();
    expect(await repo.findUserByEmail("owner@vespera.local")).toBeNull();
    expect(await repo.findUserByEmail("patron@heritage.local")).toBeNull();
  });

  // --------------------------------------------------------------------------
  // 4. DEMO SEEDING IS DISABLED BY DEFAULT
  // --------------------------------------------------------------------------
  it("keeps demo seeding disabled by default even in local development", async () => {
    const devDefaultEnv: NodeJS.ProcessEnv = {
      ...originalEnv,
      NODE_ENV: "development",
    };
    delete devDefaultEnv.ENABLE_DEMO_SEED;
    delete devDefaultEnv.APP_ENV;

    const policy = evaluateDemoSeedingPolicy(devDefaultEnv);
    expect(policy.enabled).toBe(false);

    const repo = new FoundationRepository();
    const result = repo.seedDemoUsers(devDefaultEnv);
    expect(result.seeded).toBe(false);
    expect(result.seededCount).toBe(0);
    expect(await repo.findUserByEmail("weaver@banaras.local")).toBeNull();

    const boot = bootstrapServerApplication(devDefaultEnv, {
      integrationStoragePath: path.join(tempDir, "dev-default.enc.json"),
    });
    expect(boot.configSummary.demoSeedEnabled).toBe(false);
    expect(await boot.repo.findUserByEmail("owner@vespera.local")).toBeNull();
  });

  // --------------------------------------------------------------------------
  // 5. DEMO SEEDING WORKS ONLY WHEN EXPLICITLY ENABLED IN LOCAL DEV (OR ISOLATED TEST)
  // --------------------------------------------------------------------------
  it("allows demo seeding only with explicit ENABLE_DEMO_SEED=true in development, without overwriting existing users", async () => {
    const devSeedEnv: NodeJS.ProcessEnv = {
      ...originalEnv,
      NODE_ENV: "development",
      ENABLE_DEMO_SEED: "true",
    };
    delete devSeedEnv.APP_ENV;

    const repo = new FoundationRepository();
    await repo.createUser({
      id: "custom_existing_seller",
      email: "weaver@banaras.local",
      passwordHash: await PasswordService.hash("PreExistingProdPass2026!"),
      role: UserRole.APPROVED_SELLER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = repo.seedDemoUsers(devSeedEnv);
    expect(result.seeded).toBe(true);
    expect(result.skippedCount).toBe(1);
    expect(result.seededCount).toBe(2);

    const preserved = await repo.findUserById("custom_existing_seller");
    expect(preserved?.email).toBe("weaver@banaras.local");
    expect(await repo.findUserByEmail("owner@vespera.local")).not.toBeNull();

    // Non-dev / ambiguous environment with ENABLE_DEMO_SEED=true must be rejected
    const stagingEnv: NodeJS.ProcessEnv = {
      ...originalEnv,
      NODE_ENV: "staging",
      ENABLE_DEMO_SEED: "true",
    };
    expect(() => evaluateDemoSeedingPolicy(stagingEnv)).toThrowError(SecurityConfigurationError);
  });

  // --------------------------------------------------------------------------
  // 6. PRODUCTION REJECTS DEMO-SEEDING ATTEMPTS
  // --------------------------------------------------------------------------
  it("rejects ENABLE_DEMO_SEED=true and direct seedDemoUsers calls in production", () => {
    const prodWithSeedEnv = makeStrongProductionEnv({ ENABLE_DEMO_SEED: "true" });

    expect(() => evaluateDemoSeedingPolicy(prodWithSeedEnv)).toThrowError(/production/i);
    expect(() => validateRuntimeSecurityConfig(prodWithSeedEnv)).toThrowError(SecurityConfigurationError);
    expect(() => bootstrapServerApplication(prodWithSeedEnv)).toThrowError(SecurityConfigurationError);

    const prodNoFlagEnv = makeStrongProductionEnv();
    const repo = new FoundationRepository();
    expect(() => repo.seedDemoUsers(prodNoFlagEnv)).toThrowError(SecurityConfigurationError);
  });

  // --------------------------------------------------------------------------
  // 7. TEST ENVIRONMENT CAN USE ISOLATED FIXTURES CLEANLY
  // --------------------------------------------------------------------------
  it("supports isolated test fixtures in test environment without leaking across runs", async () => {
    const testEnv: NodeJS.ProcessEnv = {
      ...originalEnv,
      NODE_ENV: "test",
    };
    delete testEnv.ENABLE_DEMO_SEED;

    const { repo, configSummary } = bootstrapServerApplication(testEnv, {
      integrationStoragePath: path.join(tempDir, "test-isolated.enc.json"),
    });
    expect(configSummary.demoSeedEnabled).toBe(false);

    const created = await repo.createUser({
      id: "isolated_test_user",
      email: "isolated.fixture@example.com",
      passwordHash: await PasswordService.hash("IsolatedFixturePass2026!"),
      role: UserRole.CUSTOMER,
      isActive: true,
      isMfaEnabled: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    expect(created.id).toBe("isolated_test_user");
    expect((await repo.findUserByEmail("isolated.fixture@example.com"))?.id).toBe("isolated_test_user");
  });
});
