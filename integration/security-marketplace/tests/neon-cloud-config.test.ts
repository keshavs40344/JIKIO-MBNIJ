import fs from "fs";
import path from "path";
import crypto from "crypto";
import { describe, it, expect } from "vitest";
import {
  redactDatabaseCredentials,
  resolveDatabaseUrl,
  resolveDirectDatabaseUrl,
  SecurityConfigurationError,
  validateRuntimeSecurityConfig,
} from "../src/config/security-config.js";
import { createMarketplaceRepository } from "../src/database/repository-factory.js";
import { PrismaMarketplaceRepository } from "../src/database/prisma-repository.js";

describe("Neon Cloud PostgreSQL Configuration & Security Verification", () => {
  const baseProdEnv: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    APP_ENV: "production",
    JWT_SECRET: crypto.randomBytes(32).toString("hex"),
    INTEGRATIONS_MASTER_KEY: crypto.randomBytes(32).toString("hex"),
    STORAGE_SIGNING_SECRET: crypto.randomBytes(32).toString("hex"),
  };

  it("configures Prisma 6 datasource with url and directUrl without Prisma 7 adapters", () => {
    const schema = fs.readFileSync(path.resolve(process.cwd(), "prisma", "schema.prisma"), "utf8");
    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "package.json"), "utf8"));

    expect(pkg.devDependencies.prisma).toBe("^6.12.0");
    expect(pkg.dependencies["@prisma/client"]).toBe("^6.12.0");
    expect(schema).toContain('provider  = "postgresql"');
    expect(schema).toContain('url       = env("DATABASE_URL")');
    expect(schema).toContain('directUrl = env("DIRECT_URL")');
    expect(schema).not.toContain("@prisma/adapter-");
  });

  it("provides safe Neon placeholders in .env.example and protects .env via .gitignore without exposing DB URLs in frontend", () => {
    const envExample = fs.readFileSync(path.resolve(process.cwd(), ".env.example"), "utf8");
    const gitignore = fs.readFileSync(path.resolve(process.cwd(), ".gitignore"), "utf8");
    const frontendJs = fs.readFileSync(path.resolve(process.cwd(), "public", "app.js"), "utf8");
    const frontendHtml = fs.readFileSync(path.resolve(process.cwd(), "public", "index.html"), "utf8");

    expect(envExample).toContain(
      'DATABASE_URL="postgresql://USER:PASSWORD@YOUR-NEON-POOLED-ENDPOINT/DBNAME?sslmode=require"'
    );
    expect(envExample).toContain(
      'DIRECT_URL="postgresql://USER:PASSWORD@YOUR-NEON-DIRECT-ENDPOINT/DBNAME?sslmode=require"'
    );
    expect(gitignore).toMatch(/^\.env$/m);
    expect(gitignore).toMatch(/^\.env\.\*$/m);

    for (const fileText of [frontendJs, frontendHtml]) {
      expect(fileText).not.toMatch(/DATABASE_URL|DIRECT_URL|neon\.tech|postgresql:\/\//i);
    }
  });

  it("enforces SSL/TLS and rejects Neon placeholders or insecure sslmode without leaking credentials", () => {
    // Reject exact .env.example placeholder strings in production
    expect(() =>
      validateRuntimeSecurityConfig({
        ...baseProdEnv,
        DATABASE_URL: "postgresql://USER:PASSWORD@YOUR-NEON-POOLED-ENDPOINT/DBNAME?sslmode=require",
      })
    ).toThrowError(SecurityConfigurationError);

    // Reject missing sslmode on Neon host even outside production
    expect(() =>
      resolveDatabaseUrl({
        NODE_ENV: "development",
        DATABASE_URL: "postgresql://neondb_owner:SyntheticPass9xKm@ep-cool-leaf-pooler.ap-southeast-1.aws.neon.tech/neondb",
      })
    ).toThrowError(/SSL\/TLS is required/);

    // Reject explicit sslmode=disable in production or Neon
    expect(() =>
      resolveDirectDatabaseUrl({
        ...baseProdEnv,
        DIRECT_URL: "postgresql://neondb_owner:SyntheticPass9xKm@ep-cool-leaf.ap-southeast-1.aws.neon.tech/neondb?sslmode=disable",
      })
    ).toThrowError(/SSL\/TLS cannot be disabled/);

    // Verify error message never reveals password
    const secretPw = "SuperSecretNeonPw987654";
    let errMsg = "";
    try {
      resolveDatabaseUrl({
        ...baseProdEnv,
        DATABASE_URL: `postgresql://neondb_owner:${secretPw}@ep-cool-leaf-pooler.ap-southeast-1.aws.neon.tech/neondb`,
      });
    } catch (err: any) {
      errMsg = err?.message || "";
    }
    expect(errMsg).not.toContain(secretPw);
  });

  it("accepts valid SSL Neon pooled & direct URIs, disables silent memory fallback in production, and redacts connection credentials", () => {
    const prodWithNeon: NodeJS.ProcessEnv = {
      ...baseProdEnv,
      DATABASE_URL:
        "postgresql://neondb_owner:SyntheticNeonPass9xKm@ep-autumn-pond-1234-pooler.ap-southeast-1.aws.neon.tech/icm_prod?sslmode=require",
      DIRECT_URL:
        "postgresql://neondb_owner:SyntheticNeonPass9xKm@ep-autumn-pond-1234.ap-southeast-1.aws.neon.tech/icm_prod?sslmode=require",
    };

    const summary = validateRuntimeSecurityConfig(prodWithNeon);
    expect(summary.isProduction).toBe(true);
    expect(summary.databaseConfigured).toBe(true);
    expect(summary.directUrlConfigured).toBe(true);
    expect(summary.databaseBackend).toBe("postgres");

    const factory = createMarketplaceRepository(prodWithNeon);
    expect(factory.backend).toBe("postgres");
    expect(factory.repository).toBeInstanceOf(PrismaMarketplaceRepository);

    // Production without DATABASE_URL fails fast and never falls back to FoundationRepository
    expect(() => createMarketplaceRepository(baseProdEnv)).toThrowError(SecurityConfigurationError);

    // Credential masking utility strips user:password from error diagnostics
    const rawErr =
      "P1001: Can't reach postgresql://neondb_owner:SecretPass123!@ep-test.neon.tech:5432/icm_db?sslmode=require";
    const safeErr = redactDatabaseCredentials(rawErr);
    expect(safeErr).not.toContain("SecretPass123!");
    expect(safeErr).toContain("postgresql://***:***@ep-test.neon.tech:5432/icm_db?sslmode=require");
  });
});
