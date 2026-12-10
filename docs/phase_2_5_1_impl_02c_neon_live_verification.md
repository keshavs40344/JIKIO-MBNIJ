# ICM MADHUBANI — Phase 2.5.1 IMPL-02C: Live Neon PostgreSQL Connection & Migration Verification Report

**Project:** ICM MADHUBANI (Ishani Collection Mithila)  
**Database Provider:** Neon Serverless PostgreSQL (`ap-southeast-1` AWS Singapore)  
**ORM / Schema Compatibility:** Prisma `6.12.0` (`@prisma/client` + `prisma` CLI)  
**Date:** 2026-11-12  
**Branch:** `feat/phase-2-homepage-merchandising`

---

## 1. Security Compliance Summary

- All live connection verification executed strictly using `.env` environment variables (`DATABASE_URL` and `DIRECT_URL`), with `.env` excluded by [.gitignore](file:///c:/taecjlicmmadhubani/.gitignore#L7).
- Zero database passwords, tokens, or raw connection URIs were printed to terminal output, source files, test assertions, or documentation reports.
- Target database `neondb` was verified empty (`0` tables in `public`) prior to executing `npx prisma migrate deploy`, leaving `neondb` clean (`0` demo/test rows inserted).
- Real integration tests executed inside an ephemeral, isolated database (`icm_impl02c_test`) created solely for test verification and dropped immediately afterward (`DROP DATABASE IF EXISTS "icm_impl02c_test"`).

---

## 2. Live Neon Connectivity & Endpoint Verification

Both Neon endpoints were verified directly via `PrismaClient`:

| Endpoint Role | Host Type | SSL Client Config | Internal Proxy Observation (`pg_stat_ssl`) | Database / Schema / User |
| :--- | :--- | :--- | :--- | :--- |
| **`DATABASE_URL`** (Runtime App) | Neon pooled (`-pooler.ap-southeast-1.aws.neon.tech`) | `sslmode=require&channel_binding=require` | Client-to-Neon proxy uses TLS (`sslmode=require`); internal proxy-to-compute loopback reports `pg_stat_ssl.ssl = false` | `neondb` / `public` / `neondb_owner` (`rolcreatedb: true`) |
| **`DIRECT_URL`** (Prisma CLI Migrations) | Neon direct (`.ap-southeast-1.aws.neon.tech`) | `sslmode=require&channel_binding=require` | Client-to-Neon proxy uses TLS (`sslmode=require`); internal proxy-to-compute loopback reports `pg_stat_ssl.ssl = false` | `neondb` / `public` / `neondb_owner` |

- **PostgreSQL Server Version:** `PostgreSQL 18.6 (ac70818) on aarch64-unknown-linux-gnu, compiled by gcc (Ubuntu 13.3.0-6ubuntu2~24.04.1) 13.3.0, 64-bit`

---

## 3. Migration Status & Deployment Results (`neondb`)

1. **Pre-Deploy Inspection (`npx prisma migrate status`):**
   - `publicTables: []` (`0` existing tables or business data)
   - Detected `1` unapplied migration: `20261112000000_init_marketplace_schema`
2. **Migration Execution (`npx prisma migrate deploy`):**
   - Applied `migrations/20261112000000_init_marketplace_schema/migration.sql` cleanly over `DIRECT_URL` (`Exit 0`).
   - Zero destructive operations occurred (`0` `DROP TABLE` / `TRUNCATE` statements).
3. **Post-Deploy Verification (`npx prisma migrate status` & catalog introspection):**
   - `npx prisma migrate status`: `Database schema is up to date!` (`Exit 0`)
   - Tables in `public`: **`46`** (`45` domain models + `_prisma_migrations`)
   - Indexes in `public`: **`128`**
   - PostgreSQL enums in `public`: **`18`**
   - Foreign-key constraints in `public`: **`63`** total (`37` `RESTRICT`, `23` `CASCADE`, `3` `SET NULL`)
   - `_prisma_migrations`: `20261112000000_init_marketplace_schema` recorded with `applied_ok = true`
   - Business/demo data count in `neondb` post-migration: `users = 0`, `products = 0`, `orders = 0`.

---

## 4. Real Neon Cloud Defects Discovered & Fixed During Live Testing

Running [real-postgresql-integration-impl02b.test.ts](file:///c:/taecjlicmmadhubani/tests/real-postgresql-integration-impl02b.test.ts) against live Neon PostgreSQL 18.6 uncovered **three real production bugs** that did not trigger in local in-memory tests:

1. **Remote Serverless Transaction Timeout (`5000ms` default in `createProduct`):**
   - Over Neon Singapore (`ap-southeast-1`) TLS network RTT, multi-step interactive transactions inside `PrismaMarketplaceRepository.createProduct` exceeded Prisma's default `5000ms` interactive timeout (`P2028` / expired transaction error after `8153ms`).
   - **Fix ([prisma-repository.ts](file:///c:/taecjlicmmadhubani/src/database/prisma-repository.ts), [legacy-migrator.ts](file:///c:/taecjlicmmadhubani/src/database/legacy-migrator.ts)):** Added shared `runTransaction` helper and updated `runSerializableTransaction` plus migrator transactions with explicit `{ maxWait: 10_000, timeout: 25_000 }`.
2. **Composite Unique Key Mismatch on `CustomerOrder.idempotencyKey` (`PrismaClientValidationError`):**
   - `prisma/schema.prisma` defines `@@unique([customerId, idempotencyKey])`, whereas `findOrderByIdempotencyKey` and `createCustomerOrder` queried `where: { idempotencyKey }` on `findUnique`, which Prisma 6 runtime validation rejected cleanly (`CustomerOrderWhereUniqueInput` requires `customerId_idempotencyKey`).
   - **Fix ([prisma-repository.ts](file:///c:/taecjlicmmadhubani/src/database/prisma-repository.ts#L1741-L1780), [postgresql-prisma-impl02.test.ts](file:///c:/taecjlicmmadhubani/tests/postgresql-prisma-impl02.test.ts#L135-L140)):** Updated `findOrderByIdempotencyKey` and `createCustomerOrder` to query `customerId_idempotencyKey` when `customerId` is provided (and `findFirst` when called with only `idempotencyKey`), and added matching compound-key support to `TransactionalPrismaDelegateHarness`.
3. **Default Category & Subcategory ID Divergence Between Repositories (`Subcategory.id` `P2002`):**
   - `buildDefaultCategoriesList()` in [marketplace-helpers.ts](file:///c:/taecjlicmmadhubani/src/database/marketplace-helpers.ts#L381-L460) previously defined divergent category IDs/slugs (`cat_bridal` with `sub_bridal_lehengas`, `cat_men` with `sub_bandhgalas`), causing `migrateSnapshotToPrisma` from [FoundationRepository](file:///c:/taecjlicmmadhubani/src/database/repository.ts) (`cat_wedding` with `sub_bridal_lehengas`) to collide on `Subcategory.id`.
   - **Fix ([marketplace-helpers.ts](file:///c:/taecjlicmmadhubani/src/database/marketplace-helpers.ts#L381-L460), [postgresql-prisma-impl02.test.ts](file:///c:/taecjlicmmadhubani/tests/postgresql-prisma-impl02.test.ts#L570-L626)):** Aligned `buildDefaultCategoriesList()` 1-to-1 with `FoundationRepository`'s canonical categories (`cat_ethnic`, `cat_wedding`, `cat_women`, `cat_men`, `cat_kids`, `cat_footwear`, `cat_accessories`) and updated test #3's fixture accordingly.
4. **Test Harness Isolation Fix (`real-postgresql-integration-impl02b.test.ts`):**
   - Ensured `beforeAll` overrides BOTH `DATABASE_URL` and `DIRECT_URL` when invoking `prisma migrate deploy` against `TEST_DATABASE_URL`, preventing test migrations from ever targeting `.env`'s `neondb`.

---

## 5. Real Neon PostgreSQL Integration Test Results (`icm_impl02c_test`)

Executed in an ephemeral isolated database (`icm_impl02c_test`, dropped cleanly after run):

- **Command:** `npx vitest run tests/real-postgresql-integration-impl02b.test.ts --pool=threads --maxConcurrency=1` (with `TEST_DATABASE_URL` + `TEST_DIRECT_DATABASE_URL` set to `icm_impl02c_test`)
- **Result:** **Exit `0` — 1 passed test file, 2 / 2 tests passed** (`79.51s` test suite time):
  1. `verifies migrated PostgreSQL tables, indexes, enums, RESTRICT foreign keys, and _prisma_migrations history`: **Passed** (`1,207ms`) — repeatable `prisma migrate deploy` (run 2x cleanly), schema catalog verification.
  2. `enforces real PostgreSQL concurrent checkout serialization, idempotent replay, rollback, COD lifecycle, and restart persistence`: **Passed** (`78,299ms`) — verified customer/seller/KYC document persistence, product/variant/inventory/tax persistence, `Cart`/`CartItem` CRUD, concurrent `Promise.allSettled` last-unit purchase contention, multi-item checkout atomic rollback, checkout `Idempotency-Key` duplicate protection, COD remittance idempotency & ledger integrity, encrypted MFA restart recovery (brand-new `PrismaClient` & `PrismaMarketplaceRepository`), HTTP `GET /api/v1/ready` (`200 ready` & `503 degraded` unreachable DB recovery), and legacy snapshot dry-run + idempotent re-import.
- **Post-Cleanup Verification on `neondb`:** `{"users":0,"products":0,"orders":0}`.

---

## 6. Legacy Snapshot Migration Dry-Run Results (`neondb`)

Executed `exportFoundationSnapshot(new FoundationRepository())` -> `migrateSnapshotToPrisma(snap, prismaRepo, { dryRun: true, migratePolicyConfig: false })` directly against live `neondb`:

- `dryRun`: `true` (`durationMs: 11141`)
- `categories`: `7` total (`7` eligible for insert, `0` skipped, `0` rejected)
- `sellerProfiles`: `3` total (`0` eligible, `3` rejected — curated seed profiles `seller_mithila_guild`, `seller_banaras_heritage`, `seller_jaipur_royal` reference user IDs not present in `User` unless seeded)
- `products`: `7` total (`0` eligible, `7` rejected — referencing the unseeded seller profiles above)
- `users`, `sellerDocuments`, `orders`, `paymentTransactions`, `ledgerEntries`, `auditEvents`: `0` total
- **Database State After Dry-Run:** `neondb` row counts stayed `{ users: 0, products: 0, orders: 0, categories: 0 }`.
- **Recommendation:** Do **not** auto-import legacy demo products without owner approval; either initialize default categories lazily on app boot (`repo.initialize()`) or seed approved artisan owner accounts first if curated catalog migration is requested.

---

## 7. Full Local Verification & Regression Suite (After Final Edit)

| Command | Mode | Exit Code | Result |
| :--- | :--- | :---: | :--- |
| `npx prisma validate` | Neon `.env` (`DATABASE_URL` + `DIRECT_URL`) | `0` | Schema valid (`prisma/schema.prisma`) |
| `npx prisma migrate status` | Live Neon `neondb` (`DIRECT_URL`) | `0` | `Database schema is up to date!` |
| `npm run typecheck` | Local TypeScript compiler | `0` | 0 errors |
| `npm run build` | Local TypeScript compiler (`dist/`) | `0` | Build clean |
| `npm audit` | Local npm dependency tree | `0` | `0 vulnerabilities` |
| `npx vitest run tests/real-postgresql-integration-impl02b.test.ts --pool=threads --maxConcurrency=1` | **Live Neon PostgreSQL 18.6 (`icm_impl02c_test`)** | `0` | **1 / 1 file passed, 2 / 2 tests passed** *(zero mocks)* |
| `npx vitest run --pool=threads --maxConcurrency=1` | Full regression suite (`TEST_DATABASE_URL` unset by default) | `0` | **15 passed \| 1 skipped (16 files); 112 passed \| 2 skipped (114 tests)** *(100 tests via `FoundationRepository`, 8 via `TransactionalPrismaDelegateHarness`, 4 Neon config security tests, 2 live-PG tests skipped unless `TEST_DATABASE_URL` provided)* |

---

## 8. Remaining Risks & Operational Recommendations

1. **Separate Neon Branches for Dev vs Production:** Right now `.env` points to the single provisioned database `neondb`. Before staging or production launch, create dedicated Neon branches (`dev`, `test`, `production`) with separate credentials in Neon Console so developer/integration activity never shares compute or data with production.
2. **Neon Free-Tier Compute Wake Latency:** Interactive transaction timeouts were raised to `timeout: 25_000` / `maxWait: 10_000` cleanly to absorb initial Neon cold compute wakes (`~1–4s`) plus TLS handshake RTT; monitor query latencies and consider Neon paid compute without scale-to-zero prior to production traffic.
3. **Cart / Wishlist / Return REST Endpoints (`IMPL-03+`):** Schema tables and repository helpers for `Cart` exist and are verified; remaining user-facing REST routes and storefront/portal integration remain scheduled for `IMPL-03+`.
