# JIKIO implementation roadmap

This is a dependency-ordered roadmap. Do not start by importing every repository. First prove the foundation.

## Phase 0 — Repository truth and safety

- Confirm actual app framework, runtime, entrypoints, schemas and tests.
- Reconcile README/PROJECT_STATUS claims with executable code.
- Stop demo accounts and seeded production credentials from being created on server startup.
- Confirm environment secret handling and fail closed when required secrets are absent.
- Create licence/SBOM register and record all existing dependencies.
- Run baseline tests/typecheck/build on a clean checkout and record real output.

**Exit:** reproducible baseline; no demo identities enabled by default; no unsupported production claims.

## Phase 1 — Architecture choice

- Compare Mercur, Spree and continued Express modular monolith against JIKIO acceptance matrix.
- Build small technical spike for seller tenant, product channel visibility and multi-seller order split.
- Compare India payment/courier adapters and migration cost.
- Pick one engine; document rejected alternatives and migration plan.

**Exit:** one approved commerce architecture and a data ownership map.

## Phase 2 — Persistent data foundation

- Implement PostgreSQL persistence and migrations for all commerce entities.
- Define explicit tenant/store/domain relationships.
- Add product, variant, inventory movement and stock reservation records.
- Add customer addresses, cart, order, seller sub-order and status history.
- Add indexes, constraints, transactions and backup/restore automation.

**Exit:** restart-safe data; atomic stock reservation; tenant isolation suite passes.

## Phase 3 — Customer and seller vertical slices

- Customer browse/search/product detail/cart/checkout/account/order history.
- Seller onboarding, KYC, approval, products, variants, inventory and channel publishing.
- Multi-store subdomain resolution from hostname to store ID.
- Seller employee invitation and seller-scoped roles.

**Exit:** one customer can buy an approved product from one seller; seller sees only their own data.

## Phase 4 — Super Admin and moderation

- Seller KYC review queue and seller lifecycle.
- Product and content moderation.
- Category/attribute management.
- Homepage merchandising and campaign management.
- Least-privilege staff roles and immutable audit trail.

**Exit:** all seller-facing publication and sensitive actions are platform-governed.

## Phase 5 — Payments and logistics

- Gateway abstraction and one official Indian gateway adapter.
- Signature-verified webhooks, idempotency and provider reconciliation.
- Courier adapter for quote, book, label, tracking, NDR, RTO and return pickup.
- COD should be added only after reconciliation and RTO exposure controls are verified.

**Exit:** actual provider sandbox tests pass; production activation is gated on account approval and commercial setup.

## Phase 6 — JIKIO Books

- Chart of accounts, journal model and voucher workflows.
- Seller payable, commission, gateway/shipping expense and refund entries.
- GST record/invoice/reporting rules validated by an Indian tax professional.
- Settlement batches and bank/provider reconciliation.
- Financial reports and locked posted entries.

**Exit:** every completed/returned/refunded order reconciles with balanced journals and seller ledger.

## Phase 7 — SEO, storefront design and advertising

- Seller theme/configuration system and custom domains.
- Store-specific canonical URLs, sitemaps, metadata and structured data.
- Campaign sections, product collections and editorial content.
- Native sponsored listing/campaign manager with approvals, budgets and reporting.
- Analytics and performance optimisation.

**Exit:** admin changes homepage/campaigns without code; each shop has correct indexable URLs and sponsored disclosure.

## Phase 8 — Automation and operations

- Durable outbox and job queue.
- Google Sheets import/export with narrow OAuth scopes and reconciliation reports.
- Customer support and transaction notifications.
- Failure queue, alerts, monitoring, backup drills and operational runbooks.

**Exit:** retryable/idempotent workflows and operational visibility without spreadsheets becoming authoritative.

## Phase 9 — Production release gate

- Full browser E2E, tenant security, finance, webhook and failure-injection tests.
- Dependency/licence/vulnerability scans.
- Load tests for homepage, search, checkout and seller import.
- Restore production-like backups in a clean environment.
- Legal, GST, consumer protection, privacy, grievance and seller agreement review.
- Written owner sign-off for hosting, domain, payment and courier commercial costs.

**Exit:** signed release checklist; no fake payment, courier, accounting, dashboard or seller states.

The phase descriptions above are target acceptance criteria. See [implementation status](../PROJECT_STATUS.md) for what the current runtime supports.
