# ICM MADHUBANI — MASTER MARKETPLACE IMPLEMENTATION ROADMAP

**Platform:** ICM Madhubani — Ishani Collection Mithila (`C:\taecjlicmmadhubani`)  
**Branch:** `feat/phase-2-homepage-merchandising`  
**Companion Document:** [`docs/ICM_MASTER_MARKETPLACE_CAPABILITY_BLUEPRINT.md`](file:///c:/taecjlicmmadhubani/docs/ICM_MASTER_MARKETPLACE_CAPABILITY_BLUEPRINT.md)  
**Roadmap Baseline:** Completed Phase 2.4 Storefront + Phase 2.5.1 Security Hardening (`IMPL-01A`–`IMPL-01E`, `13/13` test suites, `100/100` passing tests).

---

## 1. Execution Governance Rules

1. **Controlled Incremental Tasks:** Implement one numbered phase/task at a time using `Audit -> Fix/Build -> Test -> Verify -> Report`. Never attempt a rewrite from scratch.
2. **Preserve Verified Foundations:** Every phase must preserve Phase 2.4 storefront UX, IMPL-01A–01E security controls, existing `/api/v1/*` backwards compatibility, and all owner-approved commercial/financial formulas unless explicitly updated by owner decision.
3. **No Fake Features or Dead UI:** No feature is marked done unless UI, backend API, RBAC, persistent storage, error handling, audit logging, and automated tests work together end-to-end.
4. **Provider Abstraction:** Wrap payments, shipping, notifications, object storage, and search behind clean TypeScript provider interfaces so external vendors remain swappable.

---

## 2. Phased Implementation Roadmap Overview

```mermaid
flowchart LR
  P0["DONE: Phase 2.4 + IMPL-01A..01E\nSecurity & Auth Hardening"] --> P2["Phase IMPL-02\nPostgreSQL + Prisma Persistence"]
  P2 --> P3["Phase IMPL-03\nDefect Repair & Portal Parity"]
  P3 --> P4["Phase IMPL-04\nCheckout, COD, Returns & Refunds"]
  P3 --> P5["Phase IMPL-05\nDistributed Scale Infra\nRedis + S3/CDN + Notifications"]
  P4 --> P6["Phase IMPL-06\n500-Seller Operations\nBulk Upload + Logistics + Granular Admin"]
  P5 --> P6
  P6 --> P7["Phase IMPL-07\nFashion Commerce & Discovery\nSearch Engine + Size Guides + Reviews + Promos"]
  P7 --> P8["Phase IMPL-08\nGrowth, BI, Support Desk & Mobile API"]
```

---

## 3. Detailed Phase Specifications & Acceptance Criteria

### PHASE `IMPL-02` — Persistent Database Foundation (PostgreSQL + Prisma)
**Launch Gate:** **ESSENTIAL LAUNCH BLOCKER**  
**Dependencies:** PostgreSQL instance + `DATABASE_URL` (`Requires owner infrastructure setup`).  
**Scope:**
- Expand [`prisma/schema.prisma`](file:///c:/taecjlicmmadhubani/prisma/schema.prisma) from 6 partial models to the complete relational schema (`User`, `Session`, `MfaFactor`, `MfaRecoveryCode`, `CustomerAddress`, `SellerProfile`, `SellerDocument`, `Category`, `Subcategory`, `CategoryAttribute`, `Product`, `ProductTaxConfig`, `ProductVariant`, `InventoryMovement`, `CartItem`, `WishlistItem`, `CustomerOrder`, `FulfilmentSubOrder`, `OrderItem`, `OrderTrackingEvent`, `PaymentTransaction`, `SettlementLedger`, `ReturnRequest`, `SupportTicket`, `SecurityAuditEvent`, `IntegrationSetting`).
- Install `prisma` / `@prisma/client`, create clean SQL migrations (`prisma migrate`), and implement `PrismaRepository` matching the existing `FoundationRepository` interface cleanly (preserving `FoundationRepository` or in-memory test driver where needed while running integration tests against real PostgreSQL).
- Replace in-memory `checkoutIdempotencyCache` with persistent `IdempotencyRecord` table (`UNIQUE(userId, idempotencyKey)`).
- Enforce database-level `SELECT ... FOR UPDATE` / atomic conditional `UPDATE ... WHERE availableStock >= qty` on checkout and immutable append-only guarantees on `SettlementLedger` and `SecurityAuditEvent`.
**Acceptance Criteria:**
- Restarting the Express server retains all users, sessions, sellers, KYC docs, products, stock, orders, and ledger balances cleanly.
- Concurrent checkout requests for the last unit of stock succeed for exactly 1 customer and fail cleanly (`400`) for all others.
- Full test suite passes against PostgreSQL.

---

### PHASE `IMPL-03` — Existing Defect Repair, Pagination & Seller/Admin UI Parity
**Launch Gate:** **ESSENTIAL LAUNCH BLOCKER**  
**Dependencies:** `IMPL-02` (or parallel UI/API repair cleanly targeting unified contracts).  
**Scope:**
1. **Fix Confirmed Customer Order UI Defects ([`public/app.js`](file:///c:/taecjlicmmadhubani/public/app.js)):**
   - Repair `#view-account-orders` & `#view-account-order-detail` field bindings (`totalAmount` instead of `grandTotal`; `status` instead of `fulfilmentStatus`; `productName`/`size` instead of `title`/`sizeName`).
2. **Customer Profile & Saved Address Book:**
   - Complete `CustomerAddress` CRUD (`GET/POST/PUT/DELETE /api/v1/customer/addresses`) + profile edit UI & address selector on `#view-checkout`.
3. **Complete Seller Portal UI Workflows (`#view-seller`):**
   - Seller Onboarding application wizard (`POST /api/v1/seller/onboard`) & KYC Document upload/status/download viewer (`/seller/documents*`).
   - Edit Product modal (`PUT /api/v1/seller/products/:id`), Multi-Variant builder, Custom Shipping fields, Tax Proposal status/resubmission banner, Sub-order Cancellation UI (`POST /api/v1/seller/sub-orders/:id/cancel`), and explicit Fulfilment step selector (`PROCESSING -> DISPATCHED -> IN_TRANSIT -> DELIVERED`) replacing `window.prompt` stock popups with accessible inline modals.
4. **Complete Admin Console UI Workflows (`#view-admin`):**
   - Actionable Seller Verification Queue (`#admin-tab-sellers`): View uploaded KYC docs safely in authenticated blob/download modal + Approve / Reject / Request More Info / Suspend controls.
   - Tax Policy settings UI (`PUT /api/v1/admin/tax/policy`) & Payout Disbursement UI (`POST /api/v1/admin/settlements/:sellerId/payout`).
   - Granular portal routing & endpoint permission scopes for `CATALOG_MODERATOR` (catalog/moderation/tax review) and `FINANCE_OPERATOR` (settlements, payouts, GST/TCS reconciliation).
5. **API Pagination & Query Standards:**
   - Add bounded `{ page, limit, total, items }` pagination across `/api/v1/products`, `/api/v1/customer/orders`, `/api/v1/seller/products`, `/api/v1/seller/orders`, `/api/v1/seller/settlements`, `/api/v1/admin/sellers`, `/api/v1/admin/audit-logs`, `/api/v1/admin/payments/transactions`.
**Acceptance Criteria:**
- Zero placeholder or broken UI actions across Customer Orders, Seller Onboarding/KYC/Fulfilment, and Admin KYC/Payouts.
- Browser E2E suite verifies Customer, Seller Applicant -> Approved Seller, Catalog Moderator, Finance Operator, and Super Admin workflows cleanly.

---

### PHASE `IMPL-04` — Checkout Completion, Hardened COD, Real Returns & Refunds
**Launch Gate:** **ESSENTIAL LAUNCH BLOCKER**  
**Dependencies:** `IMPL-02`, `IMPL-03`, and **Owner Policy Sign-Off** on COD ceiling/pincode rules & return window/escrow hold duration.  
**Scope:**
1. **Paytm Checkout Browser Redirect & Payment Status Sync:**
   - Upgrade `submitPatronOrder()` (`#view-checkout`) to submit Paytm gateway hosted checkout form / redirect cleanly on `PAYTM` selection, render payment verification callback state (`/checkout/payment-status`), and support retrying failed `PENDING`/`FAILED` payments without duplicating orders.
2. **COD Hardening & Cash Reconciliation:**
   - Separate `OrderPaymentStatus.COD_PENDING_COLLECTION` from `OrderPaymentStatus.PAID` on COD order creation.
   - Delay `SALE_CREDIT` withdrawable escrow release until `DELIVERED` + courier remittance/COD verification (`CodCollectionRecord`), preventing premature payouts on uncollected/RTO parcels.
   - Admin COD Reconciliation panel to mark courier cash remittance or flag shortages.
3. **Real Customer Self-Cancel, Returns, QC & Refund Lifecycle:**
   - Customer pre-dispatch order/sub-order cancellation (`POST /api/v1/customer/orders/:id/cancel`) with instant stock release & counter-ledger/refund entry.
   - Replace `#view-account-returns` dummy UI with real `ReturnRequest` backend + UI (`POST /api/v1/returns`, seller dispute response, Admin/QC outcome, Paytm refund API integration, and ledger `RETURN_DEBIT` counter-entry).
4. **Escrow Holding & GST Invoice Generation:**
   - Separate `Pending Escrow Balance` (`DELIVERED` + return window open) from `Available Withdrawable Balance`, generate downloadable GST invoice PDFs/HTML per sub-order.
**Acceptance Criteria:**
- Customers cannot submit dummy returns; return requests tie to real delivered `OrderItem` records inside eligibility window.
- COD orders cannot trigger withdrawable seller payouts prior to confirmed delivery & collection.
- Online Paytm flow completes initiation -> gateway callback/webhook -> stock commit -> ledger credit end-to-end in staging mode.

---

### PHASE `IMPL-05` — Distributed Scale Infrastructure, Object Storage & Notifications
**Launch Gate:** **ESSENTIAL LAUNCH BLOCKER** *(for multi-instance/production deployment)*  
**Dependencies:** `IMPL-02`, **Owner Vendor Selection** (Redis host, S3/R2 bucket, Email/SMS vendor).  
**Scope:**
1. **Shared Redis Adapter:**
   - Implement `RedisRateLimitStore` (`IRateLimitStore`), distributed `MfaChallengeGuard`, distributed checkout idempotency lock, and short-lived session cache cleanly.
2. **Production Object Storage & Media Pipeline (`S3StorageProvider`):**
   - Implement real S3/R2 upload + short-lived private pre-signed URLs for KYC files cleanly (never public bucket).
   - Add Seller Product Media Upload endpoint (`POST /api/v1/seller/media/upload`) with magic-byte validation, Sharp resizing/WebP conversion, and CDN delivery URLs.
3. **Notification Outbox & Multi-Channel Dispatch (`INotificationProvider`):**
   - Build asynchronous outbox queue (`NotificationEvent`) + Email/SMS adapter (`Resend`/SES/MSG91) with retry backoff for welcome emails, password reset OTP/links, MFA backup codes & recovery, order placed/dispatched/delivered alerts, seller KYC decisions, and payout confirmations.
4. **Production Logging, Observability & Backups:**
   - Structured JSON logging (request ID, latency, error codes, zero PII/secrets), Prometheus/health metrics endpoint (internal auth-protected), and documented PostgreSQL WAL backup + restore automation.
**Acceptance Criteria:**
- Two parallel app instances share rate limits, lockouts, and idempotency keys via Redis cleanly.
- Password reset & MFA recovery work securely via out-of-band time-limited single-use hashed tokens + backup codes.

---

### PHASE `IMPL-06` — 500-Seller Operating System (Bulk Catalog, Logistics & Risk)
**Launch Gate:** **SCALE ESSENTIAL** *(for onboarding ~500 sellers & high order volume)*  
**Dependencies:** `IMPL-03`, `IMPL-04`, `IMPL-05`.  
**Scope:**
1. **Bulk Catalog Upload & Asynchronous Validation:**
   - CSV/XLSX bulk product/variant upload + image ZIP URL ingestion + downloadable error row report (`BulkImportJob`) routing new SKUs cleanly into moderation & HSN tax review.
2. **Logistics & Shipping Aggregator (`ILogisticsProvider`):**
   - Courier integration (Shiprocket / Delhivery etc. via abstraction) supporting live pincode serviceability & COD check on PDP/checkout, automated AWB generation, thermal shipping label download, manifest printing, and webhook status sync (`DISPATCHED -> IN_TRANSIT -> OUT_FOR_DELIVERY -> DELIVERED / RTO`).
3. **Seller Team Access & Compliance:**
   - Seller Staff sub-accounts (`Catalog Manager`, `Dispatch Operator`, `Finance Viewer`) with scoped RBAC, plus Seller SLA Metrics (late dispatch rate, cancellation defect rate, return rate).
4. **Admin Fraud Monitoring & Financial Exports:**
   - Automated high-RTO / abusive return buyer flagging, anomalous seller price-spike detection, and downloadable GSTR-1 / TCS (1% Section 52 GST) / TDS settlement CSV reports.
**Acceptance Criteria:**
- Seller can upload 100+ SKUs via CSV cleanly and generate real AWB shipping labels without manual tracking entry.

---

### PHASE `IMPL-07` — Fashion Commerce & Competitive Discovery Upgrade
**Launch Gate:** **COMPETITIVE PARITY** *(Myntra / Amazon / Flipkart experience)*  
**Dependencies:** `IMPL-02`, `IMPL-05`, `IMPL-06`.  
**Scope:**
1. **Indexed Faceted Search Engine (`ISearchProvider`):**
   - PostgreSQL FTS / Meilisearch / Typesense integration with typo tolerance, Indian textile synonyms (`saree/sari`, `kurti/kurta`), multi-select facets (price buckets, size, color swatches, fabric, weave/craft, delivery SLA, discount %), and query-autocomplete analytics.
2. **Fashion & Artisanal PDP Excellence:**
   - Dynamic category attribute schemas (Blouse piece, Saree length, Weave technique, Region/GI tag).
   - Interactive Size Chart & Measurement Matrix modal + "Model wearing size / fit scale" + garment video reels + Verified Craft Provenance cards.
   - "Complete the Look / Curated Outfit Bundles" + Seller customization options (blouse stitching/fall-pico flags).
3. **Verified Reviews, Ratings & Buyer Q&A:**
   - Post-delivery verified-purchase ratings, buyer fit feedback ("Runs Small/True to Size/Large"), photo reviews with moderation, and product Q&A answered by Seller Atelier.
4. **Coupons, Campaigns & Account Wishlist Sync:**
   - Marketplace & Seller promo engine (`PERCENTAGE`, `FLAT`, `MIN_CART`, category/seller exclusions, per-user usage caps) + Server-persisted Cart & Wishlist sync on login.
**Acceptance Criteria:**
- Search queries execute with sub-100ms facet counts; coupon discounts integrate accurately into server-authoritative `repriceCart` & seller commission sharing rules approved by Owner.

---

### PHASE `IMPL-08` — Marketplace Growth, Analytics, Support & Mobile Readiness
**Launch Gate:** **GROWTH & ECOSYSTEM EXPANSION**  
**Dependencies:** `IMPL-04`, `IMPL-05`, `IMPL-07`.  
**Scope:**
1. **Customer Support Helpdesk & Concierge:** Order-linked ticket system (`SupportTicket`), SLA timers, canned concierge workflows, and escalation to Refunds/Admin.
2. **Seller Analytics & Sponsored Merchandising:** Seller revenue/conversion/view-to-bag dashboards, inventory aging alerts, and opt-in CPC/sponsored collection slots clearly marked `Sponsored` without polluting organic trust.
3. **Loyalty, Referrals & Personalization:** Curated repeat-patron tier perks, referral credits, and browse/purchase collaborative recommendations.
4. **Mobile App API Readiness (`React Native` / `Flutter` ready):** OAuth2/PKCE-ready token flow with rotating refresh tokens (`RefreshToken` table), push notification device tokens (FCM/APNs), and versioned `/api/v1` API stability contracts.

---

## 4. Recommended Execution Sequence (Controlled Sprints)

| Sprint / Milestone | Target Tasks | Primary Focus | Prerequisite Gate |
| :--- | :--- | :--- | :--- |
| **Milestone 1 (Immediate)** | `IMPL-02` + `IMPL-03` Order UI fixes | PostgreSQL + Prisma durability + ACID stock/orders + Customer Order UI parity | Owner PostgreSQL DB provisioned |
| **Milestone 2** | Remaining `IMPL-03` + `IMPL-04` | Seller Onboarding/KYC UI, Admin KYC/Payout UI, real Returns/Refunds, COD collection state, Paytm checkout completion | Owner COD ceiling & Return window sign-off |
| **Milestone 3** | `IMPL-05` | Redis shared rate-limit/session/lock store, S3/R2 KYC + media CDN, Email/SMS notifications + Password Reset / MFA Recovery | Owner Cloud/Vendor approvals |
| **Milestone 4** | `IMPL-06` | Bulk CSV catalog upload, Courier AWB/webhooks, Seller Staff RBAC, Admin GST/TCS exports | Milestone 3 stable in staging |
| **Milestone 5** | `IMPL-07` + `IMPL-08` | Faceted search, Fashion Size Charts/Reviews/Coupons, Seller Analytics, Support Desk, Mobile Refresh Tokens | Live marketplace traffic |
