# ICM Madhubani — IMPL-01C: MFA Hardening & Rate Limiting

**Project Root:** `C:\taecjlicmmadhubani`  
**Branch:** `feat/phase-2-homepage-merchandising`  
**Completion Date:** November 12, 2026  
**Scope:** Strictly IMPL-01C — Authentication & registration rate limiting, complete MFA lifecycle security audit and hardening (encryption at rest, removal of test/static OTP bypasses, replay prevention, OTP lockout, QR provisioning URI, enrollment & mandatory role disablement protection), and RBAC regression verification while preserving IMPL-01A, IMPL-01B, Phase 2.4 storefront work, and existing financial/payment policies.

---

## 1. Pre-Implementation Security Audit Findings

### 1.1 Rate Limiting Gaps
1. **Zero HTTP Rate Limiting Applied:**
   - Although `.env.example` defined `RATE_LIMIT_TTL=60`, `RATE_LIMIT_MAX=100`, and `AUTH_RATE_LIMIT_MAX=5`, no rate-limiting middleware existed anywhere in `src/`.
   - Customer login (`/api/v1/auth/customer/login`), Seller login (`/api/v1/auth/seller/login`), Admin MFA login (`/api/v1/auth/admin/login`), Customer registration (`/api/v1/auth/customer/register`), and Seller onboarding (`/api/v1/seller/onboard`) permitted unlimited requests per second, leaving authentication open to password spraying, 6-digit OTP brute force, and email-existence enumeration.

### 1.2 MFA Lifecycle Audit Findings (`src/auth/mfa.service.ts`, `src/database/repository.ts`, `src/server/app.ts`)
1. **Static Test MFA Bypass in `MfaService.verifyTotp` (`ALLOW_TEST_MFA`):**
   - `MfaService.verifyTotp` previously contained a hardcoded conditional returning `true` when `NODE_ENV === "test" && process.env.ALLOW_TEST_MFA === "true" && token === "849201"`.
2. **Hardcoded MFA Secret in `FoundationRepository.seedDemoUsers()`:**
   - The local dev `admin_owner_vespera` record previously embedded a hardcoded static hex string (`"11223344556677889900aabbccddeeff00112233"`) rather than generating a fresh random CSPRNG secret.
3. **Plaintext MFA Secret Storage on `UserRecord`:**
   - `UserRecord.mfaSecret` previously stored raw unencrypted hex TOTP secrets in memory (and `scripts/bootstrap-owner.ts` passed raw plaintext `totpSecret` into `repo.createUser`), whereas `prisma/schema.prisma` (`MfaFactor.secretEncrypted`) requires encrypted storage.
4. **Missing TOTP Replay & Online OTP Guessing Controls:**
   - Verified 6-digit TOTP codes could be replayed repeatedly inside their active 30–90s step window, and no per-account consecutive OTP failure lockout prevented brute-forcing 6-digit codes across distributed IPs.
5. **Incomplete Enrollment / Provisioning / Disablement Lifecycle & Absent Recovery:**
   - Only login verification and owner CLI bootstrap existed; there were no authenticated endpoints for user MFA enrollment (`otpauth://` QR provisioning), verification activation, or protected disablement (preserving mandatory MFA for governance/admin roles).
   - **Absent Functionality (Documented Gap):** No self-service password reset or MFA backup recovery code endpoints exist in the application.

---

## 2. Implemented Rate Limiting (`src/middleware/rate-limiter.ts`, `src/server/app.ts`, `src/config/security-config.ts`)

### 2.1 Architecture & Security Properties
- Created pluggable [`IRateLimitStore`](file:///c:/taecjlicmmadhubani/src/middleware/rate-limiter.ts) interface and default [`InMemoryRateLimitStore`](file:///c:/taecjlicmmadhubani/src/middleware/rate-limiter.ts) wired via `AppDependencies.rateLimitStore`.
- **Distributed Store Honesty:** [`src/index.ts`](file:///c:/taecjlicmmadhubani/src/index.ts) checks `RATE_LIMIT_SHARED_STORE_URL` / `REDIS_URL` on startup and logs a `[SECURITY WARNING]` in production when only single-instance `InMemoryRateLimitStore` is active, confirming cross-instance protection requires injecting a shared distributed `IRateLimitStore`.
- **Attempt Counting Policy:** [`createRateLimiter`](file:///c:/taecjlicmmadhubani/src/middleware/rate-limiter.ts) increments counters on every incoming request *before* credential verification (`skipSuccessfulRequests: false`) so valid authentications cannot reset or weaken brute-force limits.
- **Account-Existence & Secret Safety:** Exceeded requests return a uniform HTTP `429 RATE_LIMIT_EXCEEDED` envelope (`"Too many requests. Please wait before trying again."`) with standard `Retry-After`, `RateLimit-Limit`, `RateLimit-Remaining`, and `RateLimit-Reset` headers. Normalized email keys are hashed (`SHA-256` prefix) and no passwords/OTPs/secrets are logged.

### 2.2 Rate-Limit Thresholds & Rationale
Thresholds derive cleanly from `.env.example` (`AUTH_RATE_LIMIT_MAX=5`, `RATE_LIMIT_TTL=60`) via [`resolveRateLimitConfig`](file:///c:/taecjlicmmadhubani/src/config/security-config.ts):

| Endpoint | Scoping Keys | Default Limit / Window | Rationale |
| :--- | :--- | :--- | :--- |
| `POST /api/v1/auth/customer/login` | 1) IP + hashed email<br>2) Client IP | 1) `5` req / `15 min`<br>2) `10` req / `60 sec` | Stops targeted account credential guessing (`5 / 15m`) while capping multi-account password spraying from a single IP without false-blocking shared household/NAT shoppers. |
| `POST /api/v1/auth/seller/login` | 1) IP + hashed email<br>2) Client IP | 1) `5` req / `15 min`<br>2) `8` req / `60 sec` | Enforces tight per-partner protection against portal credential brute-forcing. |
| `POST /api/v1/auth/admin/login` | Client IP (+ per-user MFA failure lockout) | `5` req / `15 min` | Strictest ceiling for `SUPER_ADMIN` entry; paired with uniform error wording so password verification vs. MFA failure does not leak oracle hints. |
| `POST /api/v1/auth/customer/register` | Client IP | `5` req / `15 min` | Throttles automated bot signups and mitigates email enumeration across `409` responses. |
| `POST /api/v1/seller/onboard` | Authenticated `userId` (or IP) | `5` req / `15 min` | Prevents repeated KYC application spam from an authenticated customer session. |
| `POST /api/v1/auth/mfa/enroll`<br>`POST /api/v1/auth/mfa/verify-enrollment`<br>`POST /api/v1/auth/mfa/disable` | `userId` + Client IP | `5` req / `15 min` | Protects MFA enrollment, activation, and disablement actions against rapid automated attempts. |

---

## 3. MFA Lifecycle Hardening (`src/auth/mfa.service.ts`, `src/database/repository.ts`, `scripts/bootstrap-owner.ts`, `src/server/app.ts`)

| Lifecycle Stage | Security Control Implemented |
| :--- | :--- |
| **Secret Generation** | Uses 160-bit CSPRNG (`crypto.randomBytes(20)`) via `MfaService.generateTotpSecret()`. Removed static hardcoded hex secret from `FoundationRepository.seedDemoUsers()`. |
| **Encryption & Storage** | Added AES-256-GCM encryption (`enc:v1:<iv>:<tag>:<cipher>`) via `MfaService.encryptSecret()` / `MfaService.decryptSecret()` backed by `resolveMfaEncryptionKey()`. `FoundationRepository.createUser()`, `updateUserMfaConfig()`, and `bootstrapSuperAdmin()` store encrypted secrets only; production rejects unencrypted plaintext secrets. |
| **QR Provisioning** | Added RFC 4648 Base32 converter (`hexSecretToBase32`) and standard `otpauth://totp/...` URI generator (`generateOtpAuthUri`) with SHA1, 6 digits, and 30s period. |
| **Verification (RFC 6238)** | Uses `+/- 1` 30-second time step skew and constant-time `crypto.timingSafeEqual`. Removed `ALLOW_TEST_MFA` `"849201"` bypass completely; expanded trivial OTP rejection (`000000`, `111111`, `123456`, `654321`, `123123`). |
| **OTP Guessing & Replay Protection** | Added [`MfaChallengeGuard`](file:///c:/taecjlicmmadhubani/src/auth/mfa.service.ts): rejects same-step TOTP replay per user/scope (`ADMIN_MFA_REPLAY_REJECTED`) and enforces temporary account MFA lockout (`5` consecutive failures -> `15 min` HTTP `429 MFA_RATE_LIMIT_EXCEEDED` + `Retry-After`). |
| **Enrollment & Disablement** | `POST /api/v1/auth/mfa/enroll` requires password re-verification (plus valid current TOTP if rotating active MFA); `POST /api/v1/auth/mfa/verify-enrollment` activates `isMfaEnabled` only after real TOTP verification; `POST /api/v1/auth/mfa/disable` requires password + valid TOTP and unconditionally blocks `SUPER_ADMIN`, `CATALOG_MODERATOR`, and `FINANCE_OPERATOR` (`403 MFA_MANDATORY_FOR_ROLE`). |
| **Role Separation** | Preserved IMPL-01A check blocking `isMfaEnabled` and governance accounts from `/api/v1/auth/customer/login` and `/api/v1/auth/seller/login` (`403 ROLE_LOGIN_RESTRICTED`). |
| **Audit Logging Safety** | Expanded `AuditLogger.SENSITIVE_PATTERNS` (`/totp/i`, `/mfa/i`, `/recovery/i`, `/pin/i`) and omitted secret/OTP payloads from all auth failure events. |

---

## 4. Files Changed & Created

- **Created [`src/middleware/rate-limiter.ts`](file:///c:/taecjlicmmadhubani/src/middleware/rate-limiter.ts):** Pluggable `IRateLimitStore`, `InMemoryRateLimitStore`, and `createRateLimiter` middleware with `429` + `Retry-After` handling.
- **Modified [`src/auth/mfa.service.ts`](file:///c:/taecjlicmmadhubani/src/auth/mfa.service.ts):** Removed test/static OTP bypass, added AES-256-GCM `encryptSecret`/`decryptSecret`, `hexSecretToBase32`/`generateOtpAuthUri`, `verifyTotpWithStep`, and stateful `MfaChallengeGuard`.
- **Modified [`src/config/security-config.ts`](file:///c:/taecjlicmmadhubani/src/config/security-config.ts):** Added `resolveMfaEncryptionKey` and `resolveRateLimitConfig`.
- **Modified [`src/types/auth.ts`](file:///c:/taecjlicmmadhubani/src/types/auth.ts):** Added `pendingMfaSecret` on `UserRecord`.
- **Modified [`src/database/repository.ts`](file:///c:/taecjlicmmadhubani/src/database/repository.ts):** Encrypted MFA secrets on `createUser`, replaced static demo MFA secret with CSPRNG secret, added `updateUserMfaConfig`.
- **Modified [`src/audit/audit-logger.ts`](file:///c:/taecjlicmmadhubani/src/audit/audit-logger.ts):** Added `/totp/i`, `/mfa/i`, `/recovery/i`, `/pin/i` redaction patterns.
- **Modified [`scripts/bootstrap-owner.ts`](file:///c:/taecjlicmmadhubani/scripts/bootstrap-owner.ts):** Encrypted admin MFA secret before persistence.
- **Modified [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts):** Wired auth/registration/onboarding rate limiters, `MfaChallengeGuard` on admin login, uniform admin failure message, and protected `/api/v1/auth/mfa/*` lifecycle endpoints.
- **Modified [`src/index.ts`](file:///c:/taecjlicmmadhubani/src/index.ts):** Added production warning when single-instance in-memory rate-limit store is used without a shared store URL.
- **Modified [`tests/auth-hardening-impl01a.test.ts`](file:///c:/taecjlicmmadhubani/tests/auth-hardening-impl01a.test.ts):** Adjusted admin login error regex (`/Invalid.*MFA/i`) to match the unified oracle-free message.
- **Created [`tests/mfa-rate-limit-impl01c.test.ts`](file:///c:/taecjlicmmadhubani/tests/mfa-rate-limit-impl01c.test.ts):** 6 integration & security regression tests covering rate limits, MFA encryption/replay/lockout, enrollment/disablement, and RBAC.

---

## 5. Tests Executed & Actual Results

All checks executed sequentially after final code edits:
- **`npm run typecheck` (`tsc --noEmit`):** **Passed** (exit code `0`).
- **`npm run build` (`tsc`):** **Passed** (exit code `0`).
- **`npx vitest run --pool=threads --maxConcurrency=1`:** **11 test files passed, 88 tests passed (0 failed, 0 skipped)**, including all 6 tests in [`tests/mfa-rate-limit-impl01c.test.ts`](file:///c:/taecjlicmmadhubani/tests/mfa-rate-limit-impl01c.test.ts):
  1. Customer login rate limiting enforces HTTP `429` + `Retry-After` even when valid `200 OK` logins consume budget, and gives identical 429 responses for existing vs. unknown emails.
  2. Seller login rate limiting enforces HTTP `429` + `Retry-After`.
  3. Customer registration (`5 / 15m`) and Seller onboarding (`5 / 15m`) enforce HTTP `429` + `Retry-After`.
  4. MFA secrets stored encrypted (`enc:v1:...`), static `"849201"` test hook & trivial codes fail, same-step TOTP replay fails (`401`), 5 consecutive OTP failures trigger HTTP `429 MFA_RATE_LIMIT_EXCEEDED`, and production mode refuses plaintext MFA secrets.
  5. Authenticated MFA enrollment/activation works cleanly with encrypted persistence; `SUPER_ADMIN` cannot disable mandatory MFA (`403 MFA_MANDATORY_FOR_ROLE`); audit logs omit all passwords/TOTP secrets.
  6. RBAC regression verified across Customer, Seller Applicant, Seller tenant isolation (`404`), and logout token revocation (`401`).

---

## 6. Remaining Security Gaps (Documented Without Insecure Shortcuts)

1. **MFA Recovery & Password Reset Flows Not Yet Implemented:**
   - Single-use hashed recovery backup codes, out-of-band verified password reset tokens, and multi-party admin break-glass procedures are **absent** and require persistent DB + transactional email delivery (tracked for **IMPL-02** / future auth milestone rather than creating unauthenticated recovery shortcuts).
2. **Distributed Rate-Limit Store Adapter:**
   - Default `InMemoryRateLimitStore` protects a single Node.js instance cleanly; multi-instance horizontal production deployments require wiring a Redis/PostgreSQL `IRateLimitStore` implementation into `AppDependencies.rateLimitStore`.
3. **KYC Signed Download Endpoint Hardening (`IMPL-01D`) & Persistent PostgreSQL Migration (`IMPL-02`):**
   - Explicitly out of scope for IMPL-01C and preserved untouched for their respective implementation phases.

---

## 7. Rollback Instructions

To revert IMPL-01C cleanly while keeping IMPL-01A, IMPL-01B, and Phase 2.4 work:
1. Revert IMPL-01C-modified files selectively (keeping IMPL-01A/01B hunks in `src/server/app.ts`, `src/database/repository.ts`, `src/config/security-config.ts`, `src/index.ts`, or use `git diff` per hunk):
   - Restore `src/auth/mfa.service.ts`, `src/audit/audit-logger.ts`, `src/types/auth.ts`, `scripts/bootstrap-owner.ts`, and `tests/auth-hardening-impl01a.test.ts` if needed.
2. Delete `src/middleware/rate-limiter.ts`, `tests/mfa-rate-limit-impl01c.test.ts`, and `docs/phase_2_5_1_impl_01c_mfa_rate_limiting.md`.
