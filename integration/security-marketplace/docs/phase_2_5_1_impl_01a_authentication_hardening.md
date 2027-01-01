# ICM Madhubani — IMPL-01A: Authentication Exposure Audit & Hardening

**Project Root:** `C:\taecjlicmmadhubani`  
**Branch:** `feat/phase-2-homepage-merchandising`  
**Completion Date:** November 11, 2026  
**Scope:** Strictly IMPL-01A — Removal of exposed demo credentials and automatic logins from browser-accessible frontend assets, interactive portal login/logout enforcement, backend role-separation & MFA hardening, regression tests, and verification while preserving all Phase 2.4 storefront improvements and pre-existing working-tree files. (Zero changes made to Prisma schema, COD rules, commission rates, shipping fees, or payment integrations.)

---

## 1. Pre-Edit Security Audit Findings

### 1.1 Exposed Frontend Credentials & Automatic Authentication (`public/`)
Inspection of browser-accessible assets (`public/app.js`, `public/index.html`) uncovered the following critical authentication exposures prior to hardening:
1. **Automatic Background Patron Auto-Registration (`public/app.js` — removed `setupInitialPatronSession()`):**
   - Called automatically during `initApp()` on every storefront page load, even for anonymous guests.
   - Auto-registered synthetic `.local` email addresses with a hardcoded password literal and stored the bearer token in `sessionStorage` (`icm_patron_token`).
2. **Automatic Seller Auto-Login (`public/app.js` — `initSellerWorkspace()`):**
   - When visiting any `/seller/*` route, silently invoked `POST /api/v1/auth/customer/login` using a hardcoded seeded seller email and password literal, bypassing seller credential entry completely.
   - `loadSellerCatalog()` and `loadSellerInventory()` also rendered global public `state.products` instead of fetching only `/api/v1/seller/products` under a valid seller token.
3. **Automatic Super Admin Auto-Login + Hardcoded Static MFA Bypass Code (`public/app.js` — `initAdminConsole()`):**
   - When visiting `/admin`, silently invoked `POST /api/v1/auth/admin/login` using a hardcoded Super Admin email, password literal, and static `'123456'` TOTP code.
4. **Hardcoded Demo Email Placeholder in Customer Account View (`public/index.html` & `public/app.js`):**
   - `#acc-user-email` initialized statically to a `.local` patron email string and lacked explicit Sign In / Create Account / Sign Out flows.

### 1.2 Backend Authentication & Role-Separation Gaps (`src/server/app.ts`)
1. **Admin/Staff Login Permitted on Customer Endpoint (`POST /api/v1/auth/customer/login`):**
   - Did not reject `SUPER_ADMIN`, `CATALOG_MODERATOR`, `FINANCE_OPERATOR`, or `isMfaEnabled` accounts, allowing MFA bypass via the password-only customer login endpoint.
   - Lacked an `isActive` check before issuing tokens.
2. **Missing Dedicated Seller Authentication Endpoint:**
   - Seller portal previously shared `POST /api/v1/auth/customer/login` with no seller role boundary on dedicated Seller Portal login.
3. **Static Development MFA Bypass (`POST /api/v1/auth/admin/login`):**
   - Explicitly permitted a static 6-digit TOTP string whenever `NODE_ENV !== "production"` instead of delegating exclusively to `MfaService.verifyTotp(...)`.
   - Lacked an `isActive` check before completing MFA verification.
4. **Inconsistent RBAC Guard on Seller Inventory/Product PATCH Routes:**
   - `PATCH /api/v1/seller/products/:id/status` and `PATCH /api/v1/seller/variants/:id/stock` checked profile ownership without first calling `RbacGuard.assertApprovedSeller(req.user!)`.

---

## 2. Backend Hardening Implemented (`src/server/app.ts`)

- **Customer Login Role Separation (`POST /api/v1/auth/customer/login`):**
  - Enforces `!user.isActive` rejection (`403 ACCOUNT_DISABLED`).
  - Blocks `SUPER_ADMIN`, `CATALOG_MODERATOR`, `FINANCE_OPERATOR`, and any `user.isMfaEnabled` account (`403 ROLE_LOGIN_RESTRICTED`).
- **Dedicated Seller Login Endpoint (`POST /api/v1/auth/seller/login`):**
  - Rejects disabled accounts (`403 ACCOUNT_DISABLED`).
  - Blocks privileged staff / MFA accounts (`403 ROLE_LOGIN_RESTRICTED`).
  - Requires `UserRole.APPROVED_SELLER` or `UserRole.SELLER_APPLICANT` (`403 SELLER_ROLE_REQUIRED` for customer-only accounts).
  - Returns `accessToken`, `expiresIn`, and authenticated `{ id, email, role, sellerId }` metadata cleanly.
- **Admin MFA Login Hardening (`POST /api/v1/auth/admin/login`):**
  - Enforces `!user.isActive` rejection (`403 ACCOUNT_DISABLED`).
  - Removed the static `'123456'` non-production bypass; every Admin sign-in now strictly verifies RFC 6238 TOTP via `MfaService.verifyTotp(totpCode, user.mfaSecret)`.
- **Explicit RBAC Guards on Seller Mutations:**
  - Added `RbacGuard.assertApprovedSeller(req.user!)` at entry to `PATCH /api/v1/seller/products/:id/status` and `PATCH /api/v1/seller/variants/:id/stock`.

*(Note: Backend `seedDemoUsers()` remains isolated behind server initialization with bcrypt-hashed passwords; no credentials are exposed in public routes or frontend bundles. Existing onboarding/customer-to-seller upgrade test flows using `/api/v1/auth/customer/login` remain functional without privilege escalation.)*

---

## 3. Frontend Hardening Implemented (`public/index.html`, `public/app.css`, `public/app.js`)

### 3.1 Removal of All Demo Credentials & Auto-Login Code
- Removed `setupInitialPatronSession()` completely (`initApp()` now only hydrates prior explicit tokens from `sessionStorage`: `icm_customer_token`, `icm_seller_token`, `icm_admin_token`, and removes any legacy `icm_patron_token` key).
- Zero hardcoded passwords, synthetic `.local` credentials, or static TOTP strings exist anywhere in `public/index.html` or `public/app.js`.
- Verified via `Select-String` static scan across `public/app.js` and `public/index.html`.

### 3.2 Interactive Portal Auth Gates & Logout Lifecycle
- **Customer Account (`#view-account`) & Orders (`/account/orders`, `/account/orders/:id`):**
  - Unauthenticated access renders `#customer-auth-gate` (Sign In / Create Account tabs powered by `handleCustomerLogin()` and `handleCustomerRegister()`).
  - `#customer-account-content` stays hidden (`display: none`) until `state.customerToken` succeeds against `/api/v1/customer/profile`; `#acc-user-email` renders the authenticated user's real email (defaulting to `'—'`).
  - `#btn-customer-logout` invokes `customerLogout()`, calling `POST /api/v1/auth/logout`, clearing `state.customerToken` and `sessionStorage`, wiping order DOM containers, and returning cleanly to `/account`.
- **Checkout (`#view-checkout`):**
  - Preserves guest browsing and guest shopping bag (`localStorage: icm_cart`) end-to-end without forcing premature login.
  - `#checkout-auth-banner` renders inline Sign In / Create Account prompts for unauthenticated shoppers during checkout, and refreshes checkout state after login/logout.
- **Seller Partner Portal (`#view-seller`):**
  - Unauthenticated visits to any `/seller/*` route (including `/seller/login`) display `#seller-auth-gate` (`POST /api/v1/auth/seller/login` via `handleSellerLogin()`) and hide `#seller-workspace-content` and internal banner notice.
  - `loadSellerCatalog()` and `loadSellerInventory()` fetch exclusively from `/api/v1/seller/products` when authenticated; unauthenticated/401/403 calls abort cleanly via `sellerLogout(false)`.
  - Seller workspace header includes `#btn-seller-logout` (`sellerLogout()`), revoking the backend session and clearing seller table DOM content.
- **Super Admin Console (`#view-admin`):**
  - Unauthenticated visits display `#admin-auth-gate` (email, password, and 6-digit RFC 6238 TOTP input via `handleAdminLogin()`) and keep `#admin-workspace-content` hidden.
  - Admin workspace header includes `#btn-admin-logout` (`adminLogout()`), revoking the backend session and clearing admin moderation/seller/audit/tax/integrations tables.

---

## 4. Verification & Test Results

### 4.1 Typecheck, Build & Automated Test Suites
- `npm run typecheck` (`tsc --noEmit`): **Passed** (exit code `0`)
- `npm run build` (`tsc`): **Passed** (exit code `0`)
- `npx vitest run --pool=threads --maxConcurrency=1`: **All 9 test files passed (`75 passed / 75 total`, 0 skipped)**, including new regression suite [`tests/auth-hardening-impl01a.test.ts`](file:///c:/taecjlicmmadhubani/tests/auth-hardening-impl01a.test.ts):
  - Zero hardcoded demo credentials, auto-logins, or MFA codes in `public/app.js` / `public/index.html`
  - Privileged/MFA accounts rejected on `POST /api/v1/auth/customer/login` (`403 ROLE_LOGIN_RESTRICTED`)
  - Disabled customer accounts rejected (`403 ACCOUNT_DISABLED`)
  - `POST /api/v1/auth/seller/login` permits `APPROVED_SELLER`, rejects `CUSTOMER` (`403 SELLER_ROLE_REQUIRED`) and `SUPER_ADMIN` (`403 ROLE_LOGIN_RESTRICTED`)
  - `POST /api/v1/auth/admin/login` rejects `'123456'` static bypass (`401`) and accepts genuine RFC 6238 TOTP (`200`)
  - RBAC enforcement on `GET /api/v1/seller/products`, `PATCH /api/v1/seller/products/:id/status`, `PATCH /api/v1/seller/variants/:id/stock`, `/api/v1/admin/sellers`, and session invalidation after `POST /api/v1/auth/logout`

### 4.2 Browser E2E & Responsive Overflow Verification
- Live headless Puppeteer browser verification against `http://localhost:3000`:
  1. Homepage load triggers **zero** `/api/v1/auth/*` network requests.
  2. Anonymous guest browsing on `/shop` + PDP add-to-bag (`#pdp-btn-add-bag`) persists items cleanly in `localStorage` (`icm_cart`) without login.
  3. Unauthenticated `/admin` renders `#admin-auth-gate` and keeps `#admin-workspace-content` and `#internal-portal-notice` hidden.
  4. Unauthenticated `/seller/orders` and `/seller/login` render `#seller-auth-gate` and keep `#seller-workspace-content` hidden with zero seller catalogue rows rendered.
  5. Interactive registration/sign-in on `/account` unlocks `#customer-account-content` showing only the authenticated user's email and storing `icm_customer_token` in `sessionStorage`; clicking `#btn-customer-logout` revokes the session, clears `sessionStorage`, and restores `#customer-auth-gate`.
- `node scripts/verify-all-overflow.cjs`: **28/28 viewport checks passed (`Homepage`, `Shop / PLP`, `Product Detail / PDP`, `Multi-Size PDP` across `320px, 360px, 390px, 430px, 768px, 1280px, 1440px`) with zero horizontal overflow**, confirming Phase 2.4 layout preservation.

---

## 5. Preserved Pre-Existing Files & Scope Compliance
- Preserved all Phase 2.4 storefront layout/CSS work and all pre-existing untracked documentation, scripts, screenshots, and tests on branch `feat/phase-2-homepage-merchandising`.
- Modified only [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts), [`public/index.html`](file:///c:/taecjlicmmadhubani/public/index.html), [`public/app.css`](file:///c:/taecjlicmmadhubani/public/app.css), and [`public/app.js`](file:///c:/taecjlicmmadhubani/public/app.js), and added [`tests/auth-hardening-impl01a.test.ts`](file:///c:/taecjlicmmadhubani/tests/auth-hardening-impl01a.test.ts) plus this report.
- No dependencies installed, no Prisma schema/migrations touched, no financial/COD/commission/shipping policies altered, and no Git commits performed.
