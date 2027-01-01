import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";
import { createMarketplaceRepository } from "../src/database/repository-factory.js";
import { validateRuntimeSecurityConfig } from "../src/config/security-config.js";

const required = ["JWT_SECRET", "INTEGRATIONS_MASTER_KEY", "STORAGE_SIGNING_SECRET", "MFA_ENCRYPTION_KEY"];
function production(): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://local:" + randomBytes(24).toString("hex") + "@127.0.0.1/isolated?sslmode=require",
    ...Object.fromEntries(required.map(key => [key, randomBytes(32).toString("hex")])),
  };
}

it("keeps the licence register synchronized with the full lockfile", () => {
  execFileSync(process.execPath, ["scripts/dependency-register.mjs"]);
});

it("starts empty even when demo credentials are present without demo mode", async () => {
  const { repo, backend, demo } = createMarketplaceRepository({ JIKIO_DEMO_SELLER_PASSWORD: randomBytes(16).toString("hex") });
  expect(backend).toBe("memory");
  expect(demo).toBe(false);
  expect(await repo.listApprovedProducts({})).toEqual([]);
  for (const email of ["weaver@banaras.local", "owner@vespera.local", "icm@demo.local"]) {
    expect(await repo.findUserByEmail(email)).toBeNull();
  }
});

it.each(required)("blocks live startup before connecting when %s is missing or weak", key => {
  const env = production();
  delete env[key];
  expect(() => createMarketplaceRepository(env)).toThrow(key);
  env[key] = "short";
  expect(() => createMarketplaceRepository(env)).toThrow(key);
});

it("accepts complete synthetic configuration and refuses legacy seeding in production", () => {
  const env = production();
  expect(validateRuntimeSecurityConfig(env).requiredSecretsValidated).toEqual(required);
  expect(() => createMarketplaceRepository({ ...env, ENABLE_DEMO_SEED: "true" })).toThrow("ENABLE_DEMO_SEED");
});

it("rejects ambiguous production markers before selecting development or demo", () => {
  for (const marker of [{ NODE_ENV: "prod" }, { NODE_ENV: "Production" }, { APP_ENV: "production" }]) {
    expect(() => createMarketplaceRepository(marker)).toThrow("NODE_ENV=production");
    expect(() => createMarketplaceRepository({ ...marker, IKIO_MODE: "demo" })).toThrow("NODE_ENV=production");
  }
});
