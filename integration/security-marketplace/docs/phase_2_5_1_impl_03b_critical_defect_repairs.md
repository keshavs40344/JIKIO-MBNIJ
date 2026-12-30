# Phase 2.5.1 — IMPL-03B Critical Marketplace Defect Repairs

**Date:** 2026-11-12  
**Project:** ICM MADHUBANI (Ishani Collection Mithila)  
**Scope:** Repair of highest-priority verified marketplace defects (`ICM-001`, `ICM-002`, `ICM-003`, `ICM-004`, `ICM-006`) and removal of browser `alert()` dialogs in checkout/returns workflows.

---

## 1. Summary of Defects Fixed

| Defect ID | Area | Root Cause Before Repair | Repair Implemented |
| --- | --- | --- | --- |
| **ICM-001** | Customer Order History (`renderAccountOrders`) | Read `ord.grandTotal` (undefined -> `₹NaN`) and `ord.items?.length` instead of `ord.totalAmount` and `subOrders[].items`; lacked loading/error/retry UI and HTML escaping. | Mapped `ord.totalAmount`, aggregated quantities across `subOrders[].items`, added loading & error/retry states (`role="status"` / `role="alert"`), and applied `escapeHtml(...)` to all dynamic fields in `public/app.js`. |
| **ICM-002** | Customer Order Detail (`renderAccountOrderDetail`) | Destructured `{ order, subOrders } = json.data` directly against `{ success: true, data: order }`, causing `TypeError` on `subOrders.length`; read `fulfilmentStatus`, `title`, `sizeName`, `grandTotal` instead of `status`, `productName`, `size`, `totalAmount`. | Unwrapped `json.data.order || json.data`, mapped `subOrders[]`, `status`, `productName`, `size`, `color`, `taxAmount`, `shippingFee`, `totalAmount`, `shippingAddress`, handled `401`/`403`/`404` & malformed responses cleanly, and fixed contrast/mobile wrapping on the package card & return CTA. |
| **ICM-003** | Seller Dashboard Routing (`handleRoute` & `loadSellerOrders`) | `/seller`, `/seller/`, and `/seller/dashboard` fell through to `view-seller-store` or failed to open `view-seller` (`orders` tab); `403` on unapproved seller endpoints silently logged the seller out. | Updated `handleRoute` in `public/app.js` so `/seller`, `/seller/`, `/seller/dashboard`, and `/seller/login` activate `view-seller` on the `orders` tab across direct loads, refreshes, and `popstate` back/forward navigation without requesting `/api/v1/sellers/dashboard`. Updated `loadSellerOrders`, `fetchAuthenticatedSellerProducts`, and `loadSellerSettlements` to keep unapproved `SELLER_APPLICANT` accounts signed in with an inline awaiting-approval notice on `403`. |
| **ICM-006** | Checkout Idempotency (`submitPatronOrder`, `src/server/app.ts`, `src/database/repository.interface.ts`) | Frontend did not generate or send `Idempotency-Key` and did not lock `#btn-place-order` while in-flight; `findOrderByIdempotencyKey` optional interface signature took 1 arg while caller passed 2. | Added `createCheckoutIdempotencyKey()`, `getOrCreateCheckoutIdempotencyKey(signature)`, and `resetCheckoutIdempotencyKey()` in `public/app.js` so identical retry payloads reuse the same UUID `Idempotency-Key`, changed payloads/new checkouts rotate to a fresh key, and `#btn-place-order` is disabled while submitting. Updated `findOrderByIdempotencyKey?(idempotencyKey: string, customerId?: string)` in `src/database/repository.interface.ts` and `src/server/app.ts`. |
| **ICM-004** | Safe Paytm Checkout Handling (`submitPatronOrder`, `public/index.html`, `src/server/app.ts`) | Unconfigured Paytm created an orphan `PENDING` order & decremented stock before `paytmProvider.initiatePayment(order)` threw `400`, and frontend surfaced generic `alert()` dialogs or treated `PENDING` orders ambiguously. | Added pre-creation `if (isPaytm && !paytmProvider.isConfigured())` guard in `src/server/app.ts` returning `400 VALIDATION_FAILED` before order creation/stock deduction. Updated `submitPatronOrder` and `#order-success-screen` in `public/index.html` / `public/app.js` to display an inline `#checkout-submit-error` (`role="alert"`) when Paytm is unconfigured (offering COD) and an honest `"Order Logged — Awaiting Online Payment"` (`PENDING`) confirmation when Paytm staging initiates a session—never simulating `PAID`. |
| **Task 6** | Inline Feedback vs `alert()` | `submitPatronOrder` and `submitReturnRequest` invoked blocking `window.alert()`. | Replaced all `alert()` calls in `submitPatronOrder` and `submitReturnRequest` with `#checkout-submit-error` (`role="alert"`) and `showToast(...)`. |

---

## 2. Files Modified / Added

- `public/app.js`: Customer order history/detail mapping & error states, seller routing & `403` awaiting-approval guard, checkout `Idempotency-Key` lifecycle & in-flight lock, safe Paytm UI states, `showToast` in returns, and order detail contrast/mobile wrapping.
- `public/index.html`: Added `#checkout-submit-error` (`role="alert"`) and `#order-confirmation-title`, `#order-confirmation-lead`, and `#order-payment-status-notice` in `#order-success-screen`.
- `src/database/repository.interface.ts`: Added optional `customerId?: string` parameter to `findOrderByIdempotencyKey`.
- `src/server/app.ts`: Passed `req.user!.userId` to `repo.findOrderByIdempotencyKey(...)` and added `paytmProvider.isConfigured()` guard before `repo.createCustomerOrder(...)` for `PAYTM` / `ONLINE_PAYTM`.
- `tests/critical-defect-repairs-impl03b.test.ts`: Added API + headless Chromium Puppeteer verification suite covering all 9 testing requirements and capturing desktop (`1440x900`) and mobile (`390x844`) screenshots under `public/screenshots/impl03b/`.

---

## 3. Verification Results (Post-Final Edit)

| Check | Command | Outcome | Notes |
| --- | --- | --- | --- |
| **Prisma Schema** | `npx prisma validate` | **PASS** (exit `0`) | Schema valid against Prisma `6.12.0`. |
| **TypeScript Check** | `npm run typecheck` | **PASS** (exit `0`) | `tsc --noEmit` reported zero errors. |
| **Build** | `npm run build` | **PASS** (exit `0`) | `tsc` compiled cleanly. |
| **Dependency Audit** | `npm audit` | **PASS** (exit `0`) | `found 0 vulnerabilities`. |
| **IMPL-03B Suite** | `npx vitest run tests/critical-defect-repairs-impl03b.test.ts` | **PASS** (`4/4` tests, `36.57s`) | Verified concurrent idempotent API checkout, customer order history/detail (desktop & mobile), `/seller` & `/seller/dashboard` routing/refresh/back-forward/403 guard, and Paytm unavailable + `PENDING` checkout flows with `0` `alert()` dialogs. |
| **Full Vitest Suite** | `npx vitest run --pool=threads --maxConcurrency=1` | **PASS** (`16` passed files / `116` passed tests; `1` file / `2` tests skipped) | `tests/real-postgresql-integration-impl02b.test.ts` skipped by default without `TEST_DATABASE_URL` and verified separately below. |
| **Isolated Live Neon PostgreSQL Integration** | `TEST_DATABASE_URL` / `TEST_DIRECT_DATABASE_URL` on temporary DB `icm_impl03b_test` (`npx vitest run tests/real-postgresql-integration-impl02b.test.ts`) | **PARTIAL** (`1` passed, `1` timed out at `120000ms`) | Schema/migration/constraint test passed (`14.88s`); long WAN multi-round-trip lifecycle test exceeded `120000ms` timeout against Neon `ap-southeast-1`. Temporary DB `icm_impl03b_test` was dropped cleanly and primary `neondb` `User` row count remained `0`. |

### Visual Verification Screenshots (`public/screenshots/impl03b/`)
- `desktop-1440-account-orders.png`
- `desktop-1440-order-detail.png`
- `mobile-390-order-detail.png`
- `desktop-1440-seller-dashboard.png`
- `desktop-1440-checkout-paytm-unavailable.png`
