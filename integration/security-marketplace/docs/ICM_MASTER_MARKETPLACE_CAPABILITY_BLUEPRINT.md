# ICM MADHUBANI — MASTER MARKETPLACE CAPABILITY BLUEPRINT

**Platform Name:** ICM Madhubani (Ishani Collection Mithila)  
**Project Root:** `C:\taecjlicmmadhubani`  
**Branch:** `feat/phase-2-homepage-merchandising`  
**Blueprint Date:** November 12, 2026  
**Baseline Security & Test Status:** Phase 2.4 Storefront + Phase 2.5.1 Security Hardening (`IMPL-01A` through `IMPL-01E`) completed (`13/13` Vitest suites, `100/100` tests passing; `0` npm vulnerabilities).  

---

## 1. Executive Purpose & Target Competitive Standard

ICM Madhubani is transitioning from an in-memory multi-vendor prototype with a premium Phase 2.4 boutique storefront into a **full-scale multi-vendor Indian fashion & artisanal commerce operating ecosystem** (targeting ~500+ curated seller ateliers, national logistics, compliant GST/TCS finance, and multi-channel shopping) comparable in operational rigor to Amazon, Flipkart, and Myntra while preserving an authentic Indian craft, handloom, and couture identity.

> **Strict Definition of Done:** A capability is NOT complete merely because an HTML view, button, dashboard card, type definition, or stub route exists. A capability reaches **`Implemented and verified`** only when frontend workflow, backend authorization & APIs, persistent database schema, validation, failure/retry behavior, audit logging, and automated tests all work end-to-end.

---

## 2. Complete Repository Capability Inventory

Classification taxonomy:
- **`Implemented and verified`**: End-to-end code + automated tests verified in current repository.
- **`Implemented but incomplete`**: Working backend OR partial UI exists, but missing full workflow/screens/wiring or persistence.
- **`Implemented but defective`**: Implemented in code with confirmed bugs or schema/field mismatches between frontend and backend.
- **`Missing`**: Not present in frontend, backend, or schema.
- **`Placeholder or simulated`**: Static mock options, `alert()` stubs, or unintegrated adapter slots.
- **`Requires external integration`**: Requires live third-party APIs/infrastructure (payment, logistics, email/SMS, object storage, AV scanning).
- **`Requires owner decision`**: Requires commercial, policy, or paid-vendor sign-off before building/activating.

### 2.1 Customer Platform Capability Inventory

| Capability Domain | Current Status | Codebase Reality & Observed Gaps |
| :--- | :--- | :--- |
| **Customer Registration, Login & Logout** | `Implemented and verified` *(In-Memory)* | Auth gates in `public/index.html` (`#customer-auth-gate`), `public/app.js`, `/api/v1/auth/customer/*`, rate limits (`IMPL-01C`), session revocation (`/logout`). Resets on restart until `IMPL-02` PostgreSQL. |
| **Password Reset & Account Recovery** | `Missing` | No `/forgot-password`, OTP/token reset, or recovery code flows. Blocked on persistent DB + transactional email infra. |
| **Customer Profile & Saved Addresses** | `Implemented but incomplete` | `GET/PUT /api/v1/customer/profile` validates & saves `phone`; lacks saved multi-address book CRUD (`Address` model missing), GST billing preferences, and frontend profile edit form. |
| **Homepage Merchandising & Navigation** | `Implemented and verified` | Phase 2.4 multi-section storefront (`#view-home`), megamenu, discovery tabs, responsive layouts (`28/28` overflow checks clean). Dynamic banners/campaigns partially config-driven. |
| **Product Discovery, Filters & Search** | `Implemented but incomplete` | `#view-shop` and `#view-search` query `/api/v1/products` with substring `.includes()` filtering (`q`, `categoryId`, `occasion`, `fabric`, `minPrice`, `maxPrice`, `sort`). Lacks pagination (`page`/`limit`), faceted counts, typo tolerance, color/size filtering, and product comparison (`Missing`). |
| **Product Detail Page (PDP) & Variants** | `Implemented and verified` | `#view-product-detail` + Quick View render variant swatches, sizes, live stock gating, pricing, and craft metadata (`fabricMaterial`, `occasion`, `fit`, `careInstructions`). Lacks size chart modal, garment measurements, zoom video, and customization inputs (`Missing`). |
| **Wishlist & Recently Viewed** | `Implemented but incomplete` | Stored exclusively in browser `localStorage` (`icm_wishlist`); not synced to authenticated account across devices (`Missing` backend API/DB). |
| **Shopping Bag & Authoritative Repricing** | `Implemented and verified` *(Client Storage + Server Calc)* | `#view-cart` uses `localStorage` (`icm_cart`) + `POST /api/v1/cart/reprice` (canonical DB price, stock check, GST calculation, shipping threshold `₹2,999`/`₹250`, seller-managed shipping). No server-side saved cart (`Missing`). |
| **Coupons, Promotions & Bank Offers** | `Missing` | `discountConfig` field exists on `ProductRecord` (`types/marketplace.ts`) without pricing engine application; zero coupon code validation, promo rules, or checkout promo UI. |
| **Checkout Flow (COD & Paytm Online)** | `Implemented but incomplete` | `#view-checkout` + `POST /api/v1/checkout/create-order` splits multi-seller sub-orders, reserves stock, supports `Idempotency-Key`. **Gap:** Selecting `PAYTM` calls `paytmProvider.initiatePayment()` and returns checksum params, but frontend `submitPatronOrder()` immediately displays Order Success instead of redirecting to Paytm Hosted Checkout page; COD needs separate `OrderPaymentStatus` (`COD_PENDING_COLLECTION` vs immediate `PAID` in `app.ts:1168`) and pin-code COD eligibility checks (`Requires owner decision`). |
| **Order History & Package Tracking** | `Implemented but defective` | Backend `/api/v1/customer/orders*` works with strict ownership checks. **Frontend Defect:** `public/app.js:2726,2790-2804` reads wrong property names (`ord.grandTotal` instead of `ord.totalAmount`; `so.fulfilmentStatus` instead of `so.status`; `i.title`/`i.sizeName` instead of `i.productName`/`i.size`). Tracking shows static text only; zero live courier webhooks. |
| **Cancellations, Returns & Refunds** | `Placeholder or simulated` *(Customer)* / `Implemented` *(Seller Cancel API)* | `#view-account-returns` (`app.js:2840-2861`) populates dummy options and runs `alert(...)` with no backend API. Customer self-cancel (`Order -> CANCELLED`), return request eligibility window, QC workflow, and Paytm refund initiation (`Missing`). |
| **Reviews, Ratings & Product Q&A** | `Missing` | Verified-purchase reviews, moderation, helpfulness voting, buyer photos, and artisan Q&A do not exist. |
| **Customer Support & Complaints** | `Missing` | No ticketing, order-linked issue reporting, SLA escalation, or concierge chat. |
| **Notifications & Preferences** | `Missing` | Consent fields exist in `mass-assignment.guard.ts` (`receiveTransactionalSms`, `receiveEmailAlerts`) but zero persistence or notification dispatch exists. |
| **Loyalty, Rewards & Personalization** | `Missing` | No points/tiers, referral credits, outfit bundling ("Complete the Look"), or personalized recommendation engine. |

### 2.2 Seller & Artisan Platform Capability Inventory

| Capability Domain | Current Status | Codebase Reality & Observed Gaps |
| :--- | :--- | :--- |
| **Seller Authentication** | `Implemented and verified` | Dedicated `#seller-auth-gate` + `POST /api/v1/auth/seller/login` + rate limits + logout (`IMPL-01A/01C`). |
| **Seller Onboarding & KYC Upload** | `Implemented but incomplete` | Backend `POST /api/v1/seller/onboard`, `GET /api/v1/seller/profile`, `POST /api/v1/seller/documents/upload`, `GET /api/v1/seller/documents*` (`IMPL-01D`) verified via API tests. **Frontend Missing:** `#view-seller` has no onboarding/KYC upload wizard or document status UI for applicants. |
| **Seller Storefront & Public Directory** | `Implemented and verified` | `/brands` (`GET /api/v1/sellers`) and `/seller/:id` (`GET /api/v1/sellers/:id`) showcase approved guild profiles and active catalog. Missing rich artisan story, banner customization, GI-tag badges, and seller ratings. |
| **Product Creation, Variants & Tax Proposal** | `Implemented but incomplete` | `POST/PUT /api/v1/seller/products` + `PATCH /status` enforce HSN/GST tax proposals, category allowlist, and tax invalidation on material edits. **UI Gap:** `#seller-add-product-form` covers core creation cleanly, but lacks multi-variant color/size builder, edit-product UI, and custom shipping controls. |
| **Bulk Catalog Upload (CSV/XLSX/ZIP)** | `Missing` | Only single-product modal form and JSON API exist. Critical blocker for scaling to 500 sellers. |
| **Inventory & Stock Sync** | `Implemented but incomplete` | `PATCH /api/v1/seller/variants/:id/stock` + `loadSellerInventory()` table + `promptUpdateStock()` exist cleanly; lacks low-stock alerts, stock ledger (`InventoryMovement`), batch updates, and UI validation modal (currently uses `window.prompt`). |
| **Order Acceptance, Fulfilment & Cancel** | `Implemented but defective` *(Previously; UI Fixed in IMPL-01E)* / `Incomplete` | Backend `/api/v1/seller/orders`, `PUT .../fulfill`, and `POST .../sub-orders/:id/cancel` enforce monotonic state transitions & server-side ownership (`IMPL-01E`). Frontend lacks sub-order reject/cancel action buttons, packing slips/shipping labels, and step-by-step tracking updates (`PROCESSING -> DISPATCHED -> IN_TRANSIT -> DELIVERED`). |
| **Returns & Seller Disputes UI** | `Missing` | No seller RTO receipt confirmation, return QC dispute submission, or deduction dispute resolution workflow. |
| **Seller Settlements & Ledger** | `Implemented but incomplete` | Backend records double-entry `SALE_CREDIT`, `RETURN_DEBIT`, `PAYOUT_DISBURSEMENT`, exposes `GET /api/v1/seller/settlements` and `#seller-tab-settlements` UI. **Gaps:** Missing GST invoice/TCS credit notes, payout bank-account KYC verification UI, and automated payout batch scheduling. |
| **Seller Analytics, Ads, Staff RBAC & Compliance** | `Missing` | No conversion/revenue charts, sponsored listing campaigns, multi-staff sub-accounts (`Catalog Manager`, `Dispatch Clerk`), or SLA/defect scorecard. |

### 2.3 Admin & Marketplace Operations Capability Inventory

| Capability Domain | Current Status | Codebase Reality & Observed Gaps |
| :--- | :--- | :--- |
| **Admin Authentication & Governance Access** | `Implemented and verified` | `#admin-auth-gate` + `POST /api/v1/auth/admin/login` with strict RFC 6238 TOTP MFA (`enc:v1:...`), replay lock, brute-force lock, and `RbacGuard.assertSuperAdmin`. Granular roles `CATALOG_MODERATOR` & `FINANCE_OPERATOR` exist in enum but have no dedicated scoped routes/portals yet (`Incomplete`). |
| **Seller Verification & KYC Review** | `Implemented but incomplete` | Backend `GET /api/v1/admin/sellers`, `GET /api/v1/admin/sellers/:id/documents`, `POST /api/v1/admin/sellers/:id/decision` verified. **Frontend Gap:** `#admin-tab-sellers` only renders store names/status with static `"Curated Guild"` text — zero KYC viewer modal or Approve/Reject/Request-Info buttons. |
| **Product Moderation Queue** | `Implemented and verified` | Backend + `#admin-tab-moderation` allow reviewing and approving/rejecting submitted products cleanly. |
| **Catalog & Taxonomy Management** | `Implemented and verified` | Backend + `#admin-tab-categories` support category creation, editing, display order, homepage toggle, and activation/deactivation. Lacks category attribute schemas (e.g. Blouse Piece, Weave Type per category). |
| **Tax Proposal & Statutory Policy Control** | `Implemented but incomplete` | Backend `/api/v1/admin/tax/*` & `/api/v1/admin/tax/policy` work and enforce GST slab compliance. `#admin-tab-tax` UI approves/rejects product tax proposals, **but** platform policy editing UI (`GST/commission/shipping thresholds`) and payout disbursement UI (`POST /api/v1/admin/settlements/:sellerId/payout`) are absent in frontend. |
| **Order, COD & Returns Operations Console** | `Missing` *(Frontend)* / `Partial` *(Backend)* | Admin has no consolidated Order Monitoring screen, COD cash-collection verification panel, RTO/Return Dispute arbitrator, or manual refund panel. |
| **Customer Directory, Fraud/Abuse, Campaigns, Support Ops & Reconciliation Reports** | `Missing` | No Admin screens/APIs for customer account suspension, velocity/RTO fraud scoring, marketplace promo campaigns, support SLA queues, or GST/TCS settlement CSV exports. |
| **Integrations Control Center** | `Implemented but incomplete` | `#admin-tab-integrations` + `IntegrationManager` encrypts secrets (`AES-256-GCM`) and supports Paytm config/test/switch cleanly. Razorpay, Stripe, Shiprocket, and Resend are `Placeholder or simulated` (`NOT_INTEGRATED`). |
| **Audit Logs & Diagnostics** | `Implemented and verified` *(Backend/Basic UI)* | Redacted audit log query API + UI table + `/api/v1/health` + `/api/v1/ready` verified. Lacks CSV export, date-range filtering, and external SIEM/log aggregation. |

### 2.4 Fashion & Artisanal Commerce Specificity Assessment

- **Existing Craft Foundation:** `ProductRecord` models `fabricMaterial`, `occasion`, `fit`, `careInstructions`, `brandClaim` (GI/guild claim), `styleTags`, `audience` (`WOMEN`, `MEN`, `KIDS`, `UNISEX`), and seller store links.
- **Missing Fashion-Specialist Models & UX:**
  - Structured garment attributes by category (Saree length & blouse piece inclusion, Kurti sleeve/neckline, Lehenga embroidery/craft technique e.g., Madhubani hand-painting vs Kadhwa Banarasi).
  - Unit size charts (chest/waist/hip/length in inches & cm + fit predictor) and model measurements.
  - High-res zoom gallery + short drape video / artisan making-of reel.
  - Lookbook / "Shop the Complete Outfit" pairing & customization requests (blouse stitching, fall/pico finishing with non-returnable policy disclosure).
  - Regional Artisan Discovery index (Madhubani, Bhagalpur, Varanasi, Jaipur, Kutch clusters with verified Craft Authenticity provenance badges backed by `brandAuthorizationDocKey`).

### 2.5 Infrastructure & Integration Inventory

| Component | Current Implementation | Gap vs. Production Scale (~500 Sellers) |
| :--- | :--- | :--- |
| **Primary Database** | In-memory `FoundationRepository` (`Map`/`Array`); partial `prisma/schema.prisma` (6 of 16+ models, `@prisma/client` not installed). | **Deployment Blocker:** Zero durability across restarts; zero ACID multi-row transactions; zero concurrency row locking. Tracked for `IMPL-02`. |
| **Search & Filtering** | Linear in-memory `.includes()` filter in `listApprovedProducts()`. | Fails under 50,000+ SKUs; lacks faceted aggregation, synonyms ("kurta"/"kurti", "saree"/"sari"), typo tolerance, and relevance ranking. |
| **Inventory Consistency** | In-memory atomic loop with rollback compensation (`IMPL-01E`). | Needs PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) / conditional atomic `UPDATE ... WHERE availableStock >= qty`, cart reservation expiry TTL workers, and `InventoryMovement` audit ledger. |
| **Payments** | Paytm checksum/callback/webhook implementation (`IntegrationManager` encrypted config). | Frontend checkout redirect loop incomplete; refund API adapter not built; Razorpay/Stripe unimplemented (`Requires owner decision` & gateway credentials). |
| **Shipping & Logistics** | Seller-entered carrier + tracking string; shipping fee policy engine. | No live AWB generation, courier rate calculator, serviceability/pincode COD check, label PDF, or webhook tracking sync (`Requires external integration`). |
| **Notifications** | None (`Resend` placeholder card only). | Needs outbox queue + email/SMS/WhatsApp adapter for OTPs, order confirmations, dispatch alerts, KYC status, and payouts (`Requires external integration`). |
| **Media & Private Storage** | `LocalProtectedStorageProvider` (`storage/private/kyc`) hardened in `IMPL-01D`; `S3StorageProvider` stub. | Local disk does not scale horizontally across containers; product images rely on static files/external Unsplash URLs with no S3 upload, WebP compression, or CDN (`Requires external integration`). |
| **Rate Limit & Cache Store** | Single-instance `InMemoryRateLimitStore` + `MfaChallengeGuard` + in-memory `checkoutIdempotencyCache`. | Must move to shared Redis/PostgreSQL store for multi-instance production deployments. |
| **Observability & Backups** | `X-Request-Id`, `console.*`, `AuditLogger`, `/health`, `/ready`. | Needs structured JSON logs (Pino/Winston), Prometheus/OpenTelemetry metrics, error alerting, and automated encrypted DB WAL backups + PITR restore drills. |

---

## 3. End-to-End Workflow Specifications

*(Strict Section 6 compliance across Customer, Seller, Admin & Marketplace Infrastructure)*

```mermaid
flowchart LR
  C["Customer"] -->|Discover & Cart Reprice| CAT["Catalog + Tax Engine"]
  C -->|Create Order + Idempotency| ORD["Multi-Seller Order Split"]
  ORD -->|ONLINE_PAYTM| PG["Paytm Gateway -> Callback/Webhook"]
  ORD -->|COD Order| COD["COD Verification & Courier Handover"]
  PG & COD --> SUB["Seller Sub-Order Lifecycle\nPLACED -> PROCESSING -> DISPATCHED -> IN_TRANSIT -> DELIVERED"]
  SUB -->|Delivery Verified| LED["88% Seller Settlement Escrow & Payouts"]
  SUB -->|Pre-Dispatch Cancel / 7-Day Return QC| RET["Inventory Restore / Refund & RETURN_DEBIT"]
  ADM["Super Admin"] -->|Approve Sellers & KYC + Catalog + HSN/GST + Payouts| GOV["Governance & Audit Trail"]
```

### Workflow 1: Customer Registration, Auth, Profile & Recovery
- **Entry Points:** `/account`, `#checkout-auth-banner` -> `POST /api/v1/auth/customer/register`, `customer/login`, `logout`, `GET/PUT /api/v1/customer/profile`, `/customer/addresses` *(target)*.
- **Permissions:** Public rate-limited auth routes; `CUSTOMER` role + self ownership (`req.user.userId`) on profile/addresses.
- **Validation & Business Rules:** Password complexity (min 8 chars, mixed case/digits via `PasswordService`), email normalization, reject privileged/MFA accounts on `/customer/login` (`ROLE_LOGIN_RESTRICTED`), mass-assignment strict Zod schemas (`MassAssignmentGuard`), rate limits (`5 / 15m` account+IP; `10 / 60s` IP).
- **Success / Failure / Retry:** `201/200` issues 15m HS256 JWT + stateful session (`SessionManager`); `401` uniform credential error (zero account enumeration); `429` with `Retry-After`; client retries after `Retry-After`.
- **Notifications & Audit:** *(Target)* Welcome email & login alert on new device; currently logs `LOGIN_FAILED` / `AUTH_RATE_LIMIT_EXCEEDED` with pseudonymized IP and redacted secrets.
- **Dependencies:** Persistent `User`, `Session`, `Address` tables (`IMPL-02`); email/SMS OTP infra for password reset (blocked until email provider approved).

### Workflow 2: Discovery, Fashion Filtering, PDP & Cart Repricing
- **Entry Points:** `/`, `/shop`, `/product/:slug`, `/brands`, `/seller/:id`, `/search`, `/cart` -> `GET /api/v1/categories`, `/products*`, `/sellers*`, `POST /api/v1/cart/reprice`.
- **Permissions:** Public read (`sanitizePublicProduct` strips `costPrice`, private margins, and unapproved/out-of-stock SKUs).
- **Validation & Business Rules:** Products must pass `ProductModerationStatus.APPROVED`, `isActive: true`, active Category, `availableStock > 0`, and approved effective `ApprovedTaxConfig` (`effectiveFrom <= now <= effectiveTo`) before checkout. Cart requires integer `quantity` (`1..20`), max 50 items, server-canonical pricing, and shipping formula (`₹0 >= ₹2,999`, else `₹250`, plus seller-managed shipping).
- **Success / Failure / Retry:** Returns itemized `RepricedCart` with explicit `validationErrors`; expired/out-of-stock SKUs disable checkout CTA cleanly; safe idempotent GET/POST retries.
- **Analytics & Tests:** Track search zero-result queries, PDP views, add-to-bag conversion; covered by `tests/plp-pdp-experience.test.ts` and `tests/commercial-governance-hardening.test.ts`.

### Workflow 3: Multi-Vendor Checkout, Payment Lifecycle (COD & Paytm)
- **Entry Points:** `/checkout` -> `POST /api/v1/checkout/create-order`, `POST /api/v1/payments/paytm/initiate`, `POST /api/v1/payments/paytm/callback`, `POST /api/v1/payments/paytm/webhook`, `GET /api/v1/payments/status/:orderReference`.
- **Permissions:** Authenticated `CUSTOMER` (or allowed buyer roles) + `Idempotency-Key` header deduplication + `OwnershipGuard.assertCustomerOwnership`. Webhook/callback authenticated via `PaytmChecksum.verifySignature`.
- **Database Models *(Target)*:** `CustomerOrder`, `FulfilmentSubOrder`, `OrderItem`, `PaymentTransaction`, `WebhookEventAudit`, `InventoryMovement`, `CodVerificationRecord`.
- **Business Rules & Validation:** Validated shipping address; atomic stock deduction/reservation; order split per seller into sub-orders calculating commission (`12%`) and GST per approved HSN; **Target COD Fix:** COD orders enter `COD_PENDING_COLLECTION` (do NOT credit withdrawable balance until `DELIVERED` & courier COD remittance settled — requires owner policy sign-off on COD threshold & OTP/pincode rules).
- **Success / Failure / Retry:** Safe `Idempotency-Key` retries return cached order without double deduction; Paytm gateway failures release reserved inventory (`failOrderPayment`); payment confirmation commits reserved stock idempotently (`confirmOrderPayment`).
- **Notifications, Audit & Tests:** Audit events `ORDER_CREATED`, `PAYMENT_TRANSACTION_VERIFIED/FAILED`; target email/SMS order confirmation; covered by `tests/paytm-payment-gateway.test.ts`, `tests/marketplace-lifecycle.test.ts`, `tests/production-security-audit-impl01e.test.ts`.

### Workflow 4: Order Fulfilment, Tracking, Cancellations & Returns
- **Entry Points:** `/account/orders/:id`, `/account/returns`, `/seller/orders` -> `GET /api/v1/customer/orders*`, `GET /api/v1/seller/orders`, `PUT /api/v1/seller/orders/:id/fulfill`, `POST /api/v1/seller/sub-orders/:id/cancel`, *(Target)* `/api/v1/returns*`, `/api/v1/customer/orders/:id/cancel`.
- **Permissions:** Customer owns parent order; Approved Seller owns sub-order via server-resolved `SellerProfile.id`; Super Admin has dispute/override access.
- **Business Rules & State Machine:** Monotonic transitions (`PLACED -> PROCESSING -> DISPATCHED -> IN_TRANSIT -> DELIVERED`); terminal states cannot roll back. Cancellation restores inventory and writes counter-`RETURN_DEBIT` only if `SALE_CREDIT` existed. Returns require eligibility window (e.g., 7 days post-delivery, excluding altered custom items), seller/QC verification, and partial/full refund dispatch.
- **Dependencies:** Logistics webhook adapter (Shiprocket/Delhivery etc., awaiting owner choice) & Paytm refund API.

### Workflow 5: Seller Onboarding, KYC Security & Catalog Governance
- **Entry Points:** `/seller/*` -> `POST /api/v1/seller/onboard`, `POST /api/v1/seller/documents/upload`, `GET /api/v1/seller/documents*`, `GET /api/v1/admin/sellers/:id/documents`, `POST /api/v1/admin/sellers/:id/decision`, `POST /api/v1/seller/products`, `POST /api/v1/admin/products/:id/moderation`, `POST /api/v1/admin/tax/products/:id/decision`.
- **Permissions:** `SELLER_APPLICANT` may onboard & upload/view own KYC only (`403` on product/order/settlement routes); `APPROVED_SELLER` manages own catalog/orders; `SUPER_ADMIN` approves KYC, products, and HSN/GST tax configs.
- **Validation & Security:** GSTIN/PAN regex, max 5MB KYC file, binary magic-byte sniffing (`%PDF`, JPEG, PNG, WEBP), MIME-derived extensions, private non-public storage + symlink/traversal blocks, authenticated streaming (`attachment`, `nosniff`, `CSP: sandbox`), plus mandatory re-moderation/tax invalidation if seller changes `title`, `categoryId`, `fabricMaterial`, `proposedHsn`, or variant price (`repo.updateProduct`).
- **Audit & Tests:** `SELLER_DOCUMENT_UPLOADED`, `KYC_DOCUMENT_DOWNLOAD_SUCCESS/DENIED`, `SELLER_VERIFICATION_DECISION`, `PRODUCT_MODERATION_DECISION`, `TAX_VERIFICATION_DECISION`; covered across `tests/kyc-private-storage-impl01d.test.ts` and `tests/seller-pricing-tax-workflow.test.ts`.

### Workflow 6: Seller Settlements, Payouts, Moderation & Platform Ops
- **Entry Points:** `/seller/settlements`, `/admin/*` -> `GET /api/v1/seller/settlements`, `POST /api/v1/admin/settlements/:sellerId/payout`, `GET /api/v1/admin/audit-logs`, `/api/v1/admin/integrations*`, `/api/v1/admin/tax/policy`.
- **Permissions:** Approved Seller sees own ledger & balance only; `SUPER_ADMIN` (`MFA + MfaChallengeGuard + IP limiter`) manages payouts, policies, categories, and encrypted integration credentials.
- **Business Rules & Validation:** Immutable ledger append entries; payouts cannot exceed `getSellerBalance(sellerId)`; integration secrets encrypted AES-256-GCM at rest (`INTEGRATIONS_MASTER_KEY`) and never returned plaintext.
- **Remaining Operational Dependencies:** Automated escrow maturity hold window (e.g., `deliveredAt + 7d` return period before withdrawable release), statutory TDS/TCS deductions, and GST/ledger export require DB persistence (`IMPL-02`) and owner finance sign-off.

---

## 4. Architectural, Scalability, Performance & Security Limitations

1. **Volatile In-Memory Repository (`FoundationRepository`):** Critical single-point failure — server restart erases users, orders, stock, and ledgers; blocks horizontal scaling completely.
2. **In-Memory Security State (`InMemoryRateLimitStore`, `MfaChallengeGuard`, `checkoutIdempotencyCache`):** Not shared across multiple app processes/containers.
3. **Monolithic Route File (`src/server/app.ts` ~2,660+ lines) & Monolithic Frontend JS (`public/app.js` ~4,850+ lines):** High maintenance/regression risk; no bundler, tree-shaking, or route-based code splitting; frontend vanilla state synchronization bugs (seen in order detail/returns mismatches).
4. **Synchronous Filesystem & Unpaginated API Lists:** `/api/v1/products`, `/api/v1/seller/products`, `/api/v1/admin/sellers`, `/api/v1/customer/orders` return full unpaginated arrays — unsustainable for 500 sellers & 50,000+ SKUs.
5. **External Service Gaps:** No transactional email/SMS worker (blocking password reset, OTPs, order notifications), no distributed object storage upload/CDN (local KYC files + external/static image paths), and no live courier integration.

---

## 5. Marketplace Benchmark Comparison (Amazon / Flipkart / Myntra vs. ICM Madhubani)

| Capability Area | Amazon / Flipkart / Myntra Standard | ICM Madhubani Current State | Strategic Target for Competing at 500+ Sellers |
| :--- | :--- | :--- | :--- |
| **Product Discovery & Search** | Sub-100ms typo-tolerant faceted search, color/size/price/discount/brand facets, visual search, personalization | Substring match in memory over seeded catalog | Indexed full-text/faceted search engine + paginated `/products` + multi-dimensional fashion filters (weave, craft, price, size, delivery SLA) |
| **Fashion Merchandising** | Size guides, fit feedback, 4–8 studio angles + video, Shop-the-Look, GI/brand authenticity stores | Strong Phase 2.4 editorial UI + basic attributes (`fabricMaterial`, `occasion`, `fit`, `careInstructions`) | Dynamic size measurement tables, verified Artisan Provenance badges, Lookbook cross-sell, video reels |
| **Checkout & Payments** | Saved addresses, coupons/bank offers, COD OTP/risk scoring, seamless UPI/Gateway redirect + auto-webhook reconciliation | Multi-seller splitting, server pricing, Paytm HMAC backend (incomplete UI redirect), naive COD `PAID` status | Saved address book, promo engine, hardened COD eligibility + escrow collection state, complete gateway checkout + refund APIs |
| **Returns, Cancellations & Support** | Self-serve cancel/return/exchange with reverse pickup AWB, QC verification, automated refund & ticketing SLA | Placeholder UI alert in `#view-account-returns`; only seller pre-dispatch cancel API exists | Database-backed Return/Exchange/QC engine, customer self-cancel pre-dispatch, reverse logistics webhooks, concierge ticket desk |
| **Seller Operating System** | Self-serve KYC portal, CSV bulk listing, warehouse SLA metrics, automated GST/TCS settlement invoices, seller ads | Strong backend rules/tax gate; minimal onboarding/KYC UI, single-item creation only | Complete Seller OS: KYC wizard, CSV bulk upload, step-by-step dispatch/labels, return dispute portal, GST/settlement dashboards, staff RBAC |
| **Admin Governance** | Granular RBAC (Ops, Finance, Catalog), bulk moderation, COD cash reconciliation, fraud engine, BI | Super Admin monolith (other roles in enum only); strong integrations/audit/tax backend | Full Operations Control Centre: granular role portals, Seller KYC viewer, COD & payout batch manager, fraud alerts, financial exports |

---

## 6. Prioritized Launch Essentials vs. Competitive Enhancements

### Essential Launch Gate (Must-Have Before Accepting Real Customers & ~500 Sellers)
1. **Persistent PostgreSQL + Prisma (`IMPL-02`):** Complete relational schema, migrations, ACID checkout/stock/ledger transactions.
2. **Shared Infrastructure Adapters:** Redis (distributed rate limits, sessions, idempotency) + Private S3/R2 object storage (`S3StorageProvider` live implementation).
3. **Frontend/Backend Contract Alignment & Core E2E Completeness:** Fix Customer Order List/Detail field mismatches, complete Paytm hosted redirect flow, harden COD status separation (`COD_PENDING_COLLECTION`), build Seller Onboarding/KYC Upload UI + Admin Seller KYC Review UI + Admin Payout/Tax Policy UI, and add pagination to all list endpoints.
4. **Cancellations, Returns & Refund Lifecycle:** Customer pre-dispatch cancel, real Return Request/Approval/QC/Refund backend & UI (`#view-account-returns`), and return-window escrow hold on settlements.
5. **Transactional Notifications & Account Recovery:** Provider-abstracted Email/SMS worker for password reset, order status alerts, KYC decisions, and COD OTP verification.
6. **Observability, Backups & Container CI/CD:** Structured JSON logging, automated DB backup/restore policy, health/readiness probes.

### Competitive Growth & Scale Enhancements (Post-Launch Phases)
- Bulk CSV/XLSX catalog import & image ZIP ingestion (`50 -> 500 sellers`).
- Typo-tolerant faceted search engine (Meilisearch/Typesense/OpenSearch) & image CDN optimization.
- Live multi-courier aggregator integration (AWB labels, pincode serviceability, webhook tracking, RTO automation).
- Fashion-specialist PDP upgrades (size charts, model specs, drape videos, "Shop the Look", customization requests).
- Verified Reviews, Ratings, Customer Support Helpdesk & Seller Staff Sub-Accounts.
- Coupons/Campaigns, Loyalty Rewards, Seller Analytics, Sponsored Placements & Mobile App API readiness (OAuth2/refresh tokens).

---

## 7. Governance Decisions & External Approvals Required

The following decisions MUST be made explicitly by the Platform Owner before implementing corresponding modules (zero assumptions made in code):
1. **Paid Infrastructure Vendors:** PostgreSQL host, Redis host, S3/R2 bucket provider, Search engine host, and Image CDN.
2. **Payment & Refund Policy:** Final selection of active gateway(s) (Paytm live MID/Key vs Razorpay/Stripe) and automated refund SLA.
3. **COD Risk Policy:** Max COD order value ceiling, non-serviceable/high-RTO pincodes, optional COD convenience fee, and OTP confirmation rule.
4. **Logistics Partner:** Courier aggregator (e.g., Shiprocket/Delhivery) vs seller self-ship SLA windows.
5. **Escrow, Return Window & Commission Rules:** Exact return window (e.g. 7 days), settlement hold duration (`deliveredAt + X days`), custom-tailored non-returnable categories, TCS/TDS withholding workflow, and non-`12%` category commission tiers if any.
6. **Notification Provider:** Transactional email (Resend/SES/Postmark) and SMS/WhatsApp OTP vendor.
