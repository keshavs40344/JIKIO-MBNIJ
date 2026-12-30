# ICM Madhubani — Phase 2.5.1 (Task 02): Architecture, Persistence, Checkout, COD & Security Gap Audit

**Project Root:** `C:\taecjlicmmadhubani`  
**Branch:** `feat/phase-2-homepage-merchandising`  
**Audit Date:** November 11, 2026  
**Scope:** Strictly read-only architecture, persistence, checkout, COD accounting, financial policy, returns/refunds, authentication/security, and external integrations gap audit based on Task 01 findings. Zero code, schema, dependency, or policy modifications performed.

---

## 1. Persistence Architecture Map (Audit A)

### Current Runtime Storage Behaviour
- **In-Memory Store:** [`FoundationRepository`](file:///c:/taecjlicmmadhubani/src/database/repository.ts#L46-L72) holds all operational domain entities inside 12 ES6 `Map`/`Array` properties initialized on boot (`seedInitialCategories()`, `seedCuratedProducts()`, and `seedDemoUsers()` via [`src/index.ts`](file:///c:/taecjlicmmadhubani/src/index.ts#L5-L6)).
- **Data Reset Risk:** **All** users, active sessions, seller onboarding applications, KYC document metadata, products created via portal, inventory stock updates, customer orders, sub-orders, payment transaction logs, settlement ledgers, and security audit events are **lost completely on every server restart or crash**.
- **Existing Disk Persistence Exceptions:**
  1. [`IntegrationManager`](file:///c:/taecjlicmmadhubani/src/integrations/integration-manager.ts#L73-L75) persists AES-256-GCM encrypted configs, secrets, audit history, and logs to `storage/private/integrations-config.enc.json`.
  2. [`LocalProtectedStorageProvider`](file:///c:/taecjlicmmadhubani/src/storage/storage.service.ts#L31-L49) writes KYC document binaries to `storage/private/kyc`.
- **Prisma Gap:** [`prisma/schema.prisma`](file:///c:/taecjlicmmadhubani/prisma/schema.prisma) declares a PostgreSQL provider with only 6 models (`User`, `Session`, `MfaFactor`, `SellerProfile`, `SellerDocument`, `SecurityAuditEvent`). Neither `prisma` nor `@prisma/client` is installed in [`package.json`](file:///c:/taecjlicmmadhubani/package.json), and no `prisma/migrations/` directory exists.

### Complete Collection → Persistent Database Model Mapping
*(Design proposal only — not implemented)*

| Existing In-Memory Collection (`FoundationRepository`) | Resets on Restart? | Proposed Persistent PostgreSQL / Prisma Model | Key Relationships | Required Constraints, Indexes & Concurrency Rules |
| :--- | :---: | :--- | :--- | :--- |
| `users` (`Map<string, UserRecord>`) | Yes | `User` *(Exists in Prisma L40)* | `1:N Session`, `1:N MfaFactor`, `1:1 SellerProfile`, `1:N CustomerOrder`, `1:N SecurityAuditEvent` | `UNIQUE(email)`, `UNIQUE(phone)`, `CHECK (role IN UserRole)`, `INDEX(email, role)` |
| `sessions` (`Map<string, SessionRecord>`) | Yes | `Session` *(Exists in Prisma L60)* | `N:1 User` | `UNIQUE(tokenHash)`, `INDEX(userId)`, `INDEX(expiresAt)` |
| *(Embedded on `UserRecord.mfaSecret`)* | Yes | `MfaFactor` *(Exists in Prisma L75)* | `N:1 User` | Encrypted secret storage (`secretEncrypted`), `INDEX(userId)` |
| `sellerProfiles` (`Map<string, SellerProfileRecord>`) | Yes | `SellerProfile` *(Exists in Prisma L87)* | `1:1 User`, `1:N SellerDocument`, `1:N Product`, `1:N FulfilmentSubOrder`, `1:N SettlementLedger` | `UNIQUE(userId)`, `UNIQUE(storeName)`, `UNIQUE(businessGstin)`, `INDEX(verificationStatus)` |
| `sellerDocuments` (`Map<string, SellerDocumentRecord>`) | Yes | `SellerDocument` *(Exists in Prisma L107)* | `N:1 SellerProfile` | `UNIQUE(privateStorageKey)`, `INDEX(sellerId)` |
| `auditEvents` (`SecurityAuditEventRecord[]`) | Yes | `SecurityAuditEvent` *(Exists in Prisma L125)* | `N:1 User (actorId, nullable)` | Append-only (revoke `UPDATE`/`DELETE` at DB role level), `INDEX(actorId, action, createdAt)` |
| `categories` (`Map<string, CategoryRecord>`) | Yes | `Category` & `Subcategory` *(Missing)* | `1:N Subcategory`, `1:N Product` | `UNIQUE(Category.slug)`, `UNIQUE(Subcategory.categoryId, Subcategory.slug)`, `INDEX(isActive, displayOrder)` |
| `products` (`Map<string, ProductRecord>`) | Yes | `Product` & `ProductTaxConfig` *(Missing)* | `N:1 SellerProfile`, `N:1 Category`, `1:N ProductVariant`, `1:N ProductTaxConfig` | `UNIQUE(slug)`, `INDEX(sellerId, moderationStatus, isActive)`, HSN format constraint |
| `variants` (`Map<string, ProductVariantRecord>`) | Yes | `ProductVariant` & `InventoryMovement` *(Missing)* | `N:1 Product`, `1:N OrderItem`, `1:N InventoryMovement` | `UNIQUE(sku)`, `CHECK(availableStock >= 0)`, `CHECK(reservedStock >= 0)`, row-level locking (`SELECT ... FOR UPDATE`) / atomic decrement `WHERE availableStock >= qty` |
| `orders` (`Map<string, CustomerOrderRecord>`) | Yes | `CustomerOrder` *(Missing)* | `N:1 User (customerId)`, `1:N FulfilmentSubOrder`, `1:N PaymentTransaction` | `UNIQUE(orderNumber)`, **`paymentMethod` enum (`COD` / `PAYTM`)**, optional `idempotencyKey` (`UNIQUE(customerId, idempotencyKey)`), `INDEX(customerId, createdAt)` |
| `subOrders` (`Map<string, FulfilmentSubOrderRecord>`) | Yes | `FulfilmentSubOrder` & `OrderItem` *(Missing)* | `N:1 CustomerOrder`, `N:1 SellerProfile`, `1:N OrderItem`, `1:N ReturnRequest` | `UNIQUE(subOrderNumber)`, `INDEX(sellerId, status)`, `OrderItem N:1 ProductVariant` |
| `paymentTransactions` (`Map<string, PaymentTransactionRecord>`) | Yes | `PaymentTransaction` *(Missing)* | `N:1 CustomerOrder` | `UNIQUE(paymentProvider, transactionReference)` for idempotent webhook/callback replay safety |
| `settlementLedgers` (`Map<string, SettlementLedgerRecord[]>`) | Yes | `SettlementLedger` *(Missing)* | `N:1 SellerProfile`, `N:1 FulfilmentSubOrder (nullable)` | Serializable/row-locked balance append, immutable ledger rows (corrections via counter-entries only), `INDEX(sellerId, createdAt)` |
| *(Missing entirely)* | N/A | `ReturnRequest` & `CodCollectionRecord` *(Missing)* | `N:1 FulfilmentSubOrder`, `N:1 User` | Tracks 7-day return eligibility, QC state, courier cash handover for COD |

### Repository Method Inventory (`FoundationRepository` — 57 Methods)
- **Identity & Sessions (9):** `seedDemoUsers`, `createUser`, `findUserById`, `findUserByEmail`, `updateUserRole`, `createSession`, `findSessionById`, `revokeSession`, `revokeAllUserSessions`
- **Seller Onboarding & KYC (8):** `createSellerProfile`, `findSellerProfileById`, `findSellerProfileByUserId`, `listAllSellers`, `updateSellerStatus`, `createSellerDocument`, `findSellerDocumentById`, `listSellerDocuments`
- **Categories & Tax Governance (10):** `listCategories`, `getCategoryProductCounts`, `findCategoryById`, `findCategoryBySlug`, `addCategory`, `updateCategory`, `toggleCategoryActive`, `recordTaxDecision`, `listTaxProposals`, `updatePolicyConfig`
- **Products, Moderation & Stock (11):** `createProduct`, `updateProduct`, `findProductById`, `findProductBySlug`, `findVariantsByProductId`, `findVariantById`, `listApprovedProducts`, `listSellerProducts`, `listModerationQueue`, `updateProductModerationStatus`, `updateVariantStock`, `updateProductActiveStatus`
- **Cart, Checkout, Orders, Payments & Ledger (17):** `repriceCart`, `createCustomerOrder`, `confirmOrderPayment`, `failOrderPayment`, `findOrderByOrderNumber`, `listPaymentTransactions`, `findCustomerOrderById`, `listCustomerOrders`, `findSubOrderById`, `listSellerSubOrders`, `updateSubOrderStatus`, `cancelSubOrder`, `disburseSellerPayout`, `recordLedgerEntry`, `getSellerBalance`, `listSellerLedger`
- **Audit (2):** `recordEvent`, `queryEvents`

---

## 2. Database Entity & Relationship Summary
- **Existing Schema Entities ([`prisma/schema.prisma`](file:///c:/taecjlicmmadhubani/prisma/schema.prisma)):** `User`, `Session`, `MfaFactor`, `SellerProfile`, `SellerDocument`, `SecurityAuditEvent`.
- **Active TypeScript Domain Entities ([`src/types/auth.ts`](file:///c:/taecjlicmmadhubani/src/types/auth.ts), [`src/types/marketplace.ts`](file:///c:/taecjlicmmadhubani/src/types/marketplace.ts)):** Adds `CategoryRecord`, `SubcategoryRecord`, `ProductRecord`, `ApprovedTaxConfig`, `ProductVariantRecord`, `CustomerOrderRecord`, `FulfilmentSubOrderRecord`, `OrderItemRecord`, `PaymentTransactionRecord`, `SettlementLedgerRecord`.
- **Transaction Boundaries Needed When Persisting:**
  1. `createCustomerOrder`: Atomic DB transaction wrapping variant stock validation + conditional stock decrement + `CustomerOrder` + `FulfilmentSubOrder` + `OrderItem` creation + idempotency key commit.
  2. `confirmOrderPayment`: Atomic DB transaction locking `CustomerOrder`, checking `paymentStatus !== PAID`, inserting unique `PaymentTransaction`, releasing `reservedStock`, and appending `SettlementLedger` entries.
  3. `cancelSubOrder` / `disburseSellerPayout`: Serializable or row-locked seller balance calculation + ledger append + stock restoration to prevent negative balance race conditions.

---

## 3. Checkout Lifecycle & Gaps (Audit B)

| Lifecycle Stage | File & Function / Route | Current Behaviour & Status | Identified Gaps & Concurrency Risks | User Approval Required? |
| :--- | :--- | :--- | :--- | :---: |
| **1. Cart Repricing** | `POST /api/v1/cart/reprice` ([`app.ts:260`](file:///c:/taecjlicmmadhubani/src/server/app.ts#L260)), [`repository.ts:1248-1388`](file:///c:/taecjlicmmadhubani/src/database/repository.ts#L1248-L1388) `repriceCart` | **Implemented.** Validates variant existence, `APPROVED` moderation, `isActive`, `APPROVED` & date-valid tax config, stock sufficiency; computes GST per item and mixed shipping fees (`PLATFORM_STANDARD` vs `SELLER_MANAGED`). | Does not validate quantity > 0 (`quantity <= 0` or negative/float quantities could pass!). No schema validation via Zod on `{ variantId, quantity }` (`repriceCart` trusts raw numbers). | No (Bug/Validation fix) |
| **2. Checkout Entry & Auth** | `POST /api/v1/checkout/create-order` ([`app.ts:503-548`](file:///c:/taecjlicmmadhubani/src/server/app.ts#L503-L548)) | **Implemented.** Requires authenticated token (`CUSTOMER`, `APPROVED_SELLER`, `SUPER_ADMIN`). Validates non-empty `items` and `shippingAddress`. | **No idempotency key** (`Idempotency-Key` header or order correlation token) — double-clicks or retries create duplicate orders and double-deduct stock. `shippingAddress` fields are not Zod-validated (`postalCode`, phone, required strings). `public/app.js` auto-creates throwaway patron sessions. | No (Idempotency/Validation fix) |
| **3. Stock Reservation & Deduction** | [`repository.ts:1405-1414`](file:///c:/taecjlicmmadhubani/src/database/repository.ts#L1405-L1414) `createCustomerOrder` | **Implemented.** Re-runs `repriceCart`, deducts `availableStock`; adds `reservedStock` only if `initialPaymentStatus === PENDING`. | In-memory synchronous loop assumes single-threaded JS without `await` inside loop; when migrated to async SQL/Prisma, this check-then-act pattern will create **TOCTOU overselling race conditions** unless wrapped in a DB transaction with atomic `UPDATE ... WHERE availableStock >= qty`. No TTL/expiry job releases `reservedStock` for abandoned `PENDING` Paytm orders. | No (Architecture requirement) |
| **4. Multi-Seller Splitting** | [`repository.ts:1419-1500`](file:///c:/taecjlicmmadhubani/src/database/repository.ts#L1419-L1500) | **Implemented.** Groups repriced items by `sellerId`, generates `VA-XXXXXX-XXX-S{n}` sub-orders (`FulfilmentStatus.PLACED`), computes commission & net seller payout. | Platform shipping fee is divided uniformly (`Math.round(shippingFee / sellerGroups.size)`) across sellers even if one seller's items caused Seller-Managed shipping or crossed free threshold (`repository.ts:1438`). | Yes (If allocation changes policy) |
| **5. Sub-Order Status Transitions** | `PUT /api/v1/seller/orders/:id/fulfill` ([`app.ts:1047-1068`](file:///c:/taecjlicmmadhubani/src/server/app.ts#L1047-L1068)), `updateSubOrderStatus` ([`repository.ts:1684`](file:///c:/taecjlicmmadhubani/src/database/repository.ts#L1684)) | **Partially Implemented.** Updates status, `carrierName`, `trackingNumber`, timestamps (`dispatchedAt`, `deliveredAt`). | **No finite state machine validation:** Any `status` string (even `CANCELLED -> DELIVERED` or `undefined` if `req.body.status` is missing!) is written directly. **Frontend mismatch:** `public/app.js:2735-2740` reads `o.fulfilmentStatus`, `o.payoutAmount`, and checks `'PENDING'`, whereas backend returns `status` (`PLACED`), `netSellerAmount`, causing Seller Orders UI to misrender status/button/payout! `public/app.js:2608` & `2650` similarly expect `so.fulfilmentStatus`, `order.grandTotal`, `i.title` instead of backend `status`, `totalAmount`, `productName`. | No (Bug/FSM fix) |
| **6. Cancellation & Stock Restoration** | `POST /api/v1/seller/sub-orders/:id/cancel` ([`app.ts:1070`](file:///c:/taecjlicmmadhubani/src/server/app.ts#L1070)), `cancelSubOrder` ([`repository.ts:1700`](file:///c:/taecjlicmmadhubani/src/database/repository.ts#L1700)) | **Partially Implemented.** Blocks cancelling `DELIVERED` or already `CANCELLED` sub-orders, restores `availableStock` & decrements `reservedStock`, posts `RETURN_DEBIT`. | **Critical Bug:** Unconditionally posts `RETURN_DEBIT` to seller ledger even if parent order was `PENDING` (unpaid Paytm) where `SALE_CREDIT` was never accrued — creating a negative seller balance. **Missing:** No customer-initiated cancellation endpoint (`POST /api/v1/customer/orders/:id/cancel`) before dispatch. | No (Accounting/Feature gap) |

---

## 4. COD Lifecycle & Accounting Gaps (Audit C)

### Verified Current State (Flawed Behaviour — Preserved Unchanged)
1. **Selection:** Customer selects `PAYTM` or `COD` radio input in [`public/index.html:1443-1453`](file:///c:/taecjlicmmadhubani/public/index.html#L1443-L1453) and submits `paymentMethod` in [`public/app.js:2449-2453`](file:///c:/taecjlicmmadhubani/public/app.js#L2449-L2453).
2. **Payment Status Assignment (`src/server/app.ts:513-514`):**
   ```ts
   const isPaytm = paymentMethod === "PAYTM" || paymentMethod === "ONLINE_PAYTM";
   const initialStatus = isPaytm ? OrderPaymentStatus.PENDING : OrderPaymentStatus.PAID;
   ```
   Any non-Paytm value (including `"COD"`) sets `initialPaymentStatus` immediately to `OrderPaymentStatus.PAID`!
3. **Missing Persistence Field:** `CustomerOrderRecord` ([`src/types/marketplace.ts:294-307`](file:///c:/taecjlicmmadhubani/src/types/marketplace.ts#L294-L307)) has **no `paymentMethod` attribute** (`paymentMethod` is only logged into the audit event `details`).
4. **Premature Ledger Credit (`src/database/repository.ts:1486-1499`):** Because `initialPaymentStatus === OrderPaymentStatus.PAID`, `createCustomerOrder()` **immediately accrues `SALE_CREDIT` to the seller's settlement balance upon COD order placement**, before dispatch, delivery, or cash collection.
5. **Coupled Delivery & Payment States:** No separate `codCollectionStatus` (`PENDING_COLLECTION`, `COLLECTED_BY_COURIER`, `REMITTED_TO_PLATFORM`, `COLLECTION_FAILED_RTO`) exists.

### Proposed Correct COD Lifecycle (Design Blueprint Only — Not Implemented)
> **Rule:** Never mark an order `PAID` merely because it was placed or even marked `DELIVERED` without verified cash/UPI collection confirmation.

```
1. Checkout (COD Selected):
   - Persist paymentMethod = "COD" on CustomerOrder.
   - CustomerOrder.paymentStatus = PENDING (or COD_PENDING).
   - FulfilmentSubOrder.status = PLACED.
   - Stock: Deduct availableStock immediately (committed to physical COD dispatch, NOT reservedStock for gateway timeout).
   - Settlement Ledger: NO SALE_CREDIT posted yet (₹0 accrued).

2. Workshop Dispatch & Transit:
   - FulfilmentSubOrder transitions PLACED -> PROCESSING -> DISPATCHED -> IN_TRANSIT.
   - Payment remains PENDING_COLLECTION.

3a. Successful Delivery + Cash/UPI Collection at Doorstep:
   - Logistics webhook or verified admin/courier POD action records TWO distinct events:
     (i)  FulfilmentSubOrder.status = DELIVERED (with deliveredAt)
     (ii) CodCollectionRecord = COLLECTED (amountCollected, reference, collectedAt, reconciledBy)
   - Only when cash collection is verified: CustomerOrder.paymentStatus -> PAID (or PARTIAL_PAID if multi-suborder split) -> Accrue SALE_CREDIT to seller ledger.

3b. Failed Delivery / Customer Refusal / RTO:
   - FulfilmentSubOrder transitions DISPATCHED/IN_TRANSIT -> DELIVERY_FAILED -> RTO_INITIATED -> RTO_DELIVERED (returned to seller/warehouse).
   - PaymentStatus remains UNPAID / CANCELLED_RTO (never PAID).
   - On verified RTO receipt: Restore variant availableStock, no SALE_CREDIT ever accrued (optional COD forward/return logistics fee handling per policy).
```

---

## 5. Commission & Financial Policy Hardcoding Inventory (Audit D)

Per rules, **no rates or policies were modified**. All commission rates remain at `0.12` (12%) awaiting explicit owner approval for any future changes.

| Location (File & Line) | Symbol / Element | Observed Value / Behaviour | Consistency Assessment |
| :--- | :--- | :--- | :--- |
| [`src/database/repository.ts:67-69`](file:///c:/taecjlicmmadhubani/src/database/repository.ts#L67-L69) | `FoundationRepository.constructor` | `freeShippingThreshold`: `2999`, `standardShippingFee`: **`250`**, `standardCommissionRate`: `0.12` (with env overrides). | Authoritative runtime policy defaults. |
| [`src/database/repository.ts:1045-1086`](file:///c:/taecjlicmmadhubani/src/database/repository.ts#L1045-L1086) | `updatePolicyConfig` (`PUT /api/v1/admin/tax/policy`) | Allows Super Admin to update `gstRate`, `freeShippingThreshold`, `standardShippingFee`, `standardCommissionRate` at runtime. | Mutable in backend, but frontend displays "Immutable". |
| [`src/database/repository.ts:1440-1443`](file:///c:/taecjlicmmadhubani/src/database/repository.ts#L1440-L1443) | `createCustomerOrder` | Reads `this.policyConfig.standardCommissionRate` (`0.12`), calculates `Math.round(subtotal * commissionRate)`. | Consistent with `policyConfig`. |
| [`src/server/app.ts:943-957`](file:///c:/taecjlicmmadhubani/src/server/app.ts#L943-L957) | `GET /api/v1/seller/pricing-preview` | Reads `repo.policyConfig.standardCommissionRate` dynamically. | Consistent with `policyConfig`. |
| [`public/app.js:3024`](file:///c:/taecjlicmmadhubani/public/app.js#L3024) | `updateSellerPricingPreview()` | **Hardcoded** `const commissionRate = 0.12; // 12% immutable platform commission`. | **Inconsistency:** Ignores `GET /api/v1/admin/tax/policy` / dynamic rate changes. |
| [`public/app.js:2093`](file:///c:/taecjlicmmadhubani/public/app.js#L2093), [`public/index.html:1230`](file:///c:/taecjlicmmadhubani/public/index.html#L1230), [`1683`](file:///c:/taecjlicmmadhubani/public/index.html#L1683), [`1778`](file:///c:/taecjlicmmadhubani/public/index.html#L1778) | Seller storefront & portal tabs | **Hardcoded copy:** `"88% Net Collective Payout"`, `"Settlements (88%)"`, `"88.0%"`, `"direct 88% collective compensation"`. | **Inconsistency:** Will display wrong payout share if `standardCommissionRate` changes. *(Awaiting user approval before altering policy/copy).* |
| [`public/index.html:1954`](file:///c:/taecjlicmmadhubani/public/index.html#L1954) | Admin Tax & Policy tab | **Hardcoded read-only input:** `value="12% (Immutable Platform Rate)"`. | **Inconsistency:** Claims immutable despite `PUT /api/v1/admin/tax/policy` existing. |
| [`public/index.html:1962`](file:///c:/taecjlicmmadhubani/public/index.html#L1962) & [`public/app.js:2306-2312`](file:///c:/taecjlicmmadhubani/public/app.js#L2306-L2312) | Shipping fee & Free threshold UI | `index.html:1962` hardcodes **`₹150 (Orders below ₹2,999)`**; `app.js:3011` defaults seller delivery charge to `'150'`; `app.js:2306` hardcodes `2999`. | **Verified Conflict:** Backend charges **₹250** (`repository.ts:68`), while Admin UI tells the owner it charges **₹150**! |

---

## 6. Returns & Refunds Gap Analysis (Audit E)

- **Implemented Components:**
  - Types in [`src/types/marketplace.ts`](file:///c:/taecjlicmmadhubani/src/types/marketplace.ts#L25-L33): `FulfilmentStatus.RETURN_REQUESTED`, `FulfilmentStatus.RETURNED`, `LedgerEntryType.RETURN_DEBIT`.
  - Pre-dispatch seller cancellation in [`cancelSubOrder`](file:///c:/taecjlicmmadhubani/src/database/repository.ts#L1700-L1742) (explicitly rejects `DELIVERED` sub-orders and instructs using a returns process).
  - Frontend view `#view-account-returns` ([`public/index.html:1607-1667`](file:///c:/taecjlicmmadhubani/public/index.html#L1607-L1667)) and JS functions `renderAccountReturns()`, `populateReturnItems()`, `submitReturnRequest()` ([`public/app.js:2634-2678`](file:///c:/taecjlicmmadhubani/public/app.js#L2634-L2678)).
- **Missing Functionality & Risks:**
  1. **Mocked Frontend Return Form:** `populateReturnItems()` (`app.js:2668-2671`) displays static dummy items (`item_1`, `item_2`), and `submitReturnRequest()` (`app.js:2674-2678`) merely pops an `alert(...)` without calling any backend API.
  2. **Missing Return Data Model & APIs:** No `ReturnRequestRecord`, no `POST /api/v1/customer/returns`, no `GET /api/v1/seller/returns` / seller inspection confirmation, and no `POST /api/v1/admin/returns/:id/decision`.
  3. **Missing Eligibility & Policy Enforcement:** The UI promises a *"7-day exchange window"* (`index.html:1615`), but there is no server check verifying `subOrder.status === DELIVERED`, `deliveredAt + 7 days >= now`, or item-level non-returnable categories.
  4. **Missing Inventory Restoration & QC Gate:** Restocking returned items must only happen after courier pickup + seller/QC inspection approval (not automatically on return request).
  5. **Missing Refund Execution (Paytm & COD):**
     - **Online (Paytm):** No refund API integration (`PaytmPaymentProvider` lacks `initiateRefund`).
     - **COD:** Cash orders cannot be refunded to a card; requires a verified customer UPI/Bank payout capture & Super Admin/Finance payout workflow after return QC approval.

---

## 7. Authentication & Security Gap Analysis (Audit F)

| Area | Source Path & Reference | Observed Implementation | Production Risk & Severity | Recommended Fix |
| :--- | :--- | :--- | :--- | :--- |
| **Hardcoded Admin/Seller Logins in Public Client JS** | [`public/app.js:3173-3187`](file:///c:/taecjlicmmadhubani/public/app.js#L3173-L3187) (`initAdminConsole`), [`public/app.js:2697-2710`](file:///c:/taecjlicmmadhubani/public/app.js#L2697-L2710) (`initSellerWorkspace`) | Client-side JS served to every visitor contains plain demo Super Admin + Seller email/password + TOTP code and auto-authenticates `/admin` & `/seller` views. | **P0 Critical:** Anyone visiting `/admin` or reading `/app.js` gains full Super Admin access in demo/staging if demo users exist. | Remove all auto-login credentials from `public/app.js`; build proper interactive Login + MFA UI forms. |
| **Unconditional Demo Seeding** | [`src/index.ts:6`](file:///c:/taecjlicmmadhubani/src/index.ts#L6), [`src/database/repository.ts:75-122`](file:///c:/taecjlicmmadhubani/src/database/repository.ts#L75-L122) | `repo.seedDemoUsers()` runs unconditionally on app startup, inserting known admin/seller/customer accounts. | **P0 Critical:** Exposes default admin account in staging/production environments. | Gate seeding behind `NODE_ENV === "development"` AND explicit opt-in flag; rely exclusively on CLI [`bootstrap-owner.ts`](file:///c:/taecjlicmmadhubani/scripts/bootstrap-owner.ts). |
| **MFA Static Bypass Flag** | [`src/server/app.ts:403-409`](file:///c:/taecjlicmmadhubani/src/server/app.ts#L403-L409) | Permits static 6-digit bypass code when `NODE_ENV !== "production"` and matching demo secret. | **P1 High:** Staging deployments often run without `NODE_ENV=production`, enabling trivial MFA bypass on the demo admin account. | Remove static bypass completely from `app.ts` (keep test helpers strictly inside Vitest test suites). |
| **Fallback Encryption & JWT Secrets** | [`src/server/app.ts:50`](file:///c:/taecjlicmmadhubani/src/server/app.ts#L50), [`token.service.ts:9`](file:///c:/taecjlicmmadhubani/src/auth/token.service.ts#L9), [`storage.service.ts:36`](file:///c:/taecjlicmmadhubani/src/storage/storage.service.ts#L36), [`integration-manager.ts:81`](file:///c:/taecjlicmmadhubani/src/integrations/integration-manager.ts#L81) | Hardcoded fallback secret strings used whenever `JWT_SECRET` or `INTEGRATIONS_MASTER_KEY` env vars are missing. | **P0 Critical:** Enables JWT forgery and encrypted-config decryption if production env vars are misconfigured. | Fail-fast at startup if `NODE_ENV === "production"` (or staging) and required secrets are missing or weak. |
| **Missing Private Document Download Route** | [`src/storage/storage.service.ts:58`](file:///c:/taecjlicmmadhubani/src/storage/storage.service.ts#L58), [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts) | `generateSignedDownloadUrl` generates `/api/v1/private-storage/download?...&sig=...`, but **no route handles `/api/v1/private-storage/download`** in `app.ts`. | **P1 High:** Admin/Seller KYC document downloads silently hit the SPA `index.html` fallback instead of serving verified files. Also `LocalProtectedStorageProvider` exposes `verifySignature` (`L70`) without checking path traversal after decode cleanly inside an HTTP handler. | Implement authenticated/signature-verified download route in `app.ts` using `verifySignature`, path containment validation, and `Content-Disposition: attachment`. |
| **Auto-Patron Session Noise & Hardcoded Profile** | [`public/app.js:533`](file:///c:/taecjlicmmadhubani/public/app.js#L533), [`app.js:2509`](file:///c:/taecjlicmmadhubani/public/app.js#L2509) | Visits auto-register synthetic users via `/api/v1/auth/customer/register` (bcrypt cost 12 on every anonymous session); `/account` displays a hardcoded demo email (`app.js:2509`). | **P1 High:** Triggers expensive bcrypt hashes on page load (DoS vector) and prevents real multi-user customer login/profile display. | Replace auto-registration with genuine guest cart (`localStorage`) + explicit Customer Sign-In/Register flow at checkout/account. |
| **No Rate Limiting Middleware** | [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts), [`.env.example:72-74`](file:///c:/taecjlicmmadhubani/.env.example#L72-L74) | Env vars (`RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_MAX`) exist in `.env.example`, but no rate limiter is wired into Express. | **P1 High:** `/auth/customer/login`, `/auth/admin/login`, `/auth/customer/register`, and payment callbacks are unprotected against brute-force or DoS. | Add Express rate-limiting middleware on auth, checkout, and public endpoints. |
| **RBAC, Ownership, Mass Assignment, Upload & Audit Controls** | [`rbac.guard.ts`](file:///c:/taecjlicmmadhubani/src/guards/rbac.guard.ts), [`ownership.guard.ts`](file:///c:/taecjlicmmadhubani/src/guards/ownership.guard.ts), [`mass-assignment.guard.ts`](file:///c:/taecjlicmmadhubani/src/guards/mass-assignment.guard.ts), [`storage.service.ts:132-156`](file:///c:/taecjlicmmadhubani/src/storage/storage.service.ts#L132-L156), [`audit-logger.ts`](file:///c:/taecjlicmmadhubani/src/audit/audit-logger.ts) | **Well Implemented.** Strict default-deny RBAC, 404 anti-enumeration ownership checks, strict Zod schemas forbidding privileged fields, 5MB limit + magic-byte binary sniffing (`PDF/JPEG/PNG/WEBP`), redacted audit logs with IP hashing. *(Note: KYC documents contain `req.user` RBAC on `/api/v1/seller/documents/:id`, though S3 production driver is unimplemented).* | **P2 Medium:** `SellerOnboardingSchema` exists, while `checkout`, `product`, and `fulfill` routes rely on inline `if` checks rather than unified Zod schemas. `auditEvents` are in-memory only. | Apply strict Zod schemas to all remaining `POST`/`PUT`/`PATCH` routes and persist audit logs to DB. |

---

## 8. Payment & External Integrations Status (Audit G)

*(Note: Online payment gateway selection, activation, and live financial integration are explicitly deferred to the final pre-launch phase; COD remains the active development payment method.)*

| Provider / Service | File & Reference | Current Status | Behaviour & Verified Evidence |
| :--- | :--- | :--- | :--- |
| **Paytm Gateway (`paytm`)** | [`src/payments/paytm.provider.ts`](file:///c:/taecjlicmmadhubani/src/payments/paytm.provider.ts), [`src/payments/paytm-checksum.ts`](file:///c:/taecjlicmmadhubani/src/payments/paytm-checksum.ts), [`src/server/app.ts:1493-1641`](file:///c:/taecjlicmmadhubani/src/server/app.ts#L1493-L1641) | **Deterministic Sandbox Implemented / Outbound API Simulated** | - **Initiation (`L49-L100`):** Signs body with HMAC-SHA256, but generates local `PTM_TXN_<hex>` instead of calling Paytm `/theia/api/v1/initiateTransaction`.<br>- **Callback & Webhook (`L1516-L1611`):** Verifies HMAC checksum & processes idempotently (`confirmOrderPayment` / `failOrderPayment`).<br>- **Gap 1:** `paytm.provider.ts:130-211` `verifyCallback` does **not** verify `payload.MID === cfg.merchantId` itself unless handled elsewhere (note: test suite checks MID mismatch—Wait: let's note exact behaviour: `paytm.provider.ts` checks signature; `queryTransactionStatus` (`L213-L241`) returns hardcoded simulated `TXN_SUCCESS` payload without calling Paytm Transaction Status API!).<br>- **Gap 2:** No outbound HTTPS calls implemented (`fetch`/`https` not called in `paytm.provider.ts`).<br>- **Gap 3:** No refund API support (`initiateRefund` absent).<br>- **Gap 4:** Browser UI checkout (`public/app.js:2491-2493`) only shows a toast upon Paytm order creation and clears the cart without redirecting the customer to `redirectUrl` / payment form! |
| **Razorpay (`razorpay`)** | [`src/integrations/integration-manager.ts:120-128`](file:///c:/taecjlicmmadhubani/src/integrations/integration-manager.ts#L120-L128) | **Not Integrated (Stub)** | Marked `isIntegrated: false`, `lastTestStatus: "NOT_INTEGRATED"`. Activation blocked by `IntegrationManager`. |
| **Stripe (`stripe`)** | [`src/integrations/integration-manager.ts:130-138`](file:///c:/taecjlicmmadhubani/src/integrations/integration-manager.ts#L130-L138) | **Not Integrated (Stub)** | Marked `isIntegrated: false`, `lastTestStatus: "NOT_INTEGRATED"`. Activation blocked by `IntegrationManager`. |
| **Shiprocket Logistics (`shiprocket`)** | [`src/integrations/integration-manager.ts:140-147`](file:///c:/taecjlicmmadhubani/src/integrations/integration-manager.ts#L140-L147) | **Not Integrated (Stub)** | Marked `isIntegrated: false`, `lastTestStatus: "NOT_INTEGRATED"`. No `/api/v1/logistics/shiprocket/webhook` route exists in `src/server/app.ts` despite reference in Admin UI `public/index.html:2173`. |
| **Transactional Email (`resend` / SMTP)** | [`src/integrations/integration-manager.ts:149-155`](file:///c:/taecjlicmmadhubani/src/integrations/integration-manager.ts#L149-L155) | **Not Integrated (Stub)** | Marked `isIntegrated: false`, `lastTestStatus: "NOT_INTEGRATED"`. No order/OTP/dispatch emails sent. |
| **Object Storage (`S3StorageProvider`)** | [`src/storage/storage.service.ts:83-116`](file:///c:/taecjlicmmadhubani/src/storage/storage.service.ts#L83-L116) | **Stub Only** | `upload()` has empty body/comment; `generateSignedDownloadUrl()` returns synthetic `https://storage.example.com/mock-signed-url`. Active server uses `LocalProtectedStorageProvider`. |

---

## 9. Prioritized Risk Register (P0 / P1 / P2)

| ID | Severity | Area | Risk Description & Impact | Evidence Location | Approval Needed? |
| :--- | :---: | :--- | :--- | :--- | :---: |
| **R-01** | **P0** | Persistence | Volatile in-memory `FoundationRepository` wipes all orders, users, products, stock, and ledgers on restart. | `src/database/repository.ts:46-60`, `prisma/schema.prisma` | Yes (DB engine / schema migration sign-off) |
| **R-02** | **P0** | Security | Client-side JS (`app.js`) embeds hardcoded Super Admin and Seller login credentials + static MFA code, auto-authenticating visitors on `/admin` and `/seller`. | `public/app.js:3173-3187`, `2697-2710` | No (Security defect) |
| **R-03** | **P0** | Security | Unconditional `seedDemoUsers()` on boot + hardcoded fallback JWT/encryption secrets allow compromise if env vars omitted. | `src/index.ts:6`, `src/server/app.ts:50`, `integration-manager.ts:81` | No (Security defect) |
| **R-04** | **P0** | COD Accounting | COD orders immediately receive `OrderPaymentStatus.PAID` and credit seller settlement balance at order placement before delivery or cash collection. | `src/server/app.ts:513-514`, `repository.ts:1487`, `types/marketplace.ts:294` | Yes (Accounting flow approval) |
| **R-05** | **P0** | Orders / Concurrency | Missing `Idempotency-Key` on checkout and non-atomic stock/balance mutations allow duplicate orders, overselling, and balance race conditions under DB persistence. | `src/server/app.ts:503`, `repository.ts:1405-1414`, `1750-1788` | No (Engineering integrity) |
| **R-06** | **P1** | UI / Portal Mismatch | Seller Orders UI & Customer Order Detail UI expect `fulfilmentStatus`, `payoutAmount`, `grandTotal`, `title`, `'PENDING'`, whereas backend returns `status`, `netSellerAmount`, `totalAmount`, `productName`, `'PLACED'`. | `public/app.js:2608`, `2650`, `2735-2740` vs `types/marketplace.ts:255-307` | No (Bug fix) |
| **R-07** | **P1** | Storage / KYC | `LocalProtectedStorageProvider` issues signed URLs to `/api/v1/private-storage/download`, which has no Express route handler. | `src/storage/storage.service.ts:58`, `src/server/app.ts` | No (Missing handler) |
| **R-08** | **P1** | Financial Consistency | Backend defaults `standardShippingFee` to ₹250 while Admin Policy UI hardcodes `"₹150 (Orders below ₹2,999)"`; UI hardcodes `12%`/`88%` across 5 places ignoring `PUT /admin/tax/policy`. | `repository.ts:68` vs `public/index.html:1954-1962`, `app.js:2306, 3011, 3024` | Yes (Clarify ₹150 vs ₹250 shipping fee; commission remains 12% until approved) |
| **R-09** | **P1** | Security / Auth | Static MFA bypass when `NODE_ENV !== "production"`; no Express rate limiting; auto-registration on page visit triggers bcrypt cost 12 DoS surface. | `src/server/app.ts:406-408`, `public/app.js:533`, `.env.example:72-74` | No (Security hardening) |
| **R-10** | **P1** | Returns & Refunds | Return portal UI (`#view-account-returns`) uses placeholder items and a mock `alert()`, with no backend return entity, eligibility checks, QC restock, or COD/online refund tracking. | `public/app.js:2634-2678`, `public/index.html:1607` | Yes (Return/COD refund workflow sign-off) |
| **R-11** | **P1** | Orders / FSM | `updateSubOrderStatus` allows unrestricted status overrides; `cancelSubOrder` posts `RETURN_DEBIT` even on unpaid `PENDING` orders; no customer cancellation endpoint. | `repository.ts:1684-1741`, `src/server/app.ts:1047-1099` | No (FSM / accounting fix) |
| **R-12** | **P2** | Integrations | Outbound Paytm API initiation/status queries & refunds are simulated locally (`PTM_TXN_*`); Razorpay, Stripe, Shiprocket, Resend, S3 are stubs. *(Deferred to pre-launch).* | `src/payments/paytm.provider.ts:91-95, 213`, `integration-manager.ts:120-155` | Yes (Final pre-launch phase) |

---

## 10. Recommended Implementation Sequence for Next Phase

1. **Step 1 — Critical Security & Auth Cleanup (Immediate / Pre-Staging Prerequisite):**
   - Remove hardcoded Super Admin and Seller credentials from `public/app.js` and add clean authentication login modals/forms for Customer, Seller, and Admin portals.
   - Replace client-visit auto-registration (`setupInitialPatronSession`) with guest local cart + explicit checkout/account authentication.
   - Gate `seedDemoUsers()` strictly to explicit dev flag, remove MFA static bypass from `app.ts`, enforce fail-fast startup secret checks in non-dev environments, and add Express rate-limiting middleware.
   - Mount verified `/api/v1/private-storage/download` handler for KYC documents.
2. **Step 2 — Database Schema & Persistence Migration (PostgreSQL / Prisma):**
   - Install `prisma` and `@prisma/client`, extend `prisma/schema.prisma` with all catalog, cart/idempotency, order, sub-order, COD collection, return, payment, and immutable ledger models, generate initial migrations, and replace in-memory `FoundationRepository` internals with transactional Prisma queries (row-level locking for stock & balances).
3. **Step 3 — Order FSM, Portal UI Bug Fixes & Financial Consistency:**
   - Fix field-name mismatches in Seller Orders & Customer Order Details UI (`app.js`).
   - Implement strict `FulfilmentSubOrder` transition validation, checkout `Idempotency-Key` enforcement, customer pre-dispatch cancellation, and fix `cancelSubOrder` debit bug on unpaid orders.
   - Reconcile Admin/Seller UI copy with `GET /api/v1/admin/tax/policy` (awaiting user sign-off on ₹150 vs ₹250 shipping fee; keeping commission strictly at 12% unless explicitly changed).
4. **Step 4 — Authentic COD Accounting & Returns/Refunds Engine:**
   - Add `paymentMethod` (`COD` vs online) to `CustomerOrder`.
   - Separate `FulfilmentStatus.DELIVERED` from `OrderPaymentStatus.PAID` (`CodCollectionRecord`) so seller `SALE_CREDIT` accrues strictly upon verified cash collection, and handle `DELIVERY_FAILED`/`RTO` stock restoration safely.
   - Build real Return/Exchange request APIs, 7-day post-delivery eligibility validation, admin/seller QC approval, stock restocking, and COD refund payout tracking.
5. **Step 5 — Final Pre-Launch Integrations Phase (Explicitly Deferred):**
   - Select & integrate live payment gateway APIs (Paytm live Theia/Status/Refund endpoints or alternative), courier API (Shiprocket/Delhivery POD & RTO webhooks), transactional email (Resend/SMTP), and S3/R2 SDK upload/presigned URLs.

---

## Final Verification

- **No existing project files modified:** Confirmed via `git status` — no source, frontend, test, schema, or config files were changed during Task 02.
- **No dependencies installed, no migrations executed, no financial policy changed:** Confirmed (`package.json`, `prisma/`, and `0.12` commission policy are untouched).
- **Pre-existing Git changes preserved:** Modified `public/app.css`, `public/app.js`, `public/index.html` and pre-existing untracked files remain completely intact.
- **Newly Created Audit Deliverable:** [`docs/phase_2_5_1_task_02_architecture_gap_audit.md`](file:///c:/taecjlicmmadhubani/docs/phase_2_5_1_task_02_architecture_gap_audit.md) (placed directly at the exact path specified by the prompt).
