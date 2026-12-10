# ICM Madhubani — Phase 2.5.1 (Task 03): Target Architecture & Implementation Priority Plan

**Project Root:** `C:\taecjlicmmadhubani`  
**Branch:** `feat/phase-2-homepage-merchandising`  
**Plan Date:** November 11, 2026  
**Status:** Read-Only Architecture & Planning Blueprint (Zero code, schema, dependency, or financial policy changes executed)

---

## Section A — Target System Architecture

This target architecture preserves and hardens the existing modular Express v5 TypeScript backend (`src/`) and multi-view SPA storefront (`public/`), replacing volatile in-memory state with transactional PostgreSQL persistence via Prisma while deferring live online payment gateways to the final pre-launch phase.

```mermaid
flowchart TB
  subgraph Clients["Frontend SPA & Portals (public/)"]
    C1["Customer Portal\n(/, /shop, /product, /cart, /checkout, /account)"]
    C2["Seller Portal\n(/seller/orders, catalogue, inventory, settlements)"]
    C3["Admin Governance Console\n(/admin/moderation, categories, sellers, tax, integrations)"]
  end

  subgraph Edge["Express v5 API Gateway & Security Middleware (src/server/app.ts)"]
    M1["Security Headers + Request ID"]
    M2["Rate Limiter (Auth / Checkout / Public)"]
    M3["Auth + Session Validation (JWT + SessionManager)"]
    M4["Guards: RBAC + Ownership (404 anti-enum) + Zod MassAssignment"]
  end

  subgraph Core["Backend Domain Services & Engines"]
    S1["Catalog & Merchandising\n(Moderation + HSN/GST Tax Gate)"]
    S2["Cart & Checkout Engine\n(Idempotency + Reprice + Splitting)"]
    S3["Order, Fulfilment & COD State Machines\n(Separated Delivery vs Cash Collection)"]
    S4["Returns, QC & Ledger Settlement Engine\n(Double-Entry Payouts)"]
    S5["Integration & Crypto Services\n(AES-256-GCM Credentials + AuditLogger)"]
  end

  subgraph Data["Persistence & Storage Layer"]
    D1[("PostgreSQL (Prisma ORM)\nACID Transactions & Row Locking")]
    D2[("Object Storage (S3/R2 Production / LocalSigned Dev)\nPrivate KYC + Public Product Media")]
    D3["Notification Queue / Worker\n(Transactional Email / SMS)"]
  end

  C1 & C2 & C3 -->|HTTPS + Bearer JWT| Edge
  M1 --> M2 --> M3 --> M4 --> Core
  S1 & S2 & S3 & S4 & S5 --> D1
  S5 --> D2
  S3 & S4 -.->|Async Events| D3
```

### Architecture Design Across All 16 Subsystems

1. **Customer Portal (`public/index.html`, `public/app.js`, `public/app.css`):**
   - Preserve the existing Phase 2.4 SPA views (`view-home` through `view-account-returns`), semantic palette, and responsive layouts.
   - Replace automatic patron registration (`setupInitialPatronSession`) with client-side guest cart/wishlist (`localStorage`) + explicit Customer Sign-In/Registration modal at `/checkout` and `/account`.
   - Fix API field mismatches in Order List, Order Detail, and Returns; wire real address book and return request forms.
2. **Seller Portal (`#view-seller`, `/seller/*`):**
   - Replace hardcoded `initSellerWorkspace()` credentials (`public/app.js:2697`) with real Seller login flow.
   - Rewire `loadSellerCatalog` and `loadSellerInventory` from global `state.products` to seller-scoped `GET /api/v1/seller/products`.
   - Upgrade order fulfillment modal to accept carrier/tracking + explicit state transitions, plus seller return/RTO acknowledgment tabs.
3. **Admin Portal (`#view-admin`, `/admin/*`):**
   - Remove hardcoded Super Admin auto-login (`public/app.js:3173`) and enforce interactive email + password + TOTP login screen.
   - Add actionable Approve/Reject/Suspend/Request-Info buttons on `#admin-tab-sellers`, COD collection reconciliation queue, Return/Dispute resolution queue, Payout disbursement UI, and live sync from `GET /api/v1/admin/tax/policy`.
4. **Backend API (`src/server/app.ts`, modularized routers `src/routes/*`):**
   - Keep `createApp()` factory signature for deterministic Supertest testing; progressively extract domain routes (`auth`, `catalog`, `checkout`, `orders`, `seller`, `admin`, `returns`, `storage`) from monolithic `src/server/app.ts` (1,892 lines) into cohesive router files without breaking existing `/api/v1/*` paths.
   - Apply strict Zod schemas (`MassAssignmentGuard`) to every write endpoint and add unified response error formatting.
5. **Authentication and Authorization (`src/auth/*`, `src/guards/*`):**
   - Retain `TokenService` (HS256, short-lived 15m access tokens), `SessionManager` (server-side revocable DB sessions), `PasswordService` (`bcryptjs` 12 rounds), and RFC 6238 `MfaService`.
   - Add refresh token rotation cookie or secure refresh endpoint, remove hardcoded fallback secrets (`JWT_SECRET`, `INTEGRATIONS_MASTER_KEY`, `signSecret`) with startup fail-fast validation, remove static MFA bypass (`src/server/app.ts:406-408`), and restrict demo seeding (`seedDemoUsers`) behind explicit dev-only CLI/flags.
6. **Persistent Database (`prisma/schema.prisma`, `src/database/*`):**
   - Retain `FoundationRepository` public interface as an abstraction facade (or repository interfaces) backed by `@prisma/client` and PostgreSQL so testability stays intact while replacing in-memory `Map`s with ACID transactions (`prisma.$transaction`) and row locks (`SELECT ... FOR UPDATE`).
7. **Product Catalogue:**
   - Retain the dual approval gate: Catalog Moderation (`APPROVED`) + Tax/HSN Verification (`TaxVerificationStatus.APPROVED` with `ApprovedTaxConfig`). Support server pagination, cursor/offset limits, search indexing, and category merchandising order so catalog scales cleanly to thousands of SKUs and 500+ stores.
8. **Inventory:**
   - Normalize stock into dedicated `Inventory` records paired with `ProductVariant` plus an append-only `InventoryMovement` audit trail (`RESERVE`, `DEDUCT`, `RELEASE`, `RESTOCK_RTO`, `RESTOCK_RETURN`, `MANUAL_ADJUST`).
   - Enforce `availableStock >= 0` DB check constraints and conditional atomic updates (`WHERE availableStock >= qty`) to prevent overselling.
9. **Cart and Checkout:**
   - Move cart state optionally to server-backed `Cart`/`CartItem` for logged-in customers (merging guest `localStorage` cart upon login) alongside stateless `POST /api/v1/cart/reprice`.
   - Enforce `Idempotency-Key` on `POST /api/v1/checkout/create-order` backed by persisted request hashes/responses.
   - Persist `paymentMethod` (`COD` active now; online gateway deferred) and link verified `CustomerAddress` snapshots at order creation.
10. **Multi-Vendor Order Engine:**
    - Retain parent `CustomerOrder` -> per-seller `FulfilmentSubOrder` splitting architecture.
    - Enforce strict finite state machines (FSM) separating Order, Fulfilment, COD Collection, Shipping, Return, and Settlement states.
11. **COD Management:**
    - Decouple delivery from cash collection: COD orders start as `paymentStatus = PENDING` and `codStatus = PENDING_COLLECTION`, accrue **no** seller `SALE_CREDIT` upon placement or dispatch, and post ledger credits strictly when courier/admin confirms `COLLECTED` (`CodCollectionRecord`). Failed deliveries trigger `RTO` and stock restoration.
12. **Shipping and Logistics:**
    - Support `PLATFORM_STANDARD` and `SELLER_MANAGED` shipping metadata per sub-order, persisted `ShipmentRecord` (tracking number, carrier, airway bill, dispatch/delivery/RTO timestamps), and webhook ingestion signature validation (ready for Shiprocket/Delhivery activation later).
13. **Returns and Disputes:**
    - Full 7-day post-delivery eligibility check against `subOrder.deliveredAt`, item-level `ReturnRequest` & `ReturnItem`, seller/admin inspection & QC status, stock restocking only after verified physical receipt, and online/COD refund settlement flows.
14. **Notifications:**
    - Abstract `INotificationService` firing async transactional events (`ORDER_PLACED`, `SUBORDER_DISPATCHED`, `COD_COLLECTED`, `SELLER_APPROVED`, `RETURN_APPROVED`) stored in a `Notification` table (`PENDING`/`SENT`/`FAILED`), wired to console/log in dev and Resend/SMTP in production.
15. **Media and KYC Storage:**
    - Mount the missing `/api/v1/private-storage/download` route for `LocalProtectedStorageProvider` with path-traversal guards + HMAC signature validation for dev, and implement AWS SDK v3 S3/R2 signed PUT/GET URLs in `S3StorageProvider` for production. Keep public product images separated from private KYC buckets.
16. **Audit and Monitoring:**
    - Persist `SecurityAuditEvent` to PostgreSQL as append-only rows via `AuditLogger` (already redacting secrets, emails, and hashing IPs). Add structured JSON request logging with `X-Request-Id` and health/readiness probes (`/api/v1/health` checking DB connectivity).

---

## Section B — Database Migration Design

**Legend:**
- `[EXISTING PRISMA]` — Defined in [`prisma/schema.prisma`](file:///c:/taecjlicmmadhubani/prisma/schema.prisma) (needs migration + Prisma Client wiring).
- `[IN-MEMORY ONLY]` — Exists in [`FoundationRepository`](file:///c:/taecjlicmmadhubani/src/database/repository.ts) & [`src/types/`](file:///c:/taecjlicmmadhubani/src/types); missing from `prisma/schema.prisma`.
- `[PROPOSED NEW]` — Required new entity not yet implemented anywhere.

| # | Entity | Status | Purpose | Primary Key | Important Fields | Relationships | Unique Constraints | Index Requirements | Ownership | Persistence Req. |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Users** (`User`) | `[EXISTING PRISMA]` | Core identity across all roles | `id` (`UUID`) | `email`, `phone`, `passwordHash`, `role` (`UserRole`), `isActive`, `isMfaEnabled` | `1:N Session`, `1:N MfaFactor`, `1:1 SellerProfile`, `1:N CustomerAddress`, `1:N CustomerOrder` | `email`, `phone` | `(email)`, `(role)` | Platform Auth | Permanent |
| 2 | **Sessions** (`Session`) | `[EXISTING PRISMA]` | Server-side revocable JWT sessions | `id` (`UUID`) | `userId`, `tokenHash`, `expiresAt`, `revokedAt`, `ipHash`, `userAgent` | `N:1 User` (Cascade) | `tokenHash` | `(userId)`, `(expiresAt)` | Platform Auth | Durable w/ TTL cleanup |
| 3 | **MFA Factors** (`MfaFactor`) | `[EXISTING PRISMA]` | Stores encrypted TOTP secrets for admins | `id` (`UUID`) | `userId`, `factorType`, `secretEncrypted`, `isVerified` | `N:1 User` (Cascade) | `(userId, factorType)` *(add)* | `(userId)` | Platform Auth | Permanent |
| 4 | **Seller Profiles** (`SellerProfile`) | `[EXISTING PRISMA]` | Multi-vendor store KYC & verification state | `id` (`UUID`) | `userId`, `storeName`, `businessGstin`, `businessPan`, `registeredAddress`, `locationCity`, `verificationStatus`, `verifiedAt` | `1:1 User`, `1:N SellerDocument`, `1:N Product`, `1:N FulfilmentSubOrder`, `1:N SettlementLedger` | `userId`, `storeName`, `businessGstin` | `(verificationStatus)` | Seller / Admin | Permanent |
| 5 | **Seller Documents** (`SellerDocument`) | `[EXISTING PRISMA]` | Private KYC document metadata | `id` (`UUID`) | `sellerId`, `documentType`, `privateStorageKey`, `originalFileName`, `mimeType`, `fileSizeBytes`, `verificationStatus` | `N:1 SellerProfile` (Cascade) | `privateStorageKey` | `(sellerId)` | Seller / Admin | Permanent (never expose URLs publicly) |
| 6 | **Categories** (`Category` / `Subcategory`) | `[IN-MEMORY ONLY]` | Marketplace taxonomy & navigation hierarchy | `id` (`String/UUID`) | `name`, `slug`, `parentId`, `description`, `displayOrder`, `image`, `isActive`, `showOnHomepage` | Self `parentId -> Category`, `1:N Product` | `slug` | `(isActive, displayOrder)` | Super Admin | Permanent |
| 7 | **Products** (`Product` + `ProductTaxConfig`) | `[IN-MEMORY ONLY]` | Approved/pending catalog items + verified HSN/GST | `id` (`String/UUID`) | `sellerId`, `categoryId`, `subcategoryId`, `audience`, `title`, `slug`, `fabricMaterial`, `occasion`, `moderationStatus`, `isActive`, `proposedHsn`, `taxVerificationStatus`, `shippingMethod`, `sellerDeliveryCharge` | `N:1 SellerProfile`, `N:1 Category`, `1:N ProductVariant`, `1:N ProductTaxConfig` | `slug` | `(sellerId, moderationStatus, isActive)`, `(categoryId)` | Seller (owner), Admin (mod/tax) | Permanent |
| 8 | **Product Variants** (`ProductVariant`) | `[IN-MEMORY ONLY]` | Sellable SKUs with size, colour, MRP, selling price | `id` (`String/UUID`) | `productId`, `sku`, `colorName`, `colorHex`, `sizeName`, `mrp`, `price`, `costPrice` (private) | `N:1 Product`, `1:1 Inventory`, `1:N OrderItem`, `1:N CartItem` | `sku` | `(productId)` | Seller (owner) | Permanent (check `mrp >= price > 0`) |
| 9 | **Inventory** (`Inventory` + `InventoryMovement`) | `[IN-MEMORY ONLY]` *(Split out)* | Concurrency-safe stock levels & audit movements | `variantId` (`FK/PK`), `id` (movement) | `availableStock`, `reservedStock`, `lowStockThreshold`, `movementType`, `delta`, `referenceId` | `1:1 ProductVariant`, `1:N InventoryMovement` | `variantId` | `(variantId, createdAt)` | Seller / Checkout Engine | Permanent + `CHECK(availableStock >= 0, reservedStock >= 0)` |
| 10 | **Customer Addresses** (`CustomerAddress`) | `[PROPOSED NEW]` | Reusable saved delivery addresses | `id` (`UUID`) | `userId`, `recipientName`, `phone`, `street`, `landmark`, `city`, `state`, `postalCode`, `country`, `isDefault` | `N:1 User` (Cascade) | None | `(userId)` | Customer | Permanent (PII protected) |
| 11 | **Carts** (`Cart`) | `[PROPOSED NEW]` | Server-synced active shopping bag | `id` (`UUID`) | `customerId`, `currency`, `updatedAt` | `1:1 User`, `1:N CartItem` | `customerId` | `(customerId)` | Customer | Persistent active session |
| 12 | **Cart Items** (`CartItem`) | `[PROPOSED NEW]` | Line items inside a customer's cart | `id` (`UUID`) | `cartId`, `variantId`, `quantity`, `addedAt` | `N:1 Cart` (Cascade), `N:1 ProductVariant` | `(cartId, variantId)` | `(cartId)` | Customer | Persistent active session |
| 13 | **Customer Orders** (`CustomerOrder`) | `[IN-MEMORY ONLY]` | Parent checkout order + payment/idempotency tracking | `id` (`UUID`) | `customerId`, `customerEmail`, `orderNumber`, **`paymentMethod`** (`COD`/`ONLINE`), `orderStatus`, `paymentStatus`, `totalAmount`, `taxAmount`, `shippingFee`, `shippingAddressSnapshot` (`Json`), `idempotencyKey` | `N:1 User`, `1:N FulfilmentSubOrder`, `1:N PaymentTransaction` | `orderNumber`, `(customerId, idempotencyKey)` | `(customerId, createdAt)` | Customer (read), System (write) | Immutable snapshot |
| 14 | **Seller Sub-Orders** (`FulfilmentSubOrder`) | `[IN-MEMORY ONLY]` | Per-seller package split with commission snapshot | `id` (`UUID`) | `parentOrderId`, `sellerId`, `subOrderNumber`, `subtotal`, `taxAmount`, `shippingFee`, `commissionRate`, `commissionAmount`, `netSellerAmount`, `fulfilmentStatus`, `settlementStatus` | `N:1 CustomerOrder`, `N:1 SellerProfile`, `1:N OrderItem`, `1:1 CodCollection`, `1:N Shipment`, `1:N ReturnRequest` | `subOrderNumber` | `(sellerId, fulfilmentStatus)`, `(parentOrderId)` | Seller / System | Permanent financial snapshot |
| 15 | **Order Items** (`OrderItem`) | `[IN-MEMORY ONLY]` | Snapshot of variant, unit price, HSN, GST per line | `id` (`UUID`) | `subOrderId`, `variantId`, `productName`, `sku`, `color`, `size`, `unitPrice`, `quantity`, `lineTotal`, `hsnCode`, `gstRate`, `taxAmount` | `N:1 FulfilmentSubOrder`, `N:1 ProductVariant` | None | `(subOrderId)` | System | Immutable snapshot |
| 16 | **Payment Records** (`PaymentTransaction`) | `[IN-MEMORY ONLY]` | Gateway attempts & webhook reconciliation logs | `id` (`UUID`) | `orderId`, `paymentProvider`, `transactionReference`, `amount`, `currency`, `status`, `webhookSignature`, `isReconciled`, `rawPayloadSanitized` | `N:1 CustomerOrder` | `(paymentProvider, transactionReference)` | `(orderId)` | Finance / System | Permanent immutable log |
| 17 | **COD Collection Records** (`CodCollection`) | `[PROPOSED NEW]` | Tracks cash/UPI collection independently of delivery | `id` (`UUID`) | `subOrderId`, `expectedAmount`, `collectedAmount`, `codStatus`, `collectedAt`, `courierRemittanceRef`, `reconciledByUserId` | `1:1 FulfilmentSubOrder` | `subOrderId` | `(codStatus)` | Courier / Admin / Finance | Permanent financial log |
| 18 | **Settlement Ledger** (`SettlementLedger`) | `[IN-MEMORY ONLY]` | Double-entry seller balance ledger | `id` (`UUID`) | `sellerId`, `subOrderId`, `entryType`, `amount`, `balanceAfter`, `referenceNote`, `status` | `N:1 SellerProfile`, `N:1 FulfilmentSubOrder (opt.)` | None | `(sellerId, createdAt)` | Finance / Super Admin | Append-only immutable ledger |
| 19 | **Return Requests** (`ReturnRequest`) | `[PROPOSED NEW]` | Customer return/exchange claim & eligibility record | `id` (`UUID`) | `subOrderId`, `customerId`, `reasonCode`, `remarks`, `returnStatus`, `refundMethod` (`ONLINE_REVERSAL`/`COD_UPI_BANK`), `refundAmount`, `qcOutcome`, `approvedByUserId` | `N:1 FulfilmentSubOrder`, `N:1 User`, `1:N ReturnItem` | None | `(customerId)`, `(subOrderId, returnStatus)` | Customer / Seller / Admin | Permanent |
| 20 | **Return Items** (`ReturnItem`) | `[PROPOSED NEW]` | Individual SKU quantities inside a return request | `id` (`UUID`) | `returnRequestId`, `orderItemId`, `quantity`, `conditionNotes`, `restockEligible` | `N:1 ReturnRequest` (Cascade), `N:1 OrderItem` | `(returnRequestId, orderItemId)` | `(returnRequestId)` | Customer / Seller | Permanent |
| 21 | **Shipping Records** (`Shipment`) | `[PROPOSED NEW]` | Courier tracking, AWB, pickup, delivery & RTO logs | `id` (`UUID`) | `subOrderId`, `carrierName`, `trackingNumber`, `awbCode`, `shippingStatus`, `dispatchedAt`, `deliveredAt`, `rtoInitiatedAt`, `rtoDeliveredAt` | `N:1 FulfilmentSubOrder` | `(carrierName, trackingNumber)` | `(subOrderId)` | Seller / Logistics | Permanent |
| 22 | **Reviews** (`ProductReview`) | `[PROPOSED NEW]` | Verified-purchase customer product reviews | `id` (`UUID`) | `productId`, `customerId`, `orderItemId`, `rating` (1–5), `comment`, `isVerifiedPurchase`, `moderationStatus` | `N:1 Product`, `N:1 User`, `1:1 OrderItem` | `(customerId, orderItemId)` | `(productId, moderationStatus)` | Customer (author), Admin (mod) | Permanent (future enablement) |
| 23 | **Coupons** (`Coupon` + `CouponRedemption`) | `[PROPOSED NEW]` | Server-validated promotional discount rules | `id` (`UUID`) | `code`, `discountType`, `value`, `minOrderAmount`, `validFrom`, `validTo`, `maxUses`, `isActive` | `1:N CouponRedemption` | `code` | `(code, isActive)` | Super Admin | Permanent (future enablement) |
| 24 | **Notifications** (`Notification`) | `[PROPOSED NEW]` | Transactional email/SMS dispatch queue & log | `id` (`UUID`) | `recipientUserId`, `channel`, `templateKey`, `payloadSanitized`, `status`, `attempts`, `sentAt` | `N:1 User` | None | `(status, createdAt)` | System | Permanent w/ retention policy |
| 25 | **Audit Events** (`SecurityAuditEvent`) | `[EXISTING PRISMA]` | Immutable security & governance event trail | `id` (`UUID`) | `actorId`, `actorRole`, `action`, `targetType`, `targetId`, `ipHash`, `detailsSanitized` | `N:1 User (opt.)` | None | `(actorId)`, `(action)`, `(createdAt)` | Super Admin (read-only) | Append-only immutable |

---

## Section C — Order & COD Design (6 Independent State Machines)

> **Fundamental Invariant:** Delivery (`FulfilmentStatus.DELIVERED`) **never** implies cash payment collection (`CodCollectionStatus.COLLECTED`). Ledger accruals are gated on verified payment realization. Financial commission rates remain completely unchanged (awaiting future owner approval).

```mermaid
stateDiagram-v2
  direction LR
  state "1. Order Status (Parent)" as O {
    [*] --> CREATED
    CREATED --> CONFIRMED: Payment Paid OR COD Confirmed
    CREATED --> PAYMENT_FAILED: Gateway Failed
    CONFIRMED --> PARTIALLY_FULFILLED
    CONFIRMED --> COMPLETED: All SubOrders Settled/Delivered
    CONFIRMED --> CANCELLED
  }
  state "2. Seller Fulfilment Status" as F {
    [*] --> PLACED
    PLACED --> PROCESSING
    PROCESSING --> DISPATCHED
    DISPATCHED --> IN_TRANSIT
    IN_TRANSIT --> DELIVERED
    IN_TRANSIT --> DELIVERY_FAILED
    DELIVERY_FAILED --> RTO_INITIATED
    RTO_INITIATED --> RTO_RECEIVED
    PLACED --> CANCELLED
    PROCESSING --> CANCELLED
  }
  state "3. COD Collection Status" as C {
    [*] --> NOT_APPLICABLE: Online Order
    [*] --> PENDING_COLLECTION: COD Order Placed
    PENDING_COLLECTION --> COLLECTED_BY_COURIER: POD Cash/UPI Confirmed
    COLLECTED_BY_COURIER --> REMITTED_TO_PLATFORM: Courier Settlement Verified
    PENDING_COLLECTION --> COLLECTION_VOIDED: Cancelled / RTO
  }
```

### Independent State Machines Specification

1. **Order Status (Parent `CustomerOrder`):**
   - States: `CREATED`, `PENDING_PAYMENT` *(online only)*, `PAYMENT_FAILED`, `CONFIRMED`, `PARTIALLY_COMPLETED`, `COMPLETED`, `CANCELLED`.
   - Transitions: Online order starts `PENDING_PAYMENT` -> moves to `CONFIRMED` on verified gateway payment or `PAYMENT_FAILED` on timeout/failure. COD order starts `CREATED` -> `CONFIRMED` after checkout validation. Aggregate completes only when all child sub-orders reach terminal states (`DELIVERED`, `RETURNED`, `RTO_RECEIVED`, `CANCELLED`).
2. **Seller Fulfilment Status (`FulfilmentSubOrder`):**
   - States: `PLACED` -> `PROCESSING` -> `DISPATCHED` -> `IN_TRANSIT` -> `DELIVERED` | (`DELIVERY_FAILED` -> `RTO_INITIATED` -> `RTO_RECEIVED`).
   - Pre-dispatch cancellation: `PLACED` or `PROCESSING` -> `CANCELLED` (strictly forbidden once `DISPATCHED` or `DELIVERED`).
3. **COD Collection Status (`CodCollection`):**
   - States: `PENDING_COLLECTION` -> `COLLECTED_BY_COURIER` -> `REMITTED_TO_PLATFORM` | `COLLECTION_VOIDED` (when order cancelled or RTO).
   - **Rule:** Setting `FulfilmentSubOrder = DELIVERED` leaves `CodCollectionStatus` at `PENDING_COLLECTION` until courier POD webhook or verified Finance/Admin reconciliation confirms cash/UPI collection (`COLLECTED_BY_COURIER` / `REMITTED_TO_PLATFORM`).
4. **Shipping Status (`Shipment`):**
   - States: `LABEL_PENDING` -> `READY_FOR_PICKUP` -> `PICKED_UP` -> `IN_TRANSIT` -> `OUT_FOR_DELIVERY` -> `DELIVERED` | (`ATTEMPT_FAILED` -> `RTO_IN_TRANSIT` -> `RTO_DELIVERED`).
5. **Return Status (`ReturnRequest`):**
   - States: `REQUESTED` -> `APPROVED_FOR_PICKUP` | `REJECTED` -> `PICKED_UP` -> `QC_PASSED` | `QC_FAILED` -> `REFUND_INITIATED` -> `REFUND_COMPLETED` / `CLOSED`.
6. **Settlement Status (Per Sub-Order Ledger Reconciliation):**
   - States: `NOT_ACCRUED` -> `ON_HOLD` (within 7-day return window or pre-remittance) -> `ACCRUED` (eligible for payout) -> `SETTLED` (disbursed via bank payout) | `REVERSED` (on return/cancellation).

### When Seller Ledger Entries Are Created and Reconciled
- **Online Order (`PAYTM` / Future Gateway):**
  - *Order Created (`PENDING`):* **No ledger entry.**
  - *Payment Verified (`PAID`):* Post `SALE_CREDIT` (`netSellerAmount` calculated using existing policy config) with status `ON_HOLD` / `ACCRUED`.
  - *Pre-Dispatch Cancellation (`CANCELLED`):* Only if `paymentStatus === PAID`, post `RETURN_DEBIT` counter-entry. (Fixes existing bug where cancelling unpaid orders debits seller balance).
- **COD Order (`COD`):**
  - *Order Created / Processing / Dispatched / Marked `DELIVERED` without cash confirmation:* **No `SALE_CREDIT` created.**
  - *COD Collection Confirmed (`COLLECTED_BY_COURIER` / `REMITTED_TO_PLATFORM`):* Update `CustomerOrder.paymentStatus = PAID` (or sub-order paid flag) and **now** post `SALE_CREDIT` (`ACCRUED`).
  - *Failed Delivery / RTO (`RTO_RECEIVED`):* Mark `CodCollectionStatus = COLLECTION_VOIDED`, restore variant `availableStock`, **never create `SALE_CREDIT`** (and log `InventoryMovement = RESTOCK_RTO`).
- **Returns (`QC_PASSED` -> `REFUND_COMPLETED`):**
  - Post `RETURN_DEBIT` for returned item net payout share if `SALE_CREDIT` was previously accrued; if already disbursed (`SETTLED`), `RETURN_DEBIT` deducts from future seller payouts.

---

## Section D — Security Remediation Plan

| Priority | Security Issue | Affected File(s) & Lines | Observed Evidence | Recommended Remediation |
| :---: | :--- | :--- | :--- | :--- |
| **P0** | **Browser-Exposed Admin & Seller Credentials + Auto-Login** | [`public/app.js:3173-3187`](file:///c:/taecjlicmmadhubani/public/app.js#L3173-L3187), [`public/app.js:2697-2710`](file:///c:/taecjlicmmadhubani/public/app.js#L2697-L2710) | `initAdminConsole()` and `initSellerWorkspace()` contain hardcoded demo admin/seller credentials and static TOTP code in public JS served to all visitors. | Immediately delete hardcoded credentials from `public/app.js`; build dedicated interactive Login + TOTP UI modals for Admin and Seller portals; store tokens safely (`HttpOnly` cookie or memory/sessionStorage post manual sign-in). |
| **P0** | **Unconditional Demo User Seeding** | [`src/index.ts:6`](file:///c:/taecjlicmmadhubani/src/index.ts#L6), [`src/database/repository.ts:75-122`](file:///c:/taecjlicmmadhubani/src/database/repository.ts#L75-L122) | `repo.seedDemoUsers()` executes unconditionally on startup, provisioning default admin/seller accounts. | Move demo seeding strictly into a dev-only script or gate behind `NODE_ENV === "development" && ENABLE_DEMO_SEED === "true"`. Provision production owners exclusively via [`bootstrap-owner.ts`](file:///c:/taecjlicmmadhubani/scripts/bootstrap-owner.ts). |
| **P0** | **Hardcoded Fallback Encryption & JWT Secrets** | [`src/server/app.ts:50`](file:///c:/taecjlicmmadhubani/src/server/app.ts#L50), [`token.service.ts:9`](file:///c:/taecjlicmmadhubani/src/auth/token.service.ts#L9), [`storage.service.ts:36`](file:///c:/taecjlicmmadhubani/src/storage/storage.service.ts#L36), [`integration-manager.ts:81`](file:///c:/taecjlicmmadhubani/src/integrations/integration-manager.ts#L81) | Hardcoded strings used if `JWT_SECRET`, `INTEGRATIONS_MASTER_KEY`, or storage sign secret are unset. | Enforce startup environment validation: throw fatal error on boot if required secrets are absent or under 32 bytes outside test runner (`VITEST`). |
| **P1** | **Static MFA Test Bypass** | [`src/server/app.ts:403-409`](file:///c:/taecjlicmmadhubani/src/server/app.ts#L403-L409) | Accepts static 6-digit bypass code when `NODE_ENV !== "production"` for the demo secret. | Remove static bypass branch entirely from `src/server/app.ts`; generate genuine TOTP tokens inside integration test suites via `MfaService.generateTotpSecret()`. |
| **P1** | **Automatic Anonymous Registration on Page Load** | [`public/app.js:533-560`](file:///c:/taecjlicmmadhubani/public/app.js#L533-L560), [`public/app.js:2509`](file:///c:/taecjlicmmadhubani/public/app.js#L2509) | Every visitor triggers `POST /api/v1/auth/customer/register` (bcrypt cost 12) automatically; `/account` displays a hardcoded email. | Remove `setupInitialPatronSession()` auto-registration; use guest `localStorage` for anonymous cart/wishlist and prompt authentic login/registration at `/checkout` & `/account`, binding `/account` UI to `GET /api/v1/customer/profile`. |
| **P1** | **Missing KYC Private Document Download Route** | [`src/storage/storage.service.ts:58`](file:///c:/taecjlicmmadhubani/src/storage/storage.service.ts#L58), [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts) | `generateSignedDownloadUrl` builds `/api/v1/private-storage/download?...&sig=...` which has no Express handler and hits the SPA fallback. | Implement authenticated/signature-verified `GET /api/v1/private-storage/download` validating expiry, HMAC via `verifySignature()`, RBAC/ownership, canonical path containment (`key.startsWith('kyc/')`), and `X-Content-Type-Options: nosniff` + `Content-Disposition: attachment`. |
| **P1** | **Missing Rate Limiting Middleware** | [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts), [`.env.example:72-74`](file:///c:/taecjlicmmadhubani/.env.example#L72-L74) | `.env.example` defines limits, but Express mounts zero rate limiters. | Add tiered rate limiting: strict (e.g. 5–10 req/min/IP) on `/auth/admin/login`, `/auth/customer/login`, `/auth/customer/register`; moderate on `/checkout/create-order` and webhooks. |
| **P2** | **Session Management & Token Storage** | [`src/auth/session-manager.ts`](file:///c:/taecjlicmmadhubani/src/auth/session-manager.ts), [`public/app.js`](file:///c:/taecjlicmmadhubani/public/app.js) | 15m JWT tokens without refresh flow; `sessionStorage` used in browser. | Add DB-persisted sessions, `/api/v1/auth/refresh` with `HttpOnly; SameSite=Lax; Secure` refresh cookie, and global logout revoking all sessions. |
| **P2** | **Multi-Tenant Ownership & Input Validation** | [`src/guards/ownership.guard.ts`](file:///c:/taecjlicmmadhubani/src/guards/ownership.guard.ts), [`src/server/app.ts`](file:///c:/taecjlicmmadhubani/src/server/app.ts) | `OwnershipGuard` correctly throws 404 anti-enum, but checkout/product/fulfill routes lack centralized Zod schemas (`SellerOnboardingSchema` exists). | Apply strict `.strict()` Zod schemas to `reprice`, `create-order`, `seller/products`, and `seller/orders/:id/fulfill`. |
| **P2** | **Volatile Audit Logs** | [`src/database/repository.ts:51, 1796-1808`](file:///c:/taecjlicmmadhubani/src/database/repository.ts#L51) | `AuditLogger` sanitizes payloads & hashes IPs well, but events live in an in-memory array and UI reads `log.timestamp` instead of `log.createdAt`. | Persist `SecurityAuditEvent` to PostgreSQL (append-only) and align response/UI field (`createdAt`). |

---

## Section E — Frontend and API Contract

### Observed Frontend ↔ Backend Response/Request Mismatches

| Portal / View | Frontend File & Line | Frontend Expects / Sends | Backend Endpoint & Actual Shape (`src/server/app.ts` / `types/`) | Impact |
| :--- | :--- | :--- | :--- | :--- |
| **Customer Orders List** | [`app.js:2549-2554`](file:///c:/taecjlicmmadhubani/public/app.js#L2549-L2554) | Reads `ord.grandTotal`, `ord.items?.length` | `GET /api/v1/customer/orders` returns `CustomerOrderRecord` with `totalAmount` & `subOrders[]` | **Runtime Crash:** `ord.grandTotal.toLocaleString` throws `TypeError` |
| **Customer Order Detail** | [`app.js:2589-2622`](file:///c:/taecjlicmmadhubani/public/app.js#L2589-L2622) | Destructures `{ order, subOrders } = json.data`; reads `so.fulfilmentStatus`, `order.grandTotal`, `i.title` | `GET /api/v1/customer/orders/:id` (`L573`) returns flat `CustomerOrderRecord` (`data: order` with `order.subOrders`); uses `status`, `totalAmount`, `productName` | **Runtime Crash:** `order` is `undefined` |
| **Customer Account Overview** | [`app.js:2506-2510`](file:///c:/taecjlicmmadhubani/public/app.js#L2506-L2510) | Hardcodes `'patron.mithila@icm-madhubani.local'` | `GET /api/v1/customer/profile` returns `{ id, email, phone, role }` | Displays fake email instead of logged-in user |
| **Customer Returns** | [`app.js:2647-2678`](file:///c:/taecjlicmmadhubani/public/app.js#L2647-L2678) | Reads `o.grandTotal`, uses static `item_1`/`item_2`, pops `alert()` | No customer return API exists yet | Mock-only UI |
| **Seller Orders List** | [`app.js:2735-2740`](file:///c:/taecjlicmmadhubani/public/app.js#L2735-L2740) | Reads `o.fulfilmentStatus`, `o.payoutAmount`, checks `=== 'PENDING'` | `GET /api/v1/seller/orders` returns `FulfilmentSubOrderRecord` with `status` (`'PLACED'`), `netSellerAmount` | **Broken UI:** Status/payout render undefined; Fulfill button hidden |
| **Seller Order Fulfill** | [`app.js:2764-2767`](file:///c:/taecjlicmmadhubani/public/app.js#L2764-L2767) | Sends `{ trackingNumber, carrierName }` (omits `status`) | `PUT /api/v1/seller/orders/:id/fulfill` reads `{ status, carrierName, trackingNumber }` | **Data Corruption:** Sets `sub.status = undefined` |
| **Seller Catalogue & Inventory** | [`app.js:2778-2820`](file:///c:/taecjlicmmadhubani/public/app.js#L2778-L2820) | Reads global public `state.products` | Should consume `GET /api/v1/seller/products` | Exposes other sellers' products in workspace; hides seller's pending items |
| **Seller Settlements** | [`app.js:3134-3140`](file:///c:/taecjlicmmadhubani/public/app.js#L3134-L3140) | Reads `json.data.balance?.settledAmount`, `unearnedEscrowBalance`, `json.data.ledger` | `GET /api/v1/seller/settlements` (`L1114`) returns `{ currentBalance, currency, entries }` | **Broken UI:** Ledger table throws `.map` on `undefined` |
| **Seller Pricing & Admin Shipping** | [`app.js:3024`](file:///c:/taecjlicmmadhubani/public/app.js#L3024), [`index.html:1962`](file:///c:/taecjlicmmadhubani/public/index.html#L1962) | Hardcodes `12%`, `2999`, and `₹150` shipping fee | `GET /api/v1/admin/tax/policy` defaults `standardShippingFee` to **`₹250`** | Admin sees wrong shipping policy number (`₹150` vs `₹250`) |
| **Admin Audit Logs** | [`app.js:3521`](file:///c:/taecjlicmmadhubani/public/app.js#L3521) | Reads `log.timestamp` | `GET /api/v1/admin/audit-logs` returns `SecurityAuditEventRecord` with `createdAt` | Renders `"Invalid Date"` |

### Proposed Standardized API Contracts (Design Only — Not Implemented)

1. **Customer Account:**
   - `GET /api/v1/customer/profile` -> `{ success, data: { id, email, phone, displayName, role, addresses[] } }`
   - `GET/POST/PUT/DELETE /api/v1/customer/addresses` -> CRUD on `CustomerAddress` owned by `req.user.userId`
2. **Checkout & COD:**
   - `POST /api/v1/checkout/create-order` (Header: `Idempotency-Key: <uuid>`)
     - Request: `{ items: [{ variantId, quantity }], shippingAddress, paymentMethod: "COD" }` (online deferred)
     - Response `201`: `{ success: true, data: { id, orderNumber, orderStatus, paymentMethod, paymentStatus, totalAmount, taxAmount, shippingFee, subOrders: [...] } }`
3. **Order Tracking & Cancellation:**
   - `GET /api/v1/customer/orders` & `GET /api/v1/customer/orders/:id` -> Canonical `CustomerOrderRecord` (`totalAmount`, `orderStatus`, `paymentMethod`, `paymentStatus`, `subOrders: [{ id, subOrderNumber, sellerStoreName, fulfilmentStatus, codStatus, shipment: { carrierName, trackingNumber, status }, items: [{ productName, sku, sizeName, quantity, lineTotal }] }]`)
   - `POST /api/v1/customer/orders/:id/cancel` -> Pre-dispatch cancellation (`PLACED`/`PROCESSING` only)
4. **Seller Workspace:**
   - `GET /api/v1/seller/products` -> Seller-scoped products with variants, stock, `moderationStatus`, `taxVerificationStatus`, private `costPrice`
   - `GET /api/v1/seller/orders` -> Returns `status` (`FulfilmentStatus`), `netSellerAmount`, `codCollectionStatus`, `items`
   - `PUT /api/v1/seller/orders/:id/fulfill` -> Request `{ status: "PROCESSING" | "DISPATCHED" | "IN_TRANSIT", carrierName, trackingNumber }` (FSM validated)
   - `GET /api/v1/seller/settlements` -> `{ currentBalance, onHoldBalance, settledTotal, currency, entries: [...] }`
5. **Admin Governance & Product Moderation:**
   - `GET /api/v1/admin/sellers` -> Seller list + KYC document refs (`GET /api/v1/private-storage/download?...`) + action buttons (`APPROVED` / `REJECTED` / `MORE_INFO_REQUIRED` / `SUSPENDED`)
   - `POST /api/v1/admin/products/:id/moderation` & `POST /api/v1/admin/tax/products/:id/decision` -> Dual approval controls
   - `POST /api/v1/admin/cod/:subOrderId/reconcile` -> Records `{ action: "COLLECTED" | "RTO_RECEIVED", amountCollected, reference }`, separating delivery from cash collection & triggering ledger accrual
6. **Returns:**
   - `POST /api/v1/customer/returns` -> `{ subOrderId, items: [{ orderItemId, quantity }], reasonCode, remarks, refundMethodDetails }` (validates `DELIVERED` & 7-day window)
   - `POST /api/v1/seller/returns/:id/inspect` & `POST /api/v1/admin/returns/:id/decision` -> QC approval -> stock restock + refund/ledger debit execution

---

## Section F — Dependency-Aware Implementation Roadmap

> Online payment gateway selection & live integration are intentionally isolated in **Phase 11 (Final Pre-Launch Phase)** after COD, persistence, security, and portals are verified end-to-end.

```mermaid
flowchart LR
  P1["1. Critical Security\nRemediation"] --> P2["2. Database\nFoundation (Prisma)"]
  P2 --> P3["3. Backend Marketplace\n& FSM Engine"]
  P3 --> P4["4. Customer Portal\nContract & Auth UI"]
  P3 --> P5["5. Seller Portal\n& Inventory Fixes"]
  P3 --> P6["6. Admin Governance\n& KYC Fixes"]
  P3 --> P7["7. COD Reconciliation\n& Shipping Engine"]
  P4 & P5 & P6 & P7 --> P8["8. Returns, QC &\nCOD Refunds"]
  P8 --> P9["9. Performance &\nScale (500+ Stores)"]
  P9 --> P10["10. Production\nInfrastructure"]
  P10 --> P11["11. Final Online\nPayment Integration"]
```

1. **Stage 1 — Critical Security Remediation:** Remove client-side credentials (`app.js`), disable auto-admin/seller login, disable unconditional demo seeding & static MFA bypass, enforce required env secrets on boot, add Express rate limiting, mount KYC signed download route.
2. **Stage 2 — Database Foundation:** Install `@prisma/client` & `prisma`, finalize complete `prisma/schema.prisma` (all 25 entities as approved), generate & run migrations against PostgreSQL, refactor `FoundationRepository` to PostgreSQL transactions with atomic stock & ledger locks.
3. **Stage 3 — Backend Marketplace Engine:** Add checkout `Idempotency-Key`, strict `FulfilmentSubOrder` FSM transitions, fix `cancelSubOrder` unpaid-debit bug, add customer pre-dispatch cancel route, and add Zod request schemas across all routes.
4. **Stage 4 — Customer Portal:** Replace `setupInitialPatronSession` with authentic Customer Login/Register & saved addresses UI, fix `renderAccountOrders` & `renderAccountOrderDetail` contract mismatches, wire dynamic policy thresholds (preserving existing Phase 2.4 homepage).
5. **Stage 5 — Seller Portal:** Wire Seller Login modal, connect Catalogue/Inventory tables to `GET /api/v1/seller/products`, fix Seller Orders field mapping & `DISPATCHED` status payload, sync Seller Settlements UI.
6. **Stage 6 — Admin Portal:** Wire Admin Login + TOTP UI, add Seller KYC Review/Approval UI + Audit log `createdAt` fix + Tax Policy display reconciliation (resolve ₹150 vs ₹250 shipping copy with owner sign-off; commission stays 12% unless explicitly approved).
7. **Stage 7 — COD & Shipping Operations:** Persist `paymentMethod = COD`, create `CodCollection` + `Shipment` tracking records, move COD `SALE_CREDIT` ledger trigger strictly from order placement to confirmed cash collection/remittance, implement `DELIVERY_FAILED -> RTO_INITIATED -> RTO_RECEIVED` stock recovery.
8. **Stage 8 — Returns & Support:** Implement `ReturnRequest` / `ReturnItem` DB models and APIs, 7-day post-delivery eligibility validation, Seller/Admin QC inspection workflow, restock on verified receipt, and COD bank/UPI refund capture & payout tracking.
9. **Stage 9 — Performance & Scalability (500+ Stores Target):** Add DB pagination (`cursor`/`limit`/`offset`) on `/api/v1/products`, `/api/v1/sellers`, `/api/v1/admin/*`, composite DB indexes, search optimization, and asset caching headers.
10. **Stage 10 — Production Infrastructure:** Replace `LocalProtectedStorageProvider` with live AWS SDK S3/R2 driver (`S3StorageProvider`), integrate asynchronous notification queue (Resend/SMTP), structured observability, health readiness probe, and CI/CD staging deployment pipeline.
11. **Stage 11 — Final Online Payment Integration (Pre-Launch Only):** Select production payment partner, implement outbound initiation, live Transaction Status API verification, automated online refund API calls, and switchable checkout flow behind Super Admin Integrations Control Center.

---

## Section G — Risk Register & Ordered Implementation Tasks

### Comprehensive Risk Register

| Risk ID | Severity | Affected Module | Business Impact | Technical Impact | Dependencies | Approval Required? | Proposed Mitigation |
| :--- | :---: | :--- | :--- | :--- | :--- | :---: | :--- |
| **RISK-01** | **Critical** | `public/app.js` / Auth | Unauthorized full admin & seller portal takeover | Hardcoded credentials & static TOTP in public browser bundle | None | No | Remove immediately in Stage 1; replace with interactive auth forms + strict server secret enforcement |
| **RISK-02** | **Critical** | `src/database/repository.ts` | Total loss of orders, stock, KYC & seller ledgers on restart | In-memory `Map` storage; Prisma disconnected | Stage 1 (no demo leaks) | Yes (DB provisioning) | Migrate to PostgreSQL via Prisma `$transaction` & row locks in Stage 2 |
| **RISK-03** | **Critical** | Checkout & Ledger (`app.ts:514`, `repository.ts`) | Platform pays sellers cash for undelivered/RTO COD orders | COD marked `PAID` on creation; no `CodCollection` entity | Stage 2 & 3 | Yes (COD accounting sign-off) | Introduce `CodCollection` entity; credit ledger only after verified cash collection |
| **RISK-04** | **High** | Checkout & Inventory (`repository.ts:1405`) | Overselling luxury single-piece items; duplicate charges/orders | Check-then-act stock loop without DB lock or `Idempotency-Key` | Stage 2 | No | Enforce `Idempotency-Key` unique constraint + atomic `WHERE availableStock >= qty` |
| **RISK-05** | **High** | Seller & Customer Portal UI (`app.js`) | Sellers cannot manage/ship orders; customers crash viewing orders | 10+ field mismatches (`grandTotal`, `fulfilmentStatus`, global products leak) | Stage 3 | No | Align frontend mappers & backend DTO contracts with automated Supertest/E2E checks |
| **RISK-06** | **High** | Auth & Infrastructure | Brute-force credential attacks & bcrypt DoS on page load | No rate limiter; auto-registration on visit; MFA static bypass | Stage 1 | No | Mount rate limiting; remove static MFA bypass; use guest local bag until login |
| **RISK-07** | **High** | Admin/Customer Policy UI | Customer/admin confusion over ₹150 vs ₹250 shipping fee | `index.html:1962` shows `₹150`, backend defaults `250` | Stage 3 | Yes (Policy confirmation) | Confirm canonical ₹150 vs ₹250 with owner; drive all UI from `GET /admin/tax/policy` |
| **RISK-08** | **Medium** | Returns & Refunds (`app.js:2634`) | Unfulfilled 7-day return promises; manual off-platform disputes | Placeholder UI with `alert()`; no DB models or COD refund flow | Stage 2, 7 | Yes (Return/QC policy) | Build `ReturnRequest`/`ReturnItem` workflow with QC restock & COD payout flow |
| **RISK-09** | **Medium** | KYC Storage (`storage.service.ts`) | Broken KYC document downloads in Admin/Seller portals | Signed URL targets unmounted `/api/v1/private-storage/download` | Stage 1 | No | Implement verified download route & production S3/R2 driver in Stages 1 & 10 |
| **RISK-10** | **Low/Deferred** | Payment Integrations (`paytm.provider.ts`) | Premature payment coupling before COD/DB stability | Paytm live calls simulated (`PTM_TXN_*`); other providers stubs | Stage 1–10 | Yes (Pre-launch sign-off) | Explicitly defer to Stage 11 (Final Pre-Launch Phase) |

### Ordered Implementation Task Backlog

| Task ID | Objective | Files / Modules Expected | Dependencies | Acceptance Criteria | Testing Requirements | Rollback Considerations |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **IMPL-01** | **Security & Secret Hardening:** Remove exposed credentials/auto-login from `app.js`, add Login/MFA UI, gate demo seed, remove MFA bypass, fail-fast on missing env secrets, add rate limiting & `/api/v1/private-storage/download`. | `public/app.js`, `public/index.html`, `src/index.ts`, `src/server/app.ts`, `src/auth/token.service.ts`, `src/integrations/integration-manager.ts`, `src/storage/storage.service.ts` | None | Zero hardcoded passwords in `public/`; unauthenticated `/admin` & `/seller` prompt login; missing `JWT_SECRET` aborts non-test boot; rate limits return HTTP 429; KYC download works cleanly. | Auth, MFA, RBAC, storage download Vitest suites + Puppeteer portal login check. | Keep previous auth UI branch state; env flag to enable dev seed strictly locally. |
| **IMPL-02** | **PostgreSQL & Prisma Schema Foundation:** Install Prisma dependencies, model all core & commerce tables (Users, Catalog, Variants, Inventory, Orders, SubOrders, CodCollection, Ledger, Returns, Shipments, Audit), run migrations. | `package.json`, `prisma/schema.prisma`, `prisma/migrations/*` | IMPL-01 | `prisma migrate deploy` succeeds cleanly; all check/unique constraints (`sku`, `orderNumber`, non-negative stock) enforced in PostgreSQL. | Schema migration dry-run against clean local/staging Postgres instance. | Reversible via Prisma migration rollback / snapshot restore before cutover. |
| **IMPL-03** | **Transactional Repository Migration:** Implement PostgreSQL-backed `FoundationRepository` using `prisma.$transaction`, atomic stock decrements, and serialized ledger entries. | `src/database/repository.ts` (or `src/database/prisma-repository.ts`), `src/index.ts` | IMPL-02 | Restarting server preserves all users, sellers, products, stock, orders, and ledgers; concurrent checkout stress test causes zero negative stock. | Full 8 Vitest suites run against PostgreSQL + concurrency double-buy test. | Repository interface preserves fallback switch in `createApp({ repo })`. |
| **IMPL-04** | **Order FSM, Idempotency & Contract Alignment:** Add `Idempotency-Key` on checkout, Zod DTO validation, strict `FulfilmentSubOrder` FSM, customer pre-dispatch cancel, fix unpaid-cancel ledger bug, and align `app.js` customer/seller/admin field mappings. | `src/server/app.ts`, `src/guards/mass-assignment.guard.ts`, `src/database/repository.ts`, `public/app.js`, `public/index.html` | IMPL-03 | Duplicate `Idempotency-Key` returns original order without extra stock deduction; Customer Order History/Detail, Seller Catalog/Inventory/Orders/Settlements, Admin Sellers/Audit UI all render live DB data cleanly. | Supertest API contract tests + Puppeteer E2E across Customer, Seller, Admin portals. | Feature-complete backend/UI commit revertible cleanly; idempotency additive. |
| **IMPL-05** | **COD Accounting & Shipping Lifecycle:** Persist `paymentMethod`, implement `CodCollection` & `Shipment` records, defer COD `SALE_CREDIT` until cash remittance, add `DELIVERY_FAILED` / `RTO` restock & reconciliation API + Admin UI. | `src/types/marketplace.ts`, `src/database/repository.ts`, `src/server/app.ts`, `public/app.js`, `public/index.html` | IMPL-04 | COD orders remain `PENDING` at placement & dispatch; marking `DELIVERED` does not credit seller until COD reconciled `COLLECTED`; RTO restores `availableStock` with ₹0 seller credit. | Dedicated COD + RTO accounting test suite verifying ledger balances across all branches. | Additive columns/tables; existing online flow isolated. |
| **IMPL-06** | **Policy UI Alignment & Returns/QC Engine:** Reconcile Admin policy UI (pending owner sign-off on ₹150 vs ₹250 shipping; 12% commission unchanged), implement `ReturnRequest`/`ReturnItem` APIs, 7-day validation, QC restock, and COD refund workflow. | `src/server/app.ts`, `src/database/repository.ts`, `public/app.js`, `public/index.html` | IMPL-05 | Returns require `DELIVERED` within 7 days; restock occurs only after `QC_PASSED`; COD refund captures customer bank/UPI and reconciles ledger debit. | Return eligibility, QC restock, and refund ledger Vitest suite + UI verification. | Self-contained Returns router and modal. |
| **IMPL-07** | **Catalog Scalability (500+ Stores), S3 & Observability:** Add DB pagination & indexed filtering on public & admin listings, wire real AWS SDK `S3StorageProvider`, transactional `INotificationService`, and DB `/health` check. | `src/server/app.ts`, `src/database/repository.ts`, `src/storage/storage.service.ts`, `src/integrations/*` | IMPL-06 | Storefront supports paginated search across hundreds of sellers with zero full-table scans; KYC uploads persist to encrypted S3/R2 bucket. | Load/pagination verification tests + S3 mock/sandbox upload test. | Pagination backward-compatible via default query params; storage abstracted behind `IStorageProvider`. |
| **IMPL-08** | **Final Pre-Launch Online Payment Integration (Deferred):** Integrate production gateway APIs (Paytm live initiation, server-to-server `txstatus` query, automated refunds) and checkout redirect UX. | `src/payments/*`, `src/server/app.ts`, `public/app.js` | IMPL-01 through IMPL-07 | Live staging gateway transactions initiate, redirect, verify server-to-server, handle webhooks idempotently, and process refunds cleanly. | End-to-end staging sandbox payment + webhook replay + refund suite. | Controlled via `IntegrationManager` active provider toggle & COD fallback. |

---

## Final Verification

- **No existing project files modified:** Confirmed via `git status --short` — zero edits made to any source file, frontend asset, test, or configuration.
- **No dependencies installed & no migrations executed:** Confirmed (`package.json`, `package-lock.json`, and `prisma/` remain untouched).
- **No financial policies changed & no payment integration activated:** Confirmed (`12%` commission policy and deferred gateway status remain untouched).
- **Pre-existing Git changes preserved:** All uncommitted Phase 2.4 work in `public/app.css`, `public/app.js`, and `public/index.html` plus pre-existing untracked files remain intact.
- **Newly Created File:** [`docs/phase_2_5_1_task_03_target_architecture_and_implementation_plan.md`](file:///c:/taecjlicmmadhubani/docs/phase_2_5_1_task_03_target_architecture_and_implementation_plan.md).
