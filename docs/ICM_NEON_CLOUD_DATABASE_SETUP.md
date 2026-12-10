# ICM MADHUBANI — Neon Cloud PostgreSQL Setup & Operations Guide

**Project:** ICM MADHUBANI (Ishani Collection Mithila)  
**Target Database Provider:** Neon Serverless PostgreSQL (Free Tier to Production Scale)  
**ORM / Schema Compatibility:** Prisma `6.12.0` (`@prisma/client` + `prisma` CLI)  
**Status:** Preparation Complete — **No remote Neon resources, branches, or migrations have been created or executed.**

---

## 1. Overview

ICM Madhubani uses **Prisma `6.12.0`** over PostgreSQL so developers and deployment targets do not need a locally installed PostgreSQL server or Docker daemon to target a Neon cloud database. Connection routing separates runtime pooled queries (`DATABASE_URL`) from schema migration DDL locks (`DIRECT_URL`).

---

## 2. Neon Project Creation Instructions (Owner Action Required)

1. Sign in to the [Neon Console](https://console.neon.tech/) using the owner's account.
2. Click **Create a project**:
   - **Project name:** `icm-madhubani` (or per-environment project naming)
   - **PostgreSQL version:** `PostgreSQL 16` or `PostgreSQL 17`
   - **Compute / Plan:** Start on the **Free** tier
3. Choose the **Region** (see Section 3 below).
4. Once created, create isolated databases or branches before any application usage:
   - **`production` branch** (locked main branch, protected credentials only in production hosting secrets)
   - **`staging` / `dev` branch** (for developer integration)
   - **`test` branch or separate database** (for automated integration testing — never reuse production!)

---

## 3. Region Selection Considerations

Because ICM Madhubani serves customers and sellers in India (`INR` currency, Indian KYC/GST compliance):
- Select **`AWS Asia Pacific (Singapore) — ap-southeast-1`** or **`AWS Asia Pacific (Mumbai) — ap-south-1`** if offered on your Neon plan, co-locating the Neon database in the **exact same cloud region** as your Node.js API server (Render, Railway, Fly.io, AWS, or Cloud Run).
- Avoid placing the API server in Europe/US while the Neon database is in Asia Pacific (cross-region round-trips add `120–250ms` per query inside transactions).

---

## 4. Pooled (`DATABASE_URL`) vs Direct (`DIRECT_URL`) Connections

Neon exposes two hostnames per branch:

| Environment Variable | Neon Endpoint Style | Purpose | SSL Requirement |
| :--- | :--- | :--- | :--- |
| **`DATABASE_URL`** | `... -pooler.<region>.aws.neon.tech/...` | **Application runtime** queries & PrismaClient connection pooling via PgBouncer | `?sslmode=require` (mandatory) |
| **`DIRECT_URL`** | `... .<region>.aws.neon.tech/...` *(no `-pooler`)* | **Prisma CLI migrations** (`migrate deploy`, `migrate status`) needing session/advisory locks | `?sslmode=require` (mandatory) |

### Prisma 6 Schema Setup (`prisma/schema.prisma`)
```prisma
datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}
```
> **Note:** Prisma 6 handles `url` + `directUrl` natively without Prisma 7 driver adapters. Do not upgrade Prisma majors or add `@prisma/adapter-*` packages without a dedicated upgrade review.

---

## 5. Environment Variable Configuration & Secret Handling

Copy `.env.example` to `.env` locally (never commit `.env` or any file containing real credentials):

```dotenv
DATABASE_URL="postgresql://USER:PASSWORD@YOUR-NEON-POOLED-ENDPOINT/DBNAME?sslmode=require"
DIRECT_URL="postgresql://USER:PASSWORD@YOUR-NEON-DIRECT-ENDPOINT/DBNAME?sslmode=require"
```

### Runtime Security Enforcement (`src/config/security-config.ts`)
- **Production (`NODE_ENV=production` / `APP_ENV=production`):**
  - Missing, malformed, or placeholder `DATABASE_URL` throws `SecurityConfigurationError` and stops startup **immediately** (never falls back silently to in-memory `FoundationRepository`).
  - Both `DATABASE_URL` and any configured `DIRECT_URL` reject placeholder strings and reject missing SSL (`?sslmode=require|verify-ca|verify-full`) or `sslmode=disable`.
  - Frontend assets (`public/index.html`, `public/app.js`, `public/app.css`) never reference database URLs or secrets.
  - Database error sanitization (`redactDatabaseCredentials`) masks `postgresql://user:password@...` URIs in fatal logs; `/api/v1/ready` returns HTTP `503 degraded` (`postgresql_unreachable`) when Neon connectivity fails without leaking connection details.
- **Shutdown:** `src/index.ts` handles `SIGINT` / `SIGTERM` and awaits `repo.disconnect()` (`prisma.$disconnect()`) before exiting.

---

## 6. Safe Migration Workflow

Verify schema and apply versioned SQL migrations cleanly against a target database (`DATABASE_URL` + `DIRECT_URL` exported in your shell or CI secret environment):

```bash
# 1. Validate schema syntax locally (safe, does not connect to DB)
npx prisma validate

# 2. Generate Prisma Client matching prisma/schema.prisma
npx prisma generate

# 3. Check pending vs applied migrations against target Neon DB
npx prisma migrate status

# 4. Apply versioned migrations non-destructively (safe for staging/production)
npx prisma migrate deploy
```

> [!CAUTION]
> **Never run `npx prisma migrate reset` or `npx prisma db push --force-reset`** on staging or production databases; those commands destroy data. Always use versioned migrations via `npx prisma migrate deploy`.

---

## 7. Environment Separation (Dev / Test / Production)

| Environment | Neon Resource | Demo Seeding (`ENABLE_DEMO_SEED`) | Persistence Backend |
| :--- | :--- | :--- | :--- |
| **Local Unit Tests** | None required | Disabled (`false`) unless explicit isolated dev test | `FoundationRepository` (if `DATABASE_URL` unset) or `PrismaMarketplaceRepository` |
| **Development (`dev`)** | Dedicated `dev` Neon branch | Optional (`NODE_ENV=development` + `ENABLE_DEMO_SEED=true`) | `PrismaMarketplaceRepository` (`DATABASE_URL` set) |
| **Integration Tests (`test`)** | Ephemeral/dedicated `test` Neon branch (`TEST_DATABASE_URL`) | Strictly isolated per-run test records | `PrismaMarketplaceRepository` |
| **Production (`production`)** | Dedicated `production` Neon branch | **Strictly Forbidden** (throws `SecurityConfigurationError`) | `PrismaMarketplaceRepository` (mandatory; fail-fast otherwise) |

Never share passwords, tokens, or `JWT_SECRET` / `INTEGRATIONS_MASTER_KEY` / `STORAGE_SIGNING_SECRET` values across `dev`, `test`, and `production`.

---

## 8. Neon Free-Tier Considerations, Pool Behavior & Backups

### Free-Tier Behavior
- **Scale-to-Zero Compute:** After ~5 minutes of inactivity on Neon Free Tier, the compute endpoint suspends automatically; the **first query after idle** wakes compute cleanly (`~500ms–2s` cold wake latency). Ensure client/API health checks allow normal cold-start latency, and note `/api/v1/ready` recovers automatically to `200 ready` once wake completes.
- **Storage & Compute Quotas:** Monitor storage (`0.5 GB` limit per Free project) and monthly active compute-hour quotas in Neon Console before launching high traffic, upgrading to Neon Launch/Scale when production volume grows.
- **Connection Pooling (`-pooler`):** Keep `DATABASE_URL` pointed at Neon's PgBouncer `-pooler` hostname and append `?sslmode=require&connect_timeout=15` (if cold wakes occur frequently) so Prisma's internal pool (`connection_limit` default or explicit `?connection_limit=5` for serverless functions) avoids exhausting direct PostgreSQL backend slots.

### Backup & Point-in-Time Recovery (PITR)
- Neon maintains WAL history (short retention window on Free Tier—upgrade plan before production launch for multi-day/week PITR history).
- Before any `prisma migrate deploy` in production:
  1. Create a named snapshot/branch checkpoint in Neon Console (`pre-migration-YYYYMMDD`).
  2. Export critical backup snapshots where required by compliance retention policies (`AuditLog`, `SettlementLedger`, `CustomerOrder`, `SellerDocument` metadata).

---

## 9. Production Deployment Prerequisites Checklist

Before enabling live production traffic on Neon:
1. Create Neon project + separate `production` and `staging` branches in the chosen cloud region.
2. Store pooled `DATABASE_URL` (`-pooler...?sslmode=require`) and direct `DIRECT_URL` (`...?sslmode=require`) solely in the hosting provider's encrypted secrets vault.
3. Generate and configure unique >=32-byte secrets for `JWT_SECRET`, `INTEGRATIONS_MASTER_KEY`, `STORAGE_SIGNING_SECRET`, and `MFA_ENCRYPTION_KEY`.
4. Confirm `ENABLE_DEMO_SEED` is **unset** or `false` and `NODE_ENV=production`.
5. Run `npx prisma migrate deploy` once against production credentials.
6. Verify `GET /api/v1/health` returns `200` and `GET /api/v1/ready` returns `200` with `"database": "postgresql_ok"`.
