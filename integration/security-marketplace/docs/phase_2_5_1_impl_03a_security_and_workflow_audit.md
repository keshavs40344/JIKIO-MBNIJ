# IMPL-03A — Cross-Portal Workflows, Security & Reliability Audit

**Project:** ICM MADHUBANI — Ishani Collection Mithila  
**Audit Date:** 2026-11-12  
**Branch:** `feat/phase-2-homepage-merchandising`

---

## 1. Phase 6 — Cross-Portal End-to-End Workflow Verification

| # | End-to-End Workflow | Backend Status | Frontend / E2E Status | Exact Broken / Incomplete / Simulated Step |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Seller Registration → KYC Submission → Admin Approval** | **IMPLEMENTED** | **BROKEN / INCOMPLETE** | Backend routes (`/seller/onboard`, `/seller/documents/upload`, `/admin/sellers/:id/decision`) work and are tested. **Frontend gaps:** No Seller Registration/Onboarding UI, no KYC upload UI, and Admin Sellers table (`public/app.js:3832`) has no KYC viewer or Approve/Reject buttons. |
| **2** | **Seller Product Creation → Admin Moderation → Public Listing** | **PARTIALLY IMPLEMENTED** | **PARTIALLY IMPLEMENTED** | Works for creating + moderating + tax-approving a product, **except** Seller Portal has no product edit UI (`PUT /api/v1/seller/products/:id` unused), no file image upload, and `/seller/dashboard` routes to `view-seller-store` (404). |
| **3** | **Customer Discovery → Product Detail → Cart** | **IMPLEMENTED** | **PARTIALLY IMPLEMENTED** | Discovery, PDP, variant selection, and `/api/v1/cart/reprice` work. **Gap:** Cart & wishlist stay in `localStorage` only (`L2300-2493`); Prisma `Cart`/`Wishlist` tables are not synced via customer API routes. |
| **4** | **Cart → Checkout → Order Creation** | **IMPLEMENTED** | **PARTIALLY IMPLEMENTED** | Backend checkout + atomic inventory + order splitting work. **Gap:** `submitPatronOrder` (`L2616`) omits `Idempotency-Key` header, has no saved-address selector, and no PIN-code serviceability validation. |
| **5** | **Order → Seller Sub-Orders → Fulfilment** | **IMPLEMENTED** | **BROKEN (Customer View)** | Seller can view & fulfill sub-orders (`PUT /api/v1/seller/orders/:id/fulfill`), **but** Customer `/account/orders` (`L2730`) and `/account/orders/:id` (`L2771`) crash with `TypeError` due to payload shape mismatch (`totalAmount` vs `grandTotal`, `{ order, subOrders }` vs `data: order`, `status` vs `fulfilmentStatus`). |
| **6** | **COD Order → Delivery → Collection → Seller Ledger** | **PARTIALLY IMPLEMENTED** | **BROKEN / INCOMPLETE** | `PrismaMarketplaceRepository.updateCodCollectionStatus` tracks `CodCollection` states in DB, **but** `app.ts:1037` sets COD orders to `OrderPaymentStatus.PAID` at order creation (accruing `SALE_CREDIT` immediately instead of on collection/remittance — preserved per policy freeze) and **no API/UI route exposes `updateCodCollectionStatus`**. |
| **7** | **Online Payment → Verification → Seller Ledger** | **IMPLEMENTED** | **BROKEN (Customer Checkout)** | Backend Paytm `initiate` + HMAC `callback` + `webhook` + idempotent `confirmOrderPayment` work (`paytm-payment-gateway.test.ts`). **Broken UI:** `submitPatronOrder` (`L2641`) does not render/submit the Paytm payment form/redirect, so real customers cannot complete Paytm payment in the browser. |
| **8** | **Cancellation → Inventory Reversal → Ledger Reversal** | **PARTIALLY IMPLEMENTED** | **MISSING** | Backend seller cancel (`POST /api/v1/seller/sub-orders/:id/cancel`) works and reverses inventory + `SALE_CREDIT`. **Missing:** No UI button in Seller Portal, no Customer cancellation route/UI, and no Admin cancellation override. |
| **9** | **Return Request → Seller/Admin Review → Refund** | **MISSING** | **FAKE / PLACEHOLDER** | `public/app.js:2840-2861` renders fake static items and shows a fake `alert()`. Zero backend endpoints exist for `ReturnRequest`, `ReturnItem`, or `RefundRecord`. |
| **10** | **Seller Payout Request → Admin Approval → Settlement** | **PARTIALLY IMPLEMENTED** | **MISSING** | Backend `POST /api/v1/admin/settlements/:sellerId/payout` works and enforces serializable balance checks. **Missing:** Seller payout request workflow/API and Admin payout UI. |
| **11** | **Customer Complaint → Support → Resolution** | **MISSING** | **MISSING** | `CustomerSupportTicket` model exists in Prisma, but zero backend routes and zero UI exist across all portals. |

---

## 2. Phase 7 — Security & Reliability Audit

| Control | Status | Evidence & Remaining Gaps |
| :--- | :--- | :--- |
| **Authentication & Session Security** | **IMPLEMENTED** | JWT HS256 (`15m` TTL) backed by revocable server `Session` records (`SessionManager`); `logout` revokes sessions; deactivated accounts blocked (`tests/auth-hardening-impl01a.test.ts`). **Gap:** No refresh-token rotation endpoint or password-reset token flow yet. |
| **RBAC & Authorization** | **IMPLEMENTED** | Server-side `RbacGuard.checkRole` on all protected routes; no frontend auto-login or hardcoded credentials (`IMPL-01A`). |
| **Seller & Customer Data Isolation** | **IMPLEMENTED** | `OwnershipGuard` enforces customer/seller isolation with anti-enumeration `404` responses (`tests/production-security-audit-impl01e.test.ts`). |
| **MFA Enforcement** | **IMPLEMENTED** | Mandatory RFC 6238 TOTP for Admin (`mfaSecretEncrypted` AES-256-GCM at rest), replay & lockout protection (`IMPL-01C`). **Gap:** No UI for Admin/Seller MFA self-enrollment (`POST /api/v1/auth/mfa/*`). |
| **Rate Limiting** | **PARTIALLY IMPLEMENTED** | `createRateLimiter` protects login/register/onboard/MFA endpoints (`HTTP 429` + `Retry-After`). **Gap:** Defaults to `InMemoryRateLimitStore` unless a shared `IRateLimitStore` (Redis) is injected for multi-instance deployments. |
| **CSRF, CORS & Security Headers** | **IMPLEMENTED** | `applySecurityHeadersMiddleware`, `createCorsAndOriginGuard`, `Cache-Control: no-store` on `/api/*`, `rejectPrototypePollutionMiddleware`. |
| **Input Validation** | **PARTIALLY IMPLEMENTED** | Strong validation on auth, mass-assignment, cart quantities, HSN/GST, and address fields; **recommend** Zod schema validation uniformly across all new `IMPL-03+` endpoints. |
| **File Upload & KYC Protection** | **IMPLEMENTED (KYC)** / **MISSING (Media)** | Private KYC storage blocks path traversal, symlinks, public-root placement, and unauthenticated downloads (`IMPL-01D`). Product image file upload is not yet implemented. |
| **DB Transactions, Concurrency & Idempotency** | **IMPLEMENTED (Neon Verified)** | Serializable `$transaction` + `P2034` jitter retry, atomic `availableStock >= qty` `updateMany`, and `customerId_idempotencyKey` verified against live Neon PostgreSQL 18.6 (`IMPL-02C`). **Gap:** Frontend `submitPatronOrder` does not send `Idempotency-Key`. |
| **Payment Verification & Ledger Consistency** | **IMPLEMENTED** | Paytm HMAC checksum verification; pending orders do not accrue seller ledger (`paytm-payment-gateway.test.ts`). |
| **Integration Secrets Storage** | **PARTIALLY IMPLEMENTED** | Encrypted AES-256-GCM (`integrations.enc.json` on local disk). **Risk:** Local file storage is not shared across ephemeral/multi-container cloud hosts (should migrate to encrypted DB `SystemConfiguration` or cloud KMS). |
| **Pagination & Query Performance** | **PARTIALLY IMPLEMENTED** | `queryEvents` clamped to `1..200`. **Risk:** `listApprovedProducts`, `listAllSellers`, `listCustomerOrders`, `listSellerSubOrders` currently fetch unpaginated result sets. |
| **Neon Cloud Backup & Recovery Readiness** | **PARTIALLY IMPLEMENTED** | Neon `neondb` migrated cleanly (`46` tables, `128` indexes); `timeout: 25_000` handles Neon cold compute wakes. Free-tier PITR retention is short—requires Neon plan upgrade + pre-release branch checkpoints before production. |

---

## 3. Phase 8 — UI/UX & Functional Audit Evidence

- **Puppeteer Read-Only Audit (`task-8986`, Desktop `1440x900` & Mobile `390x844` across 7 routes):**
  - Horizontal overflow: **0** (`scrollWidth === 1440` desktop, `390` mobile on all 7 routes).
  - `/seller/dashboard`: **404 Network Failure** (`404 /api/v1/sellers/dashboard`) and wrong view rendered (`view-seller-store` instead of `view-seller`).
  - Homepage `/`: Campaign image assets exist on disk (`public/assets/campaigns/*.jpg` — `0` HTTP 404s); offscreen `loading="lazy"` images remain undecoded until scrolled into viewport.
  - Native `alert()` dialogs used in `submitOrder` (`L2645`), `submitReturnRequest` (`L2859`), and `promptUpdateStock` (`L3356`) instead of accessible inline/modal UI feedback.
