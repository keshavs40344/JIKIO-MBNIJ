# ICM MADHUBANI — Phase 2.5.1 IMPL-02: PostgreSQL & Complete Prisma Database Migration Report

**Project:** ICM MADHUBANI (Ishani Collection Mithila)  
**Phase / Task:** Phase 2.5.1 — IMPL-02 (PostgreSQL & Complete Prisma Database Migration)  
**Date:** 2026-11-12  
**Branch:** `feat/phase-2-homepage-merchandising`

---

## 1. Executive Summary

IMPL-02 migrates the ICM Madhubani marketplace persistence architecture from volatile process-local `Map` / array storage (`FoundationRepository`) to a full relational PostgreSQL + Prisma schema (`45` models, `18` enums across `981` lines of schema definition), transactional `PrismaMarketplaceRepository`, environment-gated persistence selection (`createMarketplaceRepository`), fail-fast production `DATABASE_URL` validation, and an idempotent legacy snapshot migration utility (`exportFoundationSnapshot` / `migrateSnapshotToPrisma`).

All prior Phase 2.4 storefront merchandising work and IMPL-01A through IMPL-01E security hardening controls—plus existing financial rules (`12%` platform commission, `0%/5%/12%/18%/28%` GST slabs, shipping thresholds, and Paytm HMAC verification)—were preserved intact.

> [!IMPORTANT]
> **Environment Disclosure (Local Windows Host):** No PostgreSQL daemon (`psql`, `pg_isready`, PostgreSQL service, or Docker container) is installed in this execution environment (`DATABASE_URL` / `TEST_DATABASE_URL` unset). Therefore, `npx prisma validate`, `npx prisma generate`, SQL migration DDL generation (`42,038` bytes via `prisma migrate diff`), TypeScript compilation (`tsc --noEmit` & `tsc`), dependency audit (`0` vulnerabilities), and the `14`-suite / `107`-test Vitest regression suite executed cleanly, while `PrismaMarketplaceRepository` persistence, transactions, concurrency serialization, and legacy migration idempotency ran against `TransactionalPrismaDelegateHarness` (an in-process transactional `PrismaClient` delegate) rather than a live PostgreSQL TCP socket. Live `prisma migrate deploy` execution against PostgreSQL remains to be run on a provisioned PostgreSQL instance.

---

## 2. Database & Prisma Architecture

### 2.1 Installed Toolchain
- `prisma`: `^6.12.0` (`devDependencies`)
- `@prisma/client`: `^6.12.0` (`dependencies`)
- Generated client output: `node_modules/@prisma/client` (verified via `npx prisma generate`)
- Security audit (`npm audit`): `0 vulnerabilities`

### 2.2 Schema Coverage (`prisma/schema.prisma`)
The complete PostgreSQL schema spans **45 models** and **18 enums** (`981` lines):

| Domain | Models Implemented |
| :--- | :--- |
| **Identity, RBAC & Sessions** | `User`, `CustomerProfile`, `AdminProfile`, `Session`, `MfaFactor`, `MfaRecoveryMetadata` |
| **Seller Onboarding & Private KYC** | `SellerProfile`, `SellerApplication`, `SellerVerification`, `SellerDocument` |
| **Catalog, Taxonomy & Tax Governance** | `Category`, `Subcategory`, `Brand`, `Product`, `ProductImage`, `ProductAttribute`, `ProductTaxConfig`, `ProductModerationRecord`, `ProductVariant` |
| **Inventory & Reservations** | `Inventory`, `InventoryMovement`, `StockReservation` |
| **Shopping Cart, Wishlist & Addresses** | `Cart`, `CartItem`, `Wishlist`, `WishlistItem`, `Address` |
| **Orders, Payments, COD & Fulfilment** | `CustomerOrder`, `FulfilmentSubOrder`, `OrderItem`, `OrderStatusHistory`, `PaymentTransaction`, `CodCollection`, `Shipment`, `ShipmentTrackingEvent` |
| **Financial Ledger, Settlements & Refunds** | `SettlementLedger`, `CommissionRecord`, `SellerSettlement`, `RefundRecord` |
| **Returns, Support, Governance & Comms** | `ReturnRequest`, `ReturnItem`, `CustomerSupportTicket`, `SecurityAuditEvent`, `Notification`, `SystemConfiguration` |

---

## 3. Financial Precision, Referential Integrity & Retention

- **Exact Monetary & Tax Precision:** Every currency amount (`unitPrice`, `lineTotal`, `subtotalAmount`, `taxAmount`, `shippingFee`, `totalAmount`, `commissionAmount`, `netSellerAmount`, `expectedAmount`, `collectedAmount`, `balanceAfter`, `amount`, `mrp`, `price`, `costPrice`) uses `@db.Decimal(12, 2)` -> `DECIMAL(12,2)` in SQL (`32` decimal columns). Tax/commission rates (`approvedGstRate`, `proposedGstRate`, `gstRate`, `commissionRate`) use `@db.Decimal(5, 4)`.
- **Retention & `ON DELETE RESTRICT`:** `37` foreign-key constraints enforce `onDelete: Restrict` across financial ledger entries, orders, sub-orders, order items, seller profiles, KYC documents, tax configs, commission records, settlements, refunds, and returns so historical commerce and tax records cannot be silently cascade-deleted.
- **Uniqueness & Anti-Duplication Constraints:** `User.email`, `Session.tokenHash`, `SellerProfile.userId`, `SellerProfile.storeSlug`, `SellerDocument.privateStorageKey`, `Category.slug`, `Product.slug`, `ProductVariant.sku`, `Inventory.variantId`, `CustomerOrder.orderNumber`, `CustomerOrder.idempotencyKey`, `FulfilmentSubOrder.subOrderNumber`, `Shipment.subOrderId`, `CodCollection.orderId`, `CommissionRecord.subOrderId`, `SellerSettlement.ledgerEntryId`, plus compound uniqueness on `(productId, version)` in `ProductTaxConfig` and `(productId, attributeKey)` in `ProductAttribute`.
- **Audit Indexing:** `SecurityAuditEvent` indexes `(actorId, createdAt)` and `(action, createdAt)` for bounded, chronologically ordered admin audit retrieval; `ipHash` stores hashed IPs without raw client secrets.

---

## 4. Migration Artifacts & Deployment Strategy

Generated non-destructive PostgreSQL migration artifacts:
1. `prisma/migrations/migration_lock.toml` (`provider = "postgresql"`)
2. `prisma/migrations/20261112000000_init_marketplace_schema/migration.sql` (`42,038` bytes: `45` `CREATE TABLE`, `18` `CREATE TYPE`, `82` indexes, `37` `ON DELETE RESTRICT` rules, zero `DROP TABLE` statements)

### Production Migration Commands
Once `DATABASE_URL` points to the target PostgreSQL database:
```bash
npx prisma migrate deploy
npx prisma generate
```
*(In local development with a running empty dev DB, use `npx prisma migrate dev`.)*

---

## 5. Repository Contract & PostgreSQL Implementation

- **`src/database/repository.interface.ts` (`IMarketplaceRepository`):** Clean shared repository interface matching all `60` original `FoundationRepository` public methods plus optional PostgreSQL lifecycle hooks (`initialize`, `disconnect`, `ping`, `findOrderByIdempotencyKey`).
- **`src/database/marketplace-helpers.ts`:** Shared deterministic validation, policy patching, `assertFulfilmentTransition`, `computeLedgerBalance`, `computeRepricedCartFromLookup`, default category definitions, and guarded dev demo user builders (preventing duplicated business logic between `FoundationRepository` and `PrismaMarketplaceRepository`).
- **`src/database/repository.ts` (`FoundationRepository`):** Updated to `implements IMarketplaceRepository`, added `idempotencyKey` tracking on in-memory checkout, converted `findVariantsByProductId` to async matching the repository contract, and exposed `exportMigrationSnapshot()`.
- **`src/database/prisma-repository.ts` (`PrismaMarketplaceRepository`):** Full Prisma-backed implementation featuring:
  - Interactive `$transaction` wraps for user/MFA creation, seller onboarding + verification logs, product + variant + `Inventory` + `InventoryMovement` writes, tax decision versioning (`ProductTaxConfig.isCurrent` supersession), order cancellation reversals, and payouts.
  - Serializable isolation (`Prisma.TransactionIsolationLevel.Serializable`) on `createCustomerOrder` and `disburseSellerPayout`.
  - Conditional atomic inventory decrement (`inventory.updateMany({ where: { variantId, availableStock: { gte: qty } }, data: { availableStock: { decrement: qty }, version: { increment: 1 } } })`) that aborts and rolls back the entire multi-item order if any SKU hits `count === 0`.
  - Conditional ledger accrual: online (`PAYTM`) orders placed as `PENDING` create `StockReservation` (`ACTIVE`) and **zero** `SALE_CREDIT` rows until `confirmOrderPayment` verifies payment; duplicate payment callbacks are idempotent (`isDuplicate: true`).
  - `CodCollection` lifecycle persistence (`PENDING_COLLECTION` -> `COLLECTED_BY_COURIER` / `REMITTED_TO_PLATFORM` / `FAILED_RTO`) via `updateCodCollectionStatus`.
  - Encrypted MFA ciphertext persistence via `MfaService.encryptSecret` across `User.mfaSecretEncrypted` and `MfaFactor.secretEncrypted`.

---

## 6. Runtime Selection & Fail-Fast Production Configuration

- **`src/config/security-config.ts`:** Added `isPlaceholderDatabaseUrl`, `resolveDatabaseUrl`, and production validation inside `validateRuntimeSecurityConfig`.
  - When `NODE_ENV=production` / `APP_ENV=production`: missing, invalid-scheme, missing-password, or placeholder `DATABASE_URL` throws `SecurityConfigurationError` (`MISSING_DATABASE_URL`, `INVALID_DATABASE_URL`, `INSECURE_DATABASE_URL`) **without echoing connection credentials**.
- **`src/database/repository-factory.ts` (`createMarketplaceRepository`):** Automatically selects `PrismaMarketplaceRepository` (`backend: "postgres"`) whenever a valid `DATABASE_URL` is configured (mandatory in production), and only falls back to `FoundationRepository` (`backend: "memory"`) in non-production local dev/tests when `DATABASE_URL` is unset.
- **`src/index.ts` & `src/server/app.ts`:**
  - `bootstrapServerApplication` wires `createMarketplaceRepository(env)`, calls `repo.initialize?.()`, logs persistence backend at startup, and calls `repo.disconnect?.()` during graceful `SIGINT`/`SIGTERM` shutdown.
  - `/api/v1/ready` performs `repo.ping()` (`SELECT 1` on PostgreSQL) and returns `503 degraded` (`postgresql_unreachable`) if the database is unreachable.
  - `/api/v1/checkout/create-order` checks persisted `repo.findOrderByIdempotencyKey` when the in-memory idempotency cache misses (e.g., across restarts) and passes `{ idempotencyKey, paymentMethod }` to `repo.createCustomerOrder`.

---

## 7. Legacy Snapshot Export & Idempotent Migrator (`src/database/legacy-migrator.ts`)

- **`exportFoundationSnapshot(repo)`:** Captures categories, users (already hashed/encrypted), seller profiles, KYC documents, products, variants, orders, payment transactions, ledger entries, and sanitized audit events without exporting transient sessions or plaintext secrets.
- **`migrateSnapshotToPrisma(snapshot, targetRepo, { dryRun, migratePolicyConfig })`:**
  - Supports dry-run validation (`dryRun: true`) with zero DB writes.
  - Migrates in dependency order (`Categories -> Users -> SellerProfiles -> SellerDocuments -> Products & Variants & TaxConfig -> Orders & SubOrders -> PaymentTransactions -> SettlementLedger -> SecurityAuditEvents`).
  - Validates inputs (emails, positive variant prices, MRP >= price, foreign-key references) and records invalid rows into `rejectedRecords` without aborting valid records.
  - Preserves existing safe IDs/SKUs/order numbers and skips pre-existing rows idempotently (`skippedDuplicate`) across repeated runs.

---

## 8. Verification Results

Executed after the final edit:

| Check | Command | Outcome | Notes |
| :--- | :--- | :--- | :--- |
| Prisma Schema Validation | `npx prisma validate` *(with synthetic `DATABASE_URL` for CLI config validation)* | **Passed** | `The schema at prisma\schema.prisma is valid 🚀` |
| Prisma Client Generation | `npx prisma generate` | **Passed** | `@prisma/client` v6.12.0 generated |
| TypeScript Check | `npm run typecheck` (`tsc --noEmit`) | **Passed (Exit 0)** | 0 errors |
| Production Build | `npm run build` (`tsc`) | **Passed (Exit 0)** | Compiled `dist/` cleanly |
| Dependency Security Audit | `npm audit` | **Passed** | `found 0 vulnerabilities` |
| Full Regression Suite | `npx vitest run --pool=threads --maxConcurrency=1` | **Passed (Exit 0)** | **14 / 14 test files passed, 107 / 107 tests passed** |

> [!NOTE]
> `tests/postgresql-prisma-impl02.test.ts` (7 tests) verified schema & migration SQL invariants, fail-fast production `DATABASE_URL` validation, cross-restart persistence, atomic multi-item checkout rollback, concurrent last-unit contention (`Promise.allSettled`), cross-restart idempotent checkout replay via HTTP `/api/v1/checkout/create-order` & `/api/v1/ready`, COD collection states, seller/admin RBAC + sub-order cancellation ledger reversal, and repeatable legacy snapshot migration **using `TransactionalPrismaDelegateHarness`** because PostgreSQL is not installed on this local machine.

---

## 9. Unresolved Operational Gaps (Actionable Before Staging/Prod Cutover)

1. **Live PostgreSQL Integration Pass:** Provision PostgreSQL and execute `npx prisma migrate deploy`, then point `TEST_DATABASE_URL` / `DATABASE_URL` at a test PostgreSQL database to run integration verification against real TCP Postgres MVCC locks (`P2034` retry behavior under concurrent serializable transactions).
2. **Synchronous Startup `initialize()` Guarantee:** `bootstrapServerApplication(env)` keeps its synchronous return signature for existing test compatibility; when starting the HTTP server directly (`src/index.ts` CLI entrypoint), `await repo.initialize?.()` runs before `app.listen(...)`. Any future worker entrypoint should likewise call `await repo.initialize?.()`.
3. **Cart / Wishlist / Returns / Notification Endpoints (`IMPL-03+`):** Database models (`Cart`, `CartItem`, `Wishlist`, `WishlistItem`, `Address`, `ReturnRequest`, `ReturnItem`, `CustomerSupportTicket`, `Notification`) are now in place in `prisma/schema.prisma`; interactive REST APIs and UI panels remain scheduled for subsequent roadmap phases (`IMPL-03` onward).
