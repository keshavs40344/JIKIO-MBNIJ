# ICM Madhubani — IMPL-01B: Production Secrets & Demo User Seeding Hardening

**Project Root:** `C:\taecjlicmmadhubani`  
**Branch:** `feat/phase-2-homepage-merchandising`  
**Completion Date:** November 11, 2026  
**Scope:** Strictly IMPL-01B — Production secret validation, removal of hardcoded runtime fallback secrets, demo user seeding lockdown (`ENABLE_DEMO_SEED`), regression testing, and documentation while preserving all Phase 2.4 storefront work, IMPL-01A hardening, and pre-existing working-tree files. (Zero changes made to MFA implementation, Prisma schema, COD rules, commission rates, shipping fees, or payment provider logic.)

---

## 1. Existing Secret Configuration Findings (Pre-Hardening Audit)

Inspection across `src/`, `.env.example`, and startup entrypoints identified the following secret-management vulnerabilities:
1. **`TokenService` Hardcoded JWT Fallback ([`src/auth/token.service.ts`](file:///c:/taecjlicmmadhubani/src/auth/token.service.ts)):**
   - Default constructor parameter fell back to `"fallback-test-secret-min-32-chars-long"` whenever `process.env.JWT_SECRET` was missing or empty, regardless of environment.
2. **`createApp()` Hardcoded JWT & Storage Fallbacks ([`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts)):**
   - `createApp()` instantiated `TokenService` with `process.env.JWT_SECRET || "test-jwt-secret-min-32-chars-long"`, silently issuing tokens signed with a public literal in production if `JWT_SECRET` was omitted.
   - Default `LocalProtectedStorageProvider` instantiated without resolving an environment signing secret.
3. **`IntegrationManager` Hardcoded Encryption Fallback ([`src/integrations/integration-manager.ts`](file:///c:/taecjlicmmadhubani/src/integrations/integration-manager.ts)):**
   - Derived the AES-256-GCM `masterKey` using `process.env.INTEGRATIONS_MASTER_KEY || process.env.MFA_ENCRYPTION_KEY || process.env.JWT_SECRET || "icm-madhubani-secure-dev-master-key-32b"`, allowing production to silently encrypt integration secrets with a public literal when unconfigured.
4. **`LocalProtectedStorageProvider` Hardcoded HMAC Fallback ([`src/storage/storage.service.ts`](file:///c:/taecjlicmmadhubani/src/storage/storage.service.ts)):**
   - Defaulted `signSecret` to `"local-storage-sign-secret-32-chars"` without reading `STORAGE_SIGNING_SECRET` or rejecting placeholders in production.
5. **No Startup Secret Validation ([`src/index.ts`](file:///c:/taecjlicmmadhubani/src/index.ts)):**
   - Application startup performed zero fail-fast validation against missing, placeholder (`.env.example` template values), or low-entropy secrets.

---

## 2. Demo User Seeding Behaviour: Before vs. After

| Aspect | Before IMPL-01B | After IMPL-01B |
| :--- | :--- | :--- |
| **Startup Seeding ([`src/index.ts`](file:///c:/taecjlicmmadhubani/src/index.ts))** | Unconditionally called `repo.seedDemoUsers()` on every server boot, including production. | Validated via `validateRuntimeSecurityConfig()`. Calls `repo.seedDemoUsers(env)` **only** when explicitly enabled in local development (`NODE_ENV=development` and `ENABLE_DEMO_SEED=true`). |
| **Default Behaviour** | Enabled everywhere by default. | **Disabled by default** across all environments (`demoSeedEnabled: false`). |
| **Production Behaviour** | Created synthetic demo seller, Super Admin (with static hex TOTP secret), and customer accounts on boot. | **Strictly prohibited.** Any attempt to set `ENABLE_DEMO_SEED=true` or invoke `repo.seedDemoUsers()` with `NODE_ENV=production` / `APP_ENV=production` throws `SecurityConfigurationError` immediately. |
| **Staging / Unset Env Protection** | Not checked. | `ENABLE_DEMO_SEED=true` is rejected when `NODE_ENV` is unset or non-dev/non-test (e.g., `staging`). |
| **Existing User Preservation** | Checked only map ID (`!this.users.has(id)`). | Preserves existing accounts by both `id` and case-insensitive `email`, returning `{ seeded, seededCount, skippedCount, reason }` cleanly. |
| **Startup Logging** | Printed banner only with zero seeding status visibility. | Explicitly logs `Environment` and `Demo User Seeding: ENABLED (Local Dev Only)` or `DISABLED` without ever logging passwords, TOTP secrets, or keys. |

---

## 3. Environment Variables & Purpose

| Variable | Required in Production? | Purpose & Validation Rules |
| :--- | :---: | :--- |
| `NODE_ENV` | Yes (`production`) | Primary runtime mode discriminator (`production`, `development`, `test`). |
| `APP_ENV` | Recommended (`production`) | Secondary explicit environment guard checked alongside `NODE_ENV` for fail-closed production detection and demo-seed prevention. |
| `JWT_SECRET` | **Yes (Fail-Fast)** | Signs and verifies HS256 access tokens. Production requires >= 32 characters, sufficient distinct characters, and zero placeholder/fallback substrings. Non-production defaults to an ephemeral per-process CSPRNG key when omitted. |
| `INTEGRATIONS_MASTER_KEY` | **Yes (Fail-Fast)** | Derives the AES-256-GCM key used by `IntegrationManager` to encrypt stored payment/partner credentials at rest. Production forbids fallbacks to `JWT_SECRET`, placeholders, or short strings. |
| `STORAGE_SIGNING_SECRET` | **Yes (Fail-Fast)** | HMAC-SHA256 key used by `LocalProtectedStorageProvider` to sign time-limited local document download URLs. Production rejects placeholders and missing/weak values. |
| `MFA_ENCRYPTION_KEY` | Conditional | Optional dedicated encryption key documented in `.env.example`; rejected in production if left set to a placeholder/weak value. |
| `OWNER_BOOTSTRAP_INVITE_TOKEN` | Conditional | Single-use CLI token for `npm run auth:bootstrap-owner`; rejected if placeholder in bootstrap CLI and at production startup validation. |
| `ENABLE_DEMO_SEED` | Forbidden (`false` / unset) | Development-only opt-in toggle (`ENABLE_DEMO_SEED=true`). Permitted **only** when `NODE_ENV=development` (or isolated `NODE_ENV=test` test runs) and `!isProduction`. |

---

## 4. Files Changed & Created

- **Created [`src/config/security-config.ts`](file:///c:/taecjlicmmadhubani/src/config/security-config.ts):** Central runtime environment classifier, secret strength/placeholder validator (`assertStrongProductionSecret`, `isInsecureOrPlaceholderSecret`), non-hardcoded ephemeral dev key pool, secret resolvers (`resolveJwtSecret`, `resolveIntegrationsMasterKey`, `resolveStorageSigningSecret`), `evaluateDemoSeedingPolicy`, and `validateRuntimeSecurityConfig`.
- **Modified [`src/auth/token.service.ts`](file:///c:/taecjlicmmadhubani/src/auth/token.service.ts):** Replaced hardcoded `"fallback-test-secret-min-32-chars-long"` default with `resolveJwtSecret(process.env, jwtSecret)`.
- **Modified [`src/integrations/integration-manager.ts`](file:///c:/taecjlicmmadhubani/src/integrations/integration-manager.ts):** Replaced `"icm-madhubani-secure-dev-master-key-32b"` fallback with `resolveIntegrationsMasterKey(process.env, customMasterKey)` and added `IntegrationManager.resetInstance()`.
- **Modified [`src/storage/storage.service.ts`](file:///c:/taecjlicmmadhubani/src/storage/storage.service.ts):** Replaced `"local-storage-sign-secret-32-chars"` default with `resolveStorageSigningSecret(process.env, signSecret)`.
- **Modified [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts):** Removed hardcoded `JWT_SECRET` fallback in `createApp()`, wired `resolveStorageSigningSecret`, and enforced `resolveIntegrationsMasterKey`.
- **Modified [`src/database/repository.ts`](file:///c:/taecjlicmmadhubani/src/database/repository.ts):** Guarded `seedDemoUsers(env)` against production and non-opted-in environments, and prevented overwriting existing user records.
- **Modified [`src/index.ts`](file:///c:/taecjlicmmadhubani/src/index.ts):** Exported testable `bootstrapServerApplication(env)`, enforced `validateRuntimeSecurityConfig(env)` before serving traffic, gated `repo.seedDemoUsers(env)` behind `configSummary.demoSeedEnabled`, and added clean startup status logging.
- **Modified [`.env.example`](file:///c:/taecjlicmmadhubani/.env.example):** Documented `STORAGE_SIGNING_SECRET` and `ENABLE_DEMO_SEED=false`.
- **Created [`tests/secrets-demo-seed-impl01b.test.ts`](file:///c:/taecjlicmmadhubani/tests/secrets-demo-seed-impl01b.test.ts):** 7 automated regression tests with per-test `process.env` isolation.

---

## 5. Tests Executed & Actual Results

All checks ran cleanly after final code edits:
- **`npm run typecheck` (`tsc --noEmit`):** **Passed** (exit code `0`).
- **`npm run build` (`tsc`):** **Passed** (exit code `0`).
- **`npx vitest run --pool=threads --maxConcurrency=1`:** **10 test files passed, 82 tests passed (0 failed, 0 skipped)**, including all 7 tests in [`tests/secrets-demo-seed-impl01b.test.ts`](file:///c:/taecjlicmmadhubani/tests/secrets-demo-seed-impl01b.test.ts):
  1. Production startup fails fast when `JWT_SECRET`, `INTEGRATIONS_MASTER_KEY`, or `STORAGE_SIGNING_SECRET` is missing.
  2. Production rejects placeholder, fallback, short, and low-entropy secrets without ever leaking secret values in error messages.
  3. Valid production configuration passes secret validation with demo seeding disabled and zero demo users created.
  4. Demo seeding remains disabled by default in local development.
  5. Demo seeding runs only with `NODE_ENV=development` + `ENABLE_DEMO_SEED=true`, preserves pre-existing users, and rejects ambiguous non-dev environments (`NODE_ENV=staging`).
  6. Production rejects `ENABLE_DEMO_SEED=true` and direct `repo.seedDemoUsers()` calls.
  7. Automated `NODE_ENV=test` suites continue creating and authenticating isolated user fixtures cleanly.
  - All existing authentication, RBAC, IMPL-01A, commercial governance, tax, Paytm, and storefront API suites (`9` existing suites = `75` tests) continued passing without regression.

*(Note: Because `IntegrationManager` previously persisted an encrypted dev config file using the old hardcoded key, test runs initializing default `IntegrationManager` log a benign `Warning: Could not decrypt stored credentials` when encountering the stale pre-IMPL-01B file; no secret values are exposed and all integration tests pass.)*

---

## 6. Remaining Security Gaps (Out of Scope for IMPL-01B)

The following items are intentionally tracked in subsequent tasks and were NOT modified here:
- **IMPL-01C:** Auth/MFA rate limiting, account lockout controls, and MFA hardening.
- **IMPL-01D:** KYC document download authorization hardening & signed URL path enforcement (`S3StorageProvider` vs local private storage download endpoint).
- **IMPL-01E:** Complete security regression suite completion.
- **IMPL-02:** PostgreSQL + Prisma database persistence (replacing in-memory `FoundationRepository` collections).

---

## 7. Production Configuration Requirements Checklist

Before launching in production (`NODE_ENV=production` / `APP_ENV=production`):
1. Provide high-entropy (>= 32 char, randomly generated) distinct values for:
   - `JWT_SECRET`
   - `INTEGRATIONS_MASTER_KEY`
   - `STORAGE_SIGNING_SECRET`
   - `OWNER_BOOTSTRAP_INVITE_TOKEN` (when running `npm run auth:bootstrap-owner`)
2. Ensure `ENABLE_DEMO_SEED` is **unset** or explicitly set to `false` (any truthy value will intentionally halt startup).
3. If migrating an existing encrypted `storage/private/integrations-config.enc.json` created before IMPL-01B, re-enter credentials in Admin Settings after deploying `INTEGRATIONS_MASTER_KEY` (or clear the stale encrypted dev file cleanly before first production configuration).

---

## 8. Rollback Instructions

To revert IMPL-01B cleanly without disturbing Phase 2.4 or IMPL-01A work:
1. Restore modified IMPL-01B files only:
   `git checkout -- .env.example src/auth/token.service.ts src/database/repository.ts src/index.ts src/integrations/integration-manager.ts src/storage/storage.service.ts`
   and inspect/revert only the `resolveJwtSecret` / `resolveStorageSigningSecret` / `resolveIntegrationsMasterKey` import & default lines in `src/server/app.ts` (preserving IMPL-01A auth routes).
2. Remove added IMPL-01B artifacts:
   `src/config/security-config.ts`, `tests/secrets-demo-seed-impl01b.test.ts`, and `docs/phase_2_5_1_impl_01b_secrets_and_demo_seed_hardening.md`.

---

## 9. Git Status (Before & After IMPL-01B)

- **Before IMPL-01B (after IMPL-01A):**
  - Modified (`M`): `public/app.css`, `public/app.js`, `public/index.html`, `src/server/app.ts`
  - Untracked (`??`): `audit-results.json`, `docs/phase_2_5_1_impl_01a_authentication_hardening.md`, `docs/phase_2_5_1_task_02_architecture_gap_audit.md`, `docs/phase_2_5_1_task_03_target_architecture_and_implementation_plan.md`, `public/screenshots/`, `scripts/*`, `tests/auth-hardening-impl01a.test.ts`, `tests/plp-pdp-experience.test.ts`
- **After IMPL-01B:**
  - All Phase 2.4 storefront files and pre-existing untracked files preserved untouched.
  - Modified (`M`): `.env.example`, `public/app.css` *(pre-existing)*, `public/app.js` *(pre-existing)*, `public/index.html` *(pre-existing)*, `src/auth/token.service.ts`, `src/database/repository.ts`, `src/index.ts`, `src/integrations/integration-manager.ts`, `src/server/app.ts`, `src/storage/storage.service.ts`
  - Added (`??` alongside pre-existing untracked files): `src/config/security-config.ts`, `tests/secrets-demo-seed-impl01b.test.ts`, `docs/phase_2_5_1_impl_01b_secrets_and_demo_seed_hardening.md`
