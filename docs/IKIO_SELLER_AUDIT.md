# IKIO seller audit — 30 December 2026

Baseline main 9a8301e5d184ea1adeded318194f7cff31f1e551. This is the seller automation sequence, separate from the numbered foundation roadmap.

## Integration evidence

- The additions and deletions in PR 32 match the cart hunks in PR 45. Use the latter once. PR 45 at 60da3a2 passed persistence run 52679060914 and native demo 52679060897.
- PR 34 is included in PR 33. At 0dbda5a, persistence run 52679201494 and native demo 52679201499 passed. Private amounts are checked against stored orders.
- The shared preview checker validates explicit routes, the simulation notice and CSP. No browser code was moved into the server.
- This branch combines both heads. The new storefront-channels regression checks a manipulated price, private fields, buyer denial, seller visibility and cross-store isolation together. Check Actions on the combined head separately before handoff.

## Seller surface inventory

| Area | Evidence | Remaining verification or implementation |
|---|---|---|
| Seller HQ | src/server/views/seller.js loads individual seller tabs. src/server/app.ts scopes orders and settlements by approved seller. | Consolidated daily overview, partial failures, accessible refresh, KYC browser journey and staff permissions |
| Shared channels | tests/storefront-channels.test.ts covers host mapping, store-only stock, cart bounds and channel edits | Concurrent reservations and real database isolation under load |
| Builder and marketplace | Seller profile, domain requests and product visibility routes | Store branding, verified custom domains and publishing workflow |
| Finance and CRM | Seller ledger and balance, customer profile controls | Reconciliation, invoice accuracy and scoped CRM workflows |
| Marketing, creative, automation and BI | PROJECT_STATUS.md lists integration settings. Static insights use simulated data. | Verify each workflow independently. No real messages or spend |
| POS, design and release | scripts/verify-ikio-preview.mjs covers browser-local seller operations and multiple widths | POS integration, physical devices, hosted schema, backup recovery and production readiness remain unverified |

## Handoff

Keep the next task on Seller HQ after review and passing combined CI. Keep the current branch as the base for dependent work until integrated. PR 6 targets a separate integration branch and has a conflict. PR 3 targets a homepage branch. PR 43 concerns release documentation. None is a substitute for this check. No live deployment or transaction is authorized.
