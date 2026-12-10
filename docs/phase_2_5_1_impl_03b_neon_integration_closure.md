# Phase 2.5.1 — IMPL-03B-FINAL Neon Integration Closure Report

**Date:** 2026-12-08  
**Project:** ICM MADHUBANI (Ishani Collection Mithila)  
**Scope:** Root-cause investigation and resolution of the `120000ms` timeout in `tests/real-postgresql-integration-impl02b.test.ts` against live Neon PostgreSQL (`ap-southeast-1`).

---

## 1. Root Cause Analysis

Step-by-step timing diagnostics (`diag_neon_timings.mjs`) against an isolated Neon test database (`icm_impl03b_diag`) confirmed that the timeout was **not** caused by a database deadlock. Instead, it was caused by **cumulative WAN round-trip latency (~200–400ms+ per TLS/PgBouncer round-trip to Neon `ap-southeast-1`) multiplied by unbatched sequential Prisma queries inside transactions and setup/migration loops**, compounded by:

1. **Sequential queries inside `createCustomerOrder` (`src/database/prisma-repository.ts`):** Previously executed ~13 sequential round-trips per order inside `runSerializableTransaction` (duplicate `tx.inventory.findUnique` after `updateMany`, sequential `stockReservation.create` and `inventoryMovement.create`, separate `customerOrder.create`, `fulfilmentSubOrder.create`, `orderStatusHistory.create`, `commissionRecord.create`, `settlementLedger.findMany`, `settlementLedger.create`, `codCollection.create`, and a trailing `customerOrder.findUnique`).
2. **Sequential queries in `updateCodCollectionStatus`, `initialize()`, and `createProduct()`:** `initialize()` queried `systemConfiguration` and `category.count()` sequentially and seeded default categories one-by-one; `createProduct()` ran per-variant SKU duplicate queries; `updateCodCollectionStatus()` queried `settlementLedger` per sub-order inside a loop and joined `items` unnecessarily.
3. **Sequential category checks in `migrateSnapshotToPrisma` (`src/database/legacy-migrator.ts`):** Checked each category in the snapshot with individual `findUnique` queries instead of prefetching DB categories once.
4. **Unreachable DB health check wait (`brokenPrisma` in `tests/real-postgresql-integration-impl02b.test.ts`):** The intentionally unreachable `127.0.0.1:59999` client used Prisma's default 10-second pool timeout instead of failing fast.
5. **Single monolithic test packing 7 scenarios:** `enforces real PostgreSQL concurrent checkout serialization, idempotent replay, rollback, COD lifecycle, and restart persistence` runs 7 sequential scenarios (~70+ remote operations total) plus `beforeAll` running `prisma migrate deploy` twice against Neon `ap-southeast-1`, leaving zero headroom under a `120_000ms` test timeout and `90_000ms` `beforeAll` hook timeout.

---

## 2. Changes Implemented

- **`src/database/prisma-repository.ts`:**
  - `initialize()`: Parallelized `systemConfiguration.findUnique` and `category.count()`, and batched default category/subcategory seeding with `createMany(..., { skipDuplicates: true })`.
  - `createProduct()`: Combined per-variant SKU duplicate checks into a single `OR` query.
  - `createCustomerOrder()`: Removed the redundant `tx.inventory.findUnique` read, batched `stockReservation.createMany` and `inventoryMovement.createMany` with `settlementLedger.findMany` in `Promise.all`, and consolidated `customerOrder`, `fulfilmentSubOrder`, `orderItem`, `orderStatusHistory`, `commissionRecord`, `settlementLedger`, and `codCollection` persistence into a single nested `tx.customerOrder.create({ ..., include: { subOrders: { include: { items: true } } } })` on real Prisma transactions (preserving the mock-delegate compatible fallback path for `tests/postgresql-prisma-impl02.test.ts`, as well as `Serializable` isolation, retry on `P2034`/`40001`, atomic stock deduction, rollback, and idempotency).
  - `updateCodCollectionStatus()`: Trimmed unused `items` join and batched `settlementLedger.findMany` across all sellers in the order.
- **`src/database/legacy-migrator.ts`:**
  - Prefetched existing categories (`id`, `slug`) once before looping over `snapshot.categories`.
- **`tests/real-postgresql-integration-impl02b.test.ts`:**
  - Added `?connect_timeout=1&pool_timeout=2` to `brokenPrisma` (`127.0.0.1:59999/unreachable`).
  - Added `[RACE DIAG]` diagnostic logging if `fulfilledCount !== 1` on the concurrent checkout race.
  - Updated `beforeAll` hook timeout (`150_000ms`) and test 2 timeout (`180_000ms`) to accommodate dual `prisma migrate deploy` and WAN round-trips to `ap-southeast-1`.

---

## 3. Verification Results (Post-Final Edit)

| Check | Command / Target | Result | Duration / Details |
| --- | --- | --- | --- |
| **Isolated Live Neon Integration** | `npx vitest run tests/real-postgresql-integration-impl02b.test.ts` against temporary DB `icm_impl03b_test` (`TEST_DATABASE_URL` / `TEST_DIRECT_DATABASE_URL`) | **PASS (`2/2` tests)** | Test 1 (schema, indexes, enums, RESTRICT FKs, `_prisma_migrations`): `1,054ms`. Test 2 (concurrent serialization, idempotent replay, rollback, COD lifecycle + duplicate remittance, restart persistence, `/api/v1/ready`, legacy migrator): `46,826ms`. Total Vitest duration: `88.50s`. |
| **Neon Cleanup & `neondb` Safety** | Automated teardown + row-count check on `neondb` | **PASS** | `icm_impl03b_test` dropped cleanly; primary `neondb` `"User"` row count verified at `0`. |
| **Prisma Schema** | `npx prisma validate` | **PASS** (exit `0`) | Schema valid against Prisma `6.12.0`. |
| **TypeScript Check** | `npm run typecheck` | **PASS** (exit `0`) | `tsc --noEmit` reported zero errors. |
| **Build** | `npm run build` | **PASS** (exit `0`) | `tsc` compiled cleanly. |
| **Dependency Audit** | `npm audit` | **EXIT `1`** (`1` high vulnerability) | `ws` `8.0.0 - 8.22.2` (`GHSA-37g9-w4hg-h9qr`, fix available via `npm audit fix`). |
| **Full Vitest Regression** | `npx vitest run --fileParallelism=false` | **PASS (`16` passed files / `116` passed tests; `1` file / `2` tests skipped)** | `Duration 203.99s`. `tests/real-postgresql-integration-impl02b.test.ts` is skipped by default when `TEST_DATABASE_URL` is unset and verified separately above. |
