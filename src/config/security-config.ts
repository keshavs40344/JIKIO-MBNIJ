import crypto from "crypto";

export class SecurityConfigurationError extends Error {
  public readonly code: string;

  constructor(message: string, code: string = "SECURITY_CONFIGURATION_ERROR") {
    super(message);
    this.name = "SecurityConfigurationError";
    this.code = code;
  }
}

export interface RuntimeEnvironmentInfo {
  nodeEnv: string;
  appEnv: string;
  environmentName: string;
  isProduction: boolean;
  isTest: boolean;
  isExplicitDevelopment: boolean;
}

export interface DemoSeedingPolicyResult {
  enabled: boolean;
  reason: string;
  environment: string;
}

export interface ValidatedRuntimeConfigSummary {
  environment: string;
  isProduction: boolean;
  demoSeedEnabled: boolean;
  demoSeedReason: string;
  requiredSecretsValidated: string[];
  databaseConfigured: boolean;
  directUrlConfigured: boolean;
  databaseBackend: "postgres" | "memory";
}

const MIN_SECRET_LENGTH = 32;

const INSECURE_SECRET_MARKERS = [
  "replace-with",
  "placeholder",
  "changeme",
  "change-me",
  "your_",
  "your-",
  "sample_",
  "example",
  "fallback-test-secret",
  "test-jwt-secret",
  "icm-madhubani-secure-dev-master-key",
  "local-storage-sign-secret",
  "secret-min-32",
  "dev-secret",
  "default-secret",
  "insecure",
  "password123",
  "12345678",
  "00000000",
];

// Ephemeral per-process secrets used ONLY outside production when optional local
// dev/test env vars are omitted, avoiding any hardcoded fallback keys in source.
const ephemeralDevSecrets = new Map<string, string>();

function getOrCreateEphemeralSecret(slot: string): string {
  let existing = ephemeralDevSecrets.get(slot);
  if (!existing) {
    existing = crypto.randomBytes(32).toString("hex");
    ephemeralDevSecrets.set(slot, existing);
  }
  return existing;
}

export function resolveRuntimeEnvironment(env: NodeJS.ProcessEnv = process.env): RuntimeEnvironmentInfo {
  const nodeEnv = (env.NODE_ENV || "").trim().toLowerCase();
  const appEnv = (env.APP_ENV || "").trim().toLowerCase();

  const isProduction =
    nodeEnv === "production" ||
    nodeEnv === "prod" ||
    appEnv === "production" ||
    appEnv === "prod";

  const isTest = !isProduction && nodeEnv === "test";
  const isExplicitDevelopment =
    !isProduction &&
    nodeEnv === "development" &&
    (!appEnv || appEnv === "development" || appEnv === "dev");

  const environmentName = isProduction
    ? "production"
    : appEnv || nodeEnv || "development";

  return {
    nodeEnv,
    appEnv,
    environmentName,
    isProduction,
    isTest,
    isExplicitDevelopment,
  };
}

export function isInsecureOrPlaceholderSecret(value: string | undefined | null): boolean {
  if (!value || typeof value !== "string") {
    return true;
  }

  const trimmed = value.trim();
  if (trimmed.length < MIN_SECRET_LENGTH) {
    return true;
  }

  const lower = trimmed.toLowerCase();
  if (INSECURE_SECRET_MARKERS.some((marker) => lower.includes(marker))) {
    return true;
  }

  // Reject single repeated characters or trivially uniform sequences
  if (/^(.)\1+$/.test(trimmed)) {
    return true;
  }

  // Require at least 8 distinct characters for basic entropy sanity
  if (new Set(trimmed).size < 8) {
    return true;
  }

  return false;
}

/**
 * Validates that a production secret is present, strong, and non-placeholder.
 * Never includes the secret value itself in thrown error messages.
 */
export function assertStrongProductionSecret(name: string, value: string | undefined | null): string {
  if (!value || typeof value !== "string" || value.trim().length === 0) {
    throw new SecurityConfigurationError(
      `Missing required production secret: ${name} must be configured in the environment.`,
      `MISSING_${name}`
    );
  }

  const trimmed = value.trim();
  if (trimmed.length < MIN_SECRET_LENGTH) {
    throw new SecurityConfigurationError(
      `Insecure production secret: ${name} must be at least ${MIN_SECRET_LENGTH} characters long.`,
      `WEAK_${name}`
    );
  }

  if (isInsecureOrPlaceholderSecret(trimmed)) {
    throw new SecurityConfigurationError(
      `Insecure production secret: ${name} contains a placeholder, fallback, or low-entropy value.`,
      `INSECURE_${name}`
    );
  }

  return trimmed;
}

export function resolveJwtSecret(env: NodeJS.ProcessEnv = process.env, explicitSecret?: string): string {
  const runtime = resolveRuntimeEnvironment(env);

  if (explicitSecret !== undefined) {
    if (runtime.isProduction) {
      return assertStrongProductionSecret("JWT_SECRET", explicitSecret);
    }
    if (!explicitSecret || explicitSecret.trim().length === 0) {
      throw new SecurityConfigurationError("JWT_SECRET must not be empty.", "INVALID_JWT_SECRET");
    }
    return explicitSecret;
  }

  const envSecret = env.JWT_SECRET;
  if (runtime.isProduction) {
    return assertStrongProductionSecret("JWT_SECRET", envSecret);
  }

  if (envSecret && envSecret.trim().length >= 16 && !envSecret.toLowerCase().includes("replace-with") && !envSecret.toLowerCase().includes("placeholder")) {
    return envSecret.trim();
  }

  return getOrCreateEphemeralSecret("jwt_secret");
}

export function resolveIntegrationsMasterKey(env: NodeJS.ProcessEnv = process.env, explicitSecret?: string): string {
  const runtime = resolveRuntimeEnvironment(env);

  if (explicitSecret !== undefined) {
    if (runtime.isProduction) {
      return assertStrongProductionSecret("INTEGRATIONS_MASTER_KEY", explicitSecret);
    }
    if (!explicitSecret || explicitSecret.trim().length === 0) {
      throw new SecurityConfigurationError("INTEGRATIONS_MASTER_KEY must not be empty.", "INVALID_INTEGRATIONS_MASTER_KEY");
    }
    return explicitSecret;
  }

  if (runtime.isProduction) {
    return assertStrongProductionSecret("INTEGRATIONS_MASTER_KEY", env.INTEGRATIONS_MASTER_KEY);
  }

  const devCandidate = env.INTEGRATIONS_MASTER_KEY || env.MFA_ENCRYPTION_KEY;
  if (devCandidate && devCandidate.trim().length >= 16 && !devCandidate.toLowerCase().includes("replace-with") && !devCandidate.toLowerCase().includes("placeholder")) {
    return devCandidate.trim();
  }

  return getOrCreateEphemeralSecret("integrations_master_key");
}

export function resolveStorageSigningSecret(env: NodeJS.ProcessEnv = process.env, explicitSecret?: string): string {
  const runtime = resolveRuntimeEnvironment(env);

  if (explicitSecret !== undefined) {
    if (runtime.isProduction) {
      return assertStrongProductionSecret("STORAGE_SIGNING_SECRET", explicitSecret);
    }
    if (!explicitSecret || explicitSecret.trim().length === 0) {
      throw new SecurityConfigurationError("STORAGE_SIGNING_SECRET must not be empty.", "INVALID_STORAGE_SIGNING_SECRET");
    }
    return explicitSecret;
  }

  if (runtime.isProduction) {
    return assertStrongProductionSecret("STORAGE_SIGNING_SECRET", env.STORAGE_SIGNING_SECRET);
  }

  const envSecret = env.STORAGE_SIGNING_SECRET;
  if (envSecret && envSecret.trim().length >= 16 && !envSecret.toLowerCase().includes("replace-with") && !envSecret.toLowerCase().includes("placeholder")) {
    return envSecret.trim();
  }

  return getOrCreateEphemeralSecret("storage_signing_secret");
}

/**
 * Enforces explicit environment checks before allowing demo user seeding:
 * - Forbidden in production (throws immediately if ENABLE_DEMO_SEED=true).
 * - Disabled by default across all environments unless ENABLE_DEMO_SEED=true.
 * - Requires explicit NODE_ENV=development (or NODE_ENV=test for isolated test suites).
 */
export function evaluateDemoSeedingPolicy(env: NodeJS.ProcessEnv = process.env): DemoSeedingPolicyResult {
  const runtime = resolveRuntimeEnvironment(env);
  const flagRaw = (env.ENABLE_DEMO_SEED || "").trim().toLowerCase();
  const flagRequested = flagRaw === "true" || flagRaw === "1" || flagRaw === "yes";

  if (runtime.isProduction) {
    if (flagRequested) {
      throw new SecurityConfigurationError(
        "SECURITY VIOLATION: ENABLE_DEMO_SEED cannot be enabled when running in production.",
        "DEMO_SEED_FORBIDDEN_IN_PRODUCTION"
      );
    }
    return {
      enabled: false,
      reason: "Disabled unconditionally in production environment.",
      environment: runtime.environmentName,
    };
  }

  if (!flagRequested) {
    return {
      enabled: false,
      reason: "Disabled by default (set NODE_ENV=development and ENABLE_DEMO_SEED=true for local dev fixtures).",
      environment: runtime.environmentName,
    };
  }

  if (!runtime.isExplicitDevelopment && !runtime.isTest) {
    throw new SecurityConfigurationError(
      "SECURITY VIOLATION: ENABLE_DEMO_SEED=true is permitted only when NODE_ENV is explicitly set to 'development' or 'test'.",
      "DEMO_SEED_REQUIRES_EXPLICIT_DEV_ENV"
    );
  }

  return {
    enabled: true,
    reason: `Enabled explicitly for isolated ${runtime.environmentName} environment via ENABLE_DEMO_SEED=true.`,
    environment: runtime.environmentName,
  };
}

export function resolveMfaEncryptionKey(env: NodeJS.ProcessEnv = process.env, explicitSecret?: string): string {
  const runtime = resolveRuntimeEnvironment(env);

  if (explicitSecret !== undefined) {
    if (runtime.isProduction) {
      return assertStrongProductionSecret("MFA_ENCRYPTION_KEY", explicitSecret);
    }
    if (!explicitSecret || explicitSecret.trim().length === 0) {
      throw new SecurityConfigurationError("MFA_ENCRYPTION_KEY must not be empty.", "INVALID_MFA_ENCRYPTION_KEY");
    }
    return explicitSecret;
  }

  if (runtime.isProduction) {
    return assertStrongProductionSecret("MFA_ENCRYPTION_KEY", env.MFA_ENCRYPTION_KEY);
  }

  const envSecret = env.MFA_ENCRYPTION_KEY;
  if (envSecret && envSecret.trim().length >= 16 && !envSecret.toLowerCase().includes("replace-with") && !envSecret.toLowerCase().includes("placeholder")) {
    return envSecret.trim();
  }

  return getOrCreateEphemeralSecret("mfa_encryption_key");
}

export interface RateLimitThresholdsConfig {
  customerLoginIpMax: number;
  customerLoginIpWindowMs: number;
  sellerLoginIpMax: number;
  sellerLoginIpWindowMs: number;
  accountLoginMax: number;
  accountLoginWindowMs: number;
  adminLoginMax: number;
  adminLoginWindowMs: number;
  registerMax: number;
  registerWindowMs: number;
  mfaVerifyMax: number;
  mfaVerifyWindowMs: number;
  hasSharedStoreConfigured: boolean;
}

export function resolveRateLimitConfig(env: NodeJS.ProcessEnv = process.env): RateLimitThresholdsConfig {
  const integerSetting = (name: string, fallback: number, min: number, max: number): number => {
    const raw = env[name]?.trim();
    if (!raw) return fallback;
    const value = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
      throw new SecurityConfigurationError(`Invalid ${name}: expected an integer between ${min} and ${max}.`, "INVALID_RATE_LIMIT_CONFIG");
    }
    return value;
  };
  const authWindowSec = integerSetting("RATE_LIMIT_TTL", 60, 10, 86400);
  const authMax = integerSetting("AUTH_RATE_LIMIT_MAX", 5, 3, 10000);
  const strictWindowMs = 15 * 60 * 1000;

  return {
    customerLoginIpMax: Math.max(authMax * 2, 10),
    customerLoginIpWindowMs: authWindowSec * 1000,
    sellerLoginIpMax: Math.max(authMax, 8),
    sellerLoginIpWindowMs: authWindowSec * 1000,
    accountLoginMax: authMax,
    accountLoginWindowMs: strictWindowMs,
    adminLoginMax: authMax,
    adminLoginWindowMs: strictWindowMs,
    registerMax: authMax,
    registerWindowMs: strictWindowMs,
    mfaVerifyMax: authMax,
    mfaVerifyWindowMs: strictWindowMs,
    hasSharedStoreConfigured: Boolean(env.RATE_LIMIT_REDIS_REST_URL?.trim() && env.RATE_LIMIT_REDIS_REST_TOKEN?.trim()),
  };
}

const DATABASE_PLACEHOLDER_MARKERS = [
  "placeholder",
  "db_password_placeholder",
  "replace-with",
  "changeme",
  "change-me",
  "johndoe",
  "randompassword",
  "your_db",
  "example.com",
  "your-neon",
  "neon-pooled-endpoint",
  "neon-direct-endpoint",
  "user:password@",
  "/dbname",
];

const STRICT_SSL_MODES = new Set(["require", "verify-ca", "verify-full"]);

export function redactDatabaseCredentials(input: string): string {
  if (!input) return input;
  return input.replace(/(postgres(?:ql)?:\/\/)([^:@\s]+):([^@\s]+)@/gi, "$1***:***@");
}

export function isPlaceholderDatabaseUrl(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return DATABASE_PLACEHOLDER_MARKERS.some((marker) => lower.includes(marker));
}

function validatePostgresConnectionUri(
  raw: string,
  varName: "DATABASE_URL" | "DIRECT_URL",
  isProduction: boolean
): string {
  const lower = raw.toLowerCase();
  if (!lower.startsWith("postgresql://") && !lower.startsWith("postgres://")) {
    throw new SecurityConfigurationError(
      `Invalid ${varName}: connection string must use postgresql:// or postgres:// scheme.`,
      `INVALID_${varName}`
    );
  }

  if (isProduction && isPlaceholderDatabaseUrl(raw)) {
    throw new SecurityConfigurationError(
      `Insecure production configuration: ${varName} contains a placeholder or template credential.`,
      `INSECURE_${varName}`
    );
  }

  try {
    const parsed = new URL(raw);
    if (!parsed.hostname) {
      throw new Error("missing host");
    }
    const password = decodeURIComponent(parsed.password);
    const weakDatabasePassword =
      password.trim().length < 8 ||
      new Set(password).size < 4 ||
      INSECURE_SECRET_MARKERS.some((marker) => password.toLowerCase().includes(marker)) ||
      /^(password|postgres|admin|qwerty)[0-9!@#$%^&*]*$/i.test(password);
    if (isProduction && (!parsed.username || weakDatabasePassword)) {
      throw new SecurityConfigurationError(
        `Insecure production configuration: ${varName} must include a username and a non-trivial database password.`,
        `INSECURE_${varName}`
      );
    }

    const isNeonHost = parsed.hostname.toLowerCase().endsWith(".neon.tech");
    const sslMode = (parsed.searchParams.get("sslmode") || "").toLowerCase();

    if (sslMode === "disable" && (isProduction || isNeonHost)) {
      throw new SecurityConfigurationError(
        `Insecure ${varName}: SSL/TLS cannot be disabled (sslmode=disable) for production or Neon cloud connections.`,
        "INSECURE_DATABASE_SSL"
      );
    }

    if ((isProduction || isNeonHost) && !STRICT_SSL_MODES.has(sslMode)) {
      throw new SecurityConfigurationError(
        `Insecure ${varName}: SSL/TLS is required (set ?sslmode=require, verify-ca, or verify-full) for production and Neon cloud databases.`,
        "INSECURE_DATABASE_SSL"
      );
    }
  } catch (err) {
    if (err instanceof SecurityConfigurationError) {
      throw err;
    }
    throw new SecurityConfigurationError(
      `Invalid ${varName} format: unable to parse PostgreSQL connection URI.`,
      `INVALID_${varName}`
    );
  }

  return raw;
}

export function resolveDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const runtime = resolveRuntimeEnvironment(env);
  const raw = (env.DATABASE_URL || "").trim();

  if (!raw) {
    if (runtime.isProduction) {
      throw new SecurityConfigurationError(
        "Missing required DATABASE_URL in production environment. Persistent PostgreSQL storage is mandatory in production.",
        "MISSING_DATABASE_URL"
      );
    }
    if ((env.PERSISTENCE_BACKEND || "").toLowerCase() === "postgres") {
      throw new SecurityConfigurationError(
        "PERSISTENCE_BACKEND=postgres was requested, but DATABASE_URL is not configured.",
        "MISSING_DATABASE_URL"
      );
    }
    return null;
  }

  return validatePostgresConnectionUri(raw, "DATABASE_URL", runtime.isProduction);
}

export function resolveDirectDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const runtime = resolveRuntimeEnvironment(env);
  const raw = (env.DIRECT_URL || "").trim();
  if (!raw) {
    return null;
  }
  return validatePostgresConnectionUri(raw, "DIRECT_URL", runtime.isProduction);
}

/**
 * Validates required startup secrets and seeding policy before starting HTTP traffic.
 */
export function validateRuntimeSecurityConfig(env: NodeJS.ProcessEnv = process.env): ValidatedRuntimeConfigSummary {
  const runtime = resolveRuntimeEnvironment(env);
  const validated: string[] = [];

  resolveJwtSecret(env);
  validated.push("JWT_SECRET");

  resolveIntegrationsMasterKey(env);
  validated.push("INTEGRATIONS_MASTER_KEY");

  resolveStorageSigningSecret(env);
  validated.push("STORAGE_SIGNING_SECRET");

  const resolvedDbUrl = resolveDatabaseUrl(env);
  const resolvedDirectUrl = resolveDirectDatabaseUrl(env);

  if (runtime.isProduction) {
    if (env.MFA_ENCRYPTION_KEY && isInsecureOrPlaceholderSecret(env.MFA_ENCRYPTION_KEY)) {
      throw new SecurityConfigurationError(
        "Insecure production secret: MFA_ENCRYPTION_KEY contains a placeholder or weak value.",
        "INSECURE_MFA_ENCRYPTION_KEY"
      );
    }
    if (env.OWNER_BOOTSTRAP_INVITE_TOKEN && isInsecureOrPlaceholderSecret(env.OWNER_BOOTSTRAP_INVITE_TOKEN)) {
      throw new SecurityConfigurationError(
        "Insecure production secret: OWNER_BOOTSTRAP_INVITE_TOKEN contains a placeholder or weak value.",
        "INSECURE_OWNER_BOOTSTRAP_INVITE_TOKEN"
      );
    }
  }

  resolveRateLimitConfig(env);
  const redisUrl = env.RATE_LIMIT_REDIS_REST_URL?.trim();
  const redisToken = env.RATE_LIMIT_REDIS_REST_TOKEN?.trim();
  if (Boolean(redisUrl) !== Boolean(redisToken) ||
      (env.RATE_LIMIT_REQUIRE_DISTRIBUTED === "true" && !redisUrl)) {
    throw new SecurityConfigurationError("Distributed rate limiting requires both REST URL and token.", "INVALID_REDIS_CONFIG");
  }
  const demoPolicy = evaluateDemoSeedingPolicy(env);

  return {
    environment: runtime.environmentName,
    isProduction: runtime.isProduction,
    demoSeedEnabled: demoPolicy.enabled,
    demoSeedReason: demoPolicy.reason,
    requiredSecretsValidated: validated,
    databaseConfigured: Boolean(resolvedDbUrl),
    directUrlConfigured: Boolean(resolvedDirectUrl),
    databaseBackend: resolvedDbUrl ? "postgres" : "memory",
  };
}
