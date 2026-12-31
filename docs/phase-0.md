# Phase 0 repository and safety baseline

Reviewed 31 December 2026 against main 6c8a6f2. This closes the foundation audit scope in [the roadmap](JIKIO_IMPLEMENTATION_ROADMAP.md). Seller milestones use separate numbering. No production release is implied.

## Runtime and findings

- Node 24 loads src/index.ts through tsx. Express routes in src/server/app.ts serve public/ and role-specific views. The independent site/ preview uses browser-local fixtures. The observed gh-pages head was cc65323. No deployment parity is assumed.
- src/database/repository-factory.ts selects memory or Prisma. The PostgreSQL contract is prisma/schema.prisma with seven tracked migrations. Initialization restores policy and categories. Empty development startup has no merchant products or demo identities. Explicit demo uses memory only. The previous README loopback demo claim was incorrect.
- Direct startup previously missed the full hosted preflight. Live mode now checks JWT, integration, storage and MFA keys before client creation. Provide NODE_ENV=production and explicit TLS settings on the database URL. Production aliases without canonical NODE_ENV fail closed. Development and isolated demo do not require production keys.
- The private package and lockfile now reference the existing root LICENSE directly. The copyright and terms have not been edited. The metadata change grants no additional rights to third-party assets. [Dependency register](dependencies.tsv) covers all 293 non-root lock entries including optional platforms and nested copies. Use package-lock.json for integrity and dependency edges. The separate services/search-ranker/go.mod declares no external modules.
- PR filename review at baseline found overlap with #3 (security config), #6 (runtime and README) and #43 (README). #32 and #57 have no matching changed paths. Recheck before integrating older work. The seller audit records the #32 cart overlap with #45. Do not replay those changes blindly.
- Three Actions workflows cover persistence, homepage and native demo. The persistence workflow includes isolated PostgreSQL, Go and Chromium. Local browser startup closed before connection and the local go executable did not support Go tests. Use the PR run for those results.

## Reproduction

From a clean checkout with Node 24.24.0 and npm 11.21.3 run the following.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm audit
python3 scripts/replica.py --ci
node --test scripts/check-storefront.mjs
node scripts/verify-catalog-browser.mjs
```

Baseline typecheck and build passed with 125 tests. After changes typecheck and build passed with 133 tests across 24 suites, 19 storefront checks and 16 role handoffs with 45 checklist definitions. npm audit reported zero advisories at review time. For a reviewed lock change run node scripts/dependency-register.mjs --write and commit the register alongside the lockfile.

## Feature handoff

| Scope | Evidence | Remaining acceptance work |
| --- | --- | --- |
| Customer and checkout | marketplace-lifecycle and marketplace-mode tests | Provider sandbox, actual refunds, pickup and reconciliation |
| Seller and channels | storefront-channels, channel-update-concurrency, storefront-draft tests | KYC and staff workflows, publishing, verified domains |
| Owner and finance | a6-owner-operations, seller-pricing-tax-workflow tests | Staff delegation, invoicing and ledger reconciliation |
| Marketing, creative, CRM, automation, analytics and POS | PROJECT_STATUS.md and IKIO_SELLER_AUDIT.md | Verify each integration beyond fixtures, including durable jobs and delivery failures |
| UI and release | Browser scripts and persistence workflow | Physical devices, backup restoration and hosted readiness |

This is a baseline review. It does not certify every route, button, unreachable code path, legal term or live workflow. No hosted data, payments or deployment were used.
