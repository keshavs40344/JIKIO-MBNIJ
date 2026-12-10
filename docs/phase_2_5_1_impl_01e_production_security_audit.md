# ICM Madhubani — IMPL-01E: Complete Production Security Audit, Remediation & Upgrade

**Project:** ICM Madhubani — Ishani Collection Mithila (`C:\taecjlicmmadhubani`)  
**Branch:** `feat/phase-2-homepage-merchandising`  
**Audit & Remediation Date:** November 12, 2026  
**Scope:** Full-application security, reliability, dependency, business-logic, and production-readiness audit with direct backward-compatible fixes, verification, and cumulative Phase 2.5.1 (IMPL-01A through IMPL-01E) assurance. (Zero IMPL-02 / Prisma migrations started; all financial, COD, commission, shipping, and Phase 2.4 storefront behaviors preserved.)

---

## 1. Complete Initial Audit & Severity-Categorized Findings

Audit combined end-to-end inspection of [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts), [`src/database/repository.ts`](file:///c:/taecjlicmmadhubani/src/database/repository.ts), [`src/auth/`](file:///c:/taecjlicmmadhubani/src/auth/mfa.service.ts), [`src/guards/`](file:///c:/taecjlicmmadhubani/src/guards/rbac.guard.ts), [`src/storage/storage.service.ts`](file:///c:/taecjlicmmadhubani/src/storage/storage.service.ts), [`src/middleware/`](file:///c:/taecjlicmmadhubani/src/middleware/security-headers.ts), [`src/index.ts`](file:///c:/taecjlicmmadhubani/src/index.ts), [`package.json`](file:///c:/taecjlicmmadhubani/package.json), and [`public/app.js`](file:///c:/taecjlicmmadhubani/public/app.js), building on remediations completed in IMPL-01A through IMPL-01D.

### 2. Security Findings by Severity

#### Critical / High
1. **Negative & Fractional Quantity Checkout / Stock Inflation Exploit (`src/database/repository.ts:repriceCart` — FIXED):**
   - `repriceCart()` did not check `Number.isInteger(item.quantity) && item.quantity >= 1`. Passing `quantity: -5` produced negative order totals and caused `v.availableStock -= -5` to **inflate** inventory stock.
2. **High-Severity Dependency Vulnerability (`body-parser` GHSA-27r3-jxmh-p828 — FIXED):**
   - `npm audit` identified 1 High vulnerability in `body-parser@2.3.0` (DoS via trailing bytes after compressed body). Upgraded cleanly to `body-parser@2.4.0`.
3. **Production Runtime Dependencies Listed in `devDependencies` (`package.json` — FIXED):**
   - `bcryptjs`, `jsonwebtoken`, and `zod` are imported in runtime `src/` modules but were declared under `devDependencies`, causing `npm install --omit=dev` production builds to fail at boot.
4. **Missing Fulfilment State-Transition Validation & Stale JWT `sellerId` Trust (`src/server/app.ts`, `src/database/repository.ts` — FIXED):**
   - `PUT /api/v1/seller/orders/:id/fulfill` and `POST /api/v1/seller/sub-orders/:id/cancel` verified ownership against token claim `req.user.sellerId` rather than resolving `SellerProfile` server-side, and `updateSubOrderStatus()` permitted arbitrary status strings and backwards transitions from terminal states (`DELIVERED` -> `PLACED`).
5. **Unchecked Non-Atomic Multi-Item Stock Reservation (`src/database/repository.ts:createCustomerOrder` — FIXED):**
   - If item #2 failed an inventory race check mid-loop, item #1 remained decremented without compensation rollback.
6. **Prior IMPL-01A–01D High/Critical Findings Already Closed & Re-Verified:**
   - Hardcoded frontend demo credentials & auto-logins removed (`IMPL-01A`).
   - Production fail-fast secret checks & `ENABLE_DEMO_SEED` lockdown implemented (`IMPL-01B`).
   - Rate limiting, MFA at-rest AES-256-GCM encryption, replay rejection, and OTP lockout enforced (`IMPL-01C`).
   - Private KYC storage containment, symlink/traversal rejection, and authenticated downloads enforced (`IMPL-01D`).

#### Medium
7. **Missing RBAC Pre-Checks & Product Spoofing Guards (`src/server/app.ts` — FIXED):**
   - `GET /api/v1/customer/orders/:id`, `POST /api/v1/payments/paytm/initiate`, and `GET /api/v1/payments/status/:orderReference` omitted explicit `RbacGuard.checkRole(...)` allowlists (allowing non-customer governance roles through to ownership checks).
   - `POST /api/v1/payments/paytm/initiate` allowed initiating payment on already-`PAID` orders.
   - `PUT /api/v1/seller/products/:id` omitted `MassAssignmentGuard.assertNoPrivilegedFields()` and explicit blocking of `moderationStatus`, `taxVerificationStatus`, `approvedTaxConfig`.
8. **Missing CORS / Cross-Site Origin Protection, Prototype Pollution Filter, CSP & Security Headers (`src/middleware/security-headers.ts` — FIXED):**
   - Lacked `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Strict-Transport-Security`, baseline `Content-Security-Policy`, `Cache-Control: no-store` on authenticated APIs, CORS/Origin enforcement on state-changing requests (anti-CSRF), and recursive `__proto__`/`constructor`/`prototype` key rejection (both JSON body and bracketed query parameters).
9. **Stored XSS Surface & Broken Seller Order Action in Storefront/Portal JS (`public/app.js` — FIXED):**
   - Multiple `.innerHTML` templates in product cards, cart drawer, seller catalog, seller orders, and admin tables interpolated API strings without `escapeHtml()` and rendered unchecked media URLs.
   - Seller portal `loadSellerOrders()` read non-existent `o.fulfilmentStatus` / `o.payoutAmount` fields instead of `o.status` / `o.netSellerAmount`, and `fulfillOrder()` omitted `status: 'DISPATCHED'`.
10. **Phantom `RETURN_DEBIT` on Cancelling Unpaid `PENDING` Sub-Orders (`src/database/repository.ts:cancelSubOrder` — FIXED):**
    - Previously posted a `RETURN_DEBIT` ledger entry even when a parent `PENDING` Paytm order had never accrued a `SALE_CREDIT`.

#### Low / Operational
11. **Missing HTTP Timeouts, Readiness Probe, Query Bounds & Profile Update Persistence (`src/index.ts`, `src/server/app.ts`, `src/database/repository.ts` — FIXED):**
    - `queryEvents` / `/admin/audit-logs?limit=...` lacked upper clamp (`1..200`); `PUT /api/v1/customer/profile` validated phone updates without persisting them; no `/api/v1/ready` endpoint, HTTP Slowloris timeouts, or `SIGINT`/`SIGTERM` graceful shutdown hooks existed.
    - `PUT /api/v1/admin/categories/:id` logged raw `req.body` instead of field keys (`{ updatedFields }`).

---

## 3. Confirmed Missing Features

1. **Persistent Database Storage (PostgreSQL + Prisma):** All repository collections remain in-memory (`FoundationRepository` maps/arrays) and reset on restart (**IMPL-02**, out of scope).
2. **Distributed Rate-Limit Store & Shared Session/Idempotency Store:** In-memory stores protect single-instance deployments; horizontal multi-node deployments require Redis / PostgreSQL adapters.
3. **Self-Service Password Reset & MFA Backup Recovery Codes:** Absent; intentionally omitted rather than creating unauthenticated/insecure recovery shortcuts (requires persistent DB + verified transactional email).
4. **External S3 Pre-Signed Driver & Malware Scanning (`S3StorageProvider`):** S3 adapter remains fail-closed stub pending cloud object-storage SDK & credentials; AV scanning not yet integrated.
5. **Account Lockout Across Distributed Password Failures & Refresh Token Rotation:** Access tokens remain short-lived (`15m`) HS256 JWTs with server session revocation; rotating refresh tokens and cross-instance credential lockout await DB persistence.

---

## 4. Fixes & Upgrades Implemented in IMPL-01E (Plus Cumulative Baseline)

| Area | Fix / Upgrade Implemented | Files Changed |
| :--- | :--- | :--- |
| **Security Headers & CORS/CSRF** | Added `applySecurityHeadersMiddleware` (`nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `CSP`, conditional `HSTS`, `no-store` on private APIs) and `createCorsAndOriginGuard` (blocks untrusted cross-origin state changes while preserving Paytm callbacks). | [`src/middleware/security-headers.ts`](file:///c:/taecjlicmmadhubani/src/middleware/security-headers.ts), [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts) |
| **Prototype Pollution & JSON Safety** | Added `rejectPrototypePollutionMiddleware` (inspects body + query nested objects & bracketed/dotted key segments for `__proto__`, `constructor`, `prototype`, max depth 20) and `MALFORMED_JSON` `400` handler. | [`src/middleware/security-headers.ts`](file:///c:/taecjlicmmadhubani/src/middleware/security-headers.ts), [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts) |
| **Cart / Checkout Integrity** | Enforced integer `quantity` (`1..20`), max 50 line items, required `shippingAddress` fields, atomic multi-item reservation rollback on race, and `Idempotency-Key` checkout deduplication. | [`src/database/repository.ts`](file:///c:/taecjlicmmadhubani/src/database/repository.ts), [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts) |
| **Order Fulfilment & Ledger Guard** | Enforced `FulfilmentStatus` enum + monotonic transition matrix (`PLACED -> PROCESSING/DISPATCHED -> IN_TRANSIT -> DELIVERED`; terminal states immutable via `fulfill`), server-resolved seller ownership on fulfill/cancel, and conditional `RETURN_DEBIT` only if `SALE_CREDIT` existed. | [`src/database/repository.ts`](file:///c:/taecjlicmmadhubani/src/database/repository.ts), [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts) |
| **Endpoint RBAC & Profile Persist** | Added explicit `RbacGuard.checkRole` on customer order detail & payment initiate/status, paid-order re-initiation block (`ORDER_ALREADY_PAID`), `MassAssignmentGuard` on seller product update, persisted safe phone updates via `updateCustomerProfile()`, clamped `audit-logs` (`1..200`) & `/products` params, sanitized category update audit payload. | [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts), [`src/database/repository.ts`](file:///c:/taecjlicmmadhubani/src/database/repository.ts) |
| **Readiness, Timeouts & Shutdown** | Added `/api/v1/ready`, HTTP `requestTimeout` (`30s`), `headersTimeout` (`15s`), `keepAliveTimeout` (`5s`), and graceful `SIGINT`/`SIGTERM` server close. | [`src/index.ts`](file:///c:/taecjlicmmadhubani/src/index.ts), [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts) |
| **Frontend XSS & Portal Fix** | Added `safeMediaUrl()` and `escapeHtml()` escaping across product cards, cart items, seller catalog, seller orders, and admin tables; fixed `loadSellerOrders` (`status`, `netSellerAmount`) & `fulfillOrder` (`status: 'DISPATCHED'`). | [`public/app.js`](file:///c:/taecjlicmmadhubani/public/app.js) |
| **Dependencies & Packaging** | Moved runtime packages `bcryptjs`, `jsonwebtoken`, `zod` into `dependencies`; updated `body-parser` `2.3.0 -> 2.4.0` resolving `GHSA-27r3-jxmh-p828`. | [`package.json`](file:///c:/taecjlicmmadhubani/package.json), [`package-lock.json`](file:///c:/taecjlicmmadhubani/package-lock.json) |

---

## 5. Files Changed (IMPL-01E Specific + Cumulative Phase 2.5.1)

- **Created in IMPL-01E:** [`src/middleware/security-headers.ts`](file:///c:/taecjlicmmadhubani/src/middleware/security-headers.ts), [`tests/production-security-audit-impl01e.test.ts`](file:///c:/taecjlicmmadhubani/tests/production-security-audit-impl01e.test.ts), [`docs/phase_2_5_1_impl_01e_production_security_audit.md`](file:///c:/taecjlicmmadhubani/docs/phase_2_5_1_impl_01e_production_security_audit.md).
- **Modified in IMPL-01E:** [`package.json`](file:///c:/taecjlicmmadhubani/package.json), [`package-lock.json`](file:///c:/taecjlicmmadhubani/package-lock.json), [`src/database/repository.ts`](file:///c:/taecjlicmmadhubani/src/database/repository.ts), [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts), [`src/index.ts`](file:///c:/taecjlicmmadhubani/src/index.ts), [`public/app.js`](file:///c:/taecjlicmmadhubani/public/app.js).
- **Preserved Prior Security & UI Files:** Phase 2.4 (`public/index.html`, `public/app.css`, `public/screenshots/`), `IMPL-01A` (`tests/auth-hardening-impl01a.test.ts`), `IMPL-01B` (`src/config/security-config.ts`, `src/auth/token.service.ts`, `src/integrations/integration-manager.ts`, `.env.example`, `tests/secrets-demo-seed-impl01b.test.ts`), `IMPL-01C` (`src/auth/mfa.service.ts`, `src/middleware/rate-limiter.ts`, `scripts/bootstrap-owner.ts`, `tests/mfa-rate-limit-impl01c.test.ts`), `IMPL-01D` (`src/storage/storage.service.ts`, `src/storage/storage.interface.ts`, `src/audit/audit-logger.ts`, `tests/kyc-private-storage-impl01d.test.ts`).

---

## 6 & 7. APIs, Workflows Affected & Before/After Behaviour

- **`POST /api/v1/cart/reprice` & `POST /api/v1/checkout/create-order`:** Before: accepted negative/fractional quantities, partial/empty shipping addresses, unbounded arrays, and duplicate retries. After: strict integer `1..20` quantities, max 50 items, required shipping address validation, atomic stock compensation rollback on race, and `Idempotency-Key` deduplication.
- **`PUT /api/v1/customer/profile`:** Before: validated DTO without saving `phone`. After: persists `phone` update safely.
- **`PUT /api/v1/seller/products/:id`:** Before: lacked explicit privileged-field rejection on body. After: enforces `MassAssignmentGuard.assertNoPrivilegedFields` and `403` on moderation/tax approval tampering.
- **`PUT /api/v1/seller/orders/:id/fulfill` & `POST /api/v1/seller/sub-orders/:id/cancel`:** Before: checked stale JWT `sellerId`, accepted any string status or backwards rollbacks, and posted `RETURN_DEBIT` on unpaid orders. After: resolves authoritative `SellerProfile.id`, enforces valid monotonic `FulfilmentStatus` transitions, and debits ledger only if `SALE_CREDIT` accrued.
- **`GET /api/v1/customer/orders/:id`, `POST /api/v1/payments/paytm/initiate`, `GET /api/v1/payments/status/:orderReference`:** Added `RbacGuard.checkRole`, plus `ORDER_ALREADY_PAID` guard on Paytm initiate.
- **`GET /api/v1/ready`:** Added operational readiness probe (`status: "ready" | "degraded"`).

---

## 8. Endpoint Authorization Coverage Summary

| Route Group | Auth Requirement | Authorized Roles & Ownership Control |
| :--- | :--- | :--- |
| `GET /api/v1/health`, `/ready`, `/categories`, `/products*`, `/sellers*`, `POST /api/v1/cart/reprice` | Public / Guest | Returns non-sensitive catalog/category data (`sanitizePublicProduct` strips `costPrice`). |
| `POST /api/v1/auth/customer/register`, `customer/login`, `seller/login`, `admin/login` | Public (Rate-Limited) | Role-separated entrypoints (`ROLE_LOGIN_RESTRICTED` / `SELLER_ROLE_REQUIRED`); Admin requires verified RFC 6238 MFA + lockout guard. |
| `POST /api/v1/auth/logout`, `mfa/enroll`, `mfa/verify-enrollment`, `mfa/disable` | `authenticate` (+ rate limit on MFA) | Session revocation & authenticated MFA management (`SUPER_ADMIN` / staff blocked `403` from MFA disablement). |
| `GET/PUT /api/v1/customer/*`, `POST /api/v1/checkout/create-order`, `POST /api/v1/payments/paytm/initiate`, `GET /api/v1/payments/status/:ref` | `authenticate` + `RbacGuard` | Customer/Approved/Applicant/Admin role check + `OwnershipGuard.assertCustomerOwnership` (`404` cross-customer isolation). |
| `POST /api/v1/seller/onboard`, `GET /api/v1/seller/profile`, `GET/POST /api/v1/seller/documents*` | `authenticate` + `RbacGuard` | Applicant/Approved Seller (`+ SUPER_ADMIN` on KYC view/download) + server-side seller ownership (`404` cross-seller isolation). |
| `GET/POST/PUT/PATCH /api/v1/seller/products*`, `variants*`, `pricing-preview`, `orders*`, `sub-orders*`, `settlements` | `authenticate` + `assertApprovedSeller` | `SELLER_APPLICANT` blocked (`403`); approved seller scoped to server-resolved `SellerProfile.id`. |
| `GET/POST/PUT/PATCH /api/v1/admin/*` | `authenticate` + `assertSuperAdmin` | `SUPER_ADMIN` only (`403 FORBIDDEN` for customers, sellers, `CATALOG_MODERATOR`, `FINANCE_OPERATOR`). |
| `POST /api/v1/payments/paytm/callback`, `webhook` | HMAC Checksum Signature | Verified cryptographically via `PaytmChecksum.verifySignature`. |

---

## 9 & 10. Dependencies & Database Changes

- **Dependencies:** Upgraded `body-parser` `2.3.0 -> 2.4.0` via `npm audit fix`; relocated `bcryptjs@^3.0.3`, `jsonwebtoken@^9.0.3`, `zod@^4.6.7` into `dependencies`. Zero new packages installed. `npm audit` reports **`0 vulnerabilities`**.
- **Database / Migrations:** Zero modifications to `prisma/schema.prisma`, no migrations generated or run (all IMPL-02 PostgreSQL persistence intentionally deferred).

---

## 11, 12 & 13. Tests Executed & Exact Verification Results

All automated checks ran cleanly after final edits:
- **`npm run typecheck` (`tsc --noEmit`):** Exit code **`0`** (zero TypeScript errors).
- **`npm run build` (`tsc`):** Exit code **`0`**.
- **`npm audit`:** Exit code **`0`** (`0` vulnerabilities across 188 packages).
- **`npx vitest run --pool=threads --maxConcurrency=1`:** Exit code **`0`** — **13 test files passed, 100 tests passed, 0 failed, 0 skipped**:
  - `tests/foundation-security.test.ts` (10 passed)
  - `tests/admin-integrations-control-center.test.ts` (14 passed)
  - `tests/paytm-payment-gateway.test.ts` (9 passed)
  - `tests/plp-pdp-experience.test.ts` (9 passed)
  - `tests/marketplace-lifecycle.test.ts` (1 passed)
  - `tests/http-api-security.test.ts` (8 passed)
  - `tests/commercial-governance-hardening.test.ts` (9 passed)
  - `tests/seller-pricing-tax-workflow.test.ts` (9 passed)
  - `tests/auth-hardening-impl01a.test.ts` (6 passed)
  - `tests/secrets-demo-seed-impl01b.test.ts` (7 passed)
  - `tests/mfa-rate-limit-impl01c.test.ts` (6 passed)
  - `tests/kyc-private-storage-impl01d.test.ts` (7 passed)
  - `tests/production-security-audit-impl01e.test.ts` (5 passed)
- **Live Browser E2E & Responsive Verification (`http://localhost:3000`):**
  - `verify-auth-ui.cjs`: **All 5 E2E auth & guest checks passed** (zero auto-auth requests on `/`, guest cart add without login, unauthenticated `/admin` & `/seller/*` gates, interactive `/account` registration + logout session clearing).
  - `node scripts/verify-all-overflow.cjs`: **28/28 viewport checks passed** (`Homepage`, `Shop / PLP`, `Product Detail / PDP`, `Multi-Size PDP` across `320px–1440px`, zero horizontal overflow).

---

## 14, 15 & 16. Remaining Risks, Production Deployment Blockers & External Infrastructure

- **Production Deployment Blockers:**
  1. **Volatile In-Memory Persistence (`FoundationRepository`):** All operational data resets on process restart until PostgreSQL + Prisma (**IMPL-02**) replaces in-memory maps/arrays.
  2. **Single-Instance Rate Limit / Idempotency / MFA Guard State:** `InMemoryRateLimitStore`, `MfaChallengeGuard`, and `checkoutIdempotencyCache` are local to one Node process and cannot synchronize across horizontally scaled replicas.
  3. **Production Secret Provisioning:** Deployers must supply distinct `>= 32`-character secrets for `JWT_SECRET`, `INTEGRATIONS_MASTER_KEY`, `STORAGE_SIGNING_SECRET`, and `MFA_ENCRYPTION_KEY`, plus configure `ALLOWED_ORIGINS`.
- **Features Requiring External Infrastructure:**
  - PostgreSQL database & Prisma client (`DATABASE_URL`) — **IMPL-02**.
  - Redis or DB-backed shared rate-limit/session store (`REDIS_URL` / `RATE_LIMIT_SHARED_STORE_URL`).
  - Transactional SMTP/email provider (needed for password reset and account recovery notifications).
  - Real S3/R2 SDK integration (`S3StorageProvider`) + async malware/AV scanning for multi-instance private KYC files.
  - External shipping courier tracking & return-pickup webhooks.

---

## 17. Confirmation of Financial & Business Policy Preservation

Confirmed explicitly across `src/database/repository.ts`, `src/payments/`, and `src/server/app.ts` that commission rate (`12%`), GST permitted slabs (`0%, 5%, 12%, 18%, 28%`), shipping threshold & fees (`₹2,999` free / `₹250` standard), COD eligibility/handling, settlement ledger formulas, refund policies, and Paytm gateway integration were **not modified**.

---

## Final Status Checklist

- **Fixed:**
  - Negative/fractional cart & checkout quantity exploit (`repriceCart`).
  - Non-atomic stock deduction on multi-item checkout failure (`createCustomerOrder`).
  - Stale token `sellerId` check and unchecked order status transitions (`fulfill` / `cancel` / `updateSubOrderStatus`).
  - Phantom `RETURN_DEBIT` reversal when cancelling unpaid `PENDING` sub-orders.
  - Missing RBAC checks on customer order detail & payment status/initiate routes, plus already-paid re-initiation.
  - Prototype pollution vectors (JSON & Express query brackets), malformed JSON 500s, unbounded audit-log `limit`, missing `PUT /customer/profile` persistence, and `body-parser` `GHSA-27r3-jxmh-p828` (`1` high vuln -> `0`).
  - Stored XSS risks in `public/app.js` + `loadSellerOrders`/`fulfillOrder` field mismatch bug.
  - Missing runtime deps (`bcryptjs`, `jsonwebtoken`, `zod`) in `package.json` `dependencies`.
- **Verified:**
  - `npm run typecheck`, `npm run build`, `npm audit` (0 vulns), `13/13` Vitest suites (`100/100` tests), live browser auth E2E checks, and `28/28` responsive viewport overflow checks.
- **Improved:**
  - Full security headers (`CSP`, `HSTS`, `COOP`, `Permissions-Policy`, `Referrer-Policy`, `no-store`), anti-CSRF CORS/Origin guard, `/api/v1/ready` readiness probe, HTTP server Slowloris timeouts, graceful shutdown (`SIGINT`/`SIGTERM`), and checkout `Idempotency-Key` support.
- **Not Implemented (Deliberate Scope / In-Memory Boundaries):**
  - Self-service password reset & MFA backup recovery codes (no email/DB recovery infra).
  - Rotating refresh tokens and automated return-request/dispute workflow UI endpoints beyond existing order cancellation.
- **Blocked by Infrastructure (Requires Future IMPL-02 / Cloud Setup):**
  - PostgreSQL + Prisma persistent database (`IMPL-02`), distributed Redis rate-limit/session store, real S3/R2 signed-URL SDK upload/download, and transactional SMTP email service.
- **Requires Owner Approval:**
  - Any future changes to `12%` commission rate, `₹250`/`₹2,999` shipping policy, GST rules, COD limits, return eligibility windows, or payment provider configuration.
