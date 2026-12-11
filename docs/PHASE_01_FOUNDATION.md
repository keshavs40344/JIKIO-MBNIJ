# IKIO Phase 01 — Foundation and production architecture

Scope: preserve existing commerce, reconcile conflicting PRs, strengthen server contracts and establish evidence gates. Prior merged functionality is credited as baseline, not newly implemented.

| ID | Deliverable | Status at this commit |
|---|---|---|
| 01 | Baseline current main and preserve existing changes | Reviewed |
| 02 | Signed private KYC document download | Previously merged PR 14 |
| 03 | On-demand server page templates | Previously merged PR 17 |
| 04 | Authenticated portal template access | Previously merged PR 17 |
| 05 | Seller JS extraction | Previously merged PR 18 |
| 06 | Owner JS extraction | Previously merged PR 18 |
| 07 | Go relevance worker and fallback | Merged PR 19 |
| 08 | Reconcile conflicting catalogue fixes from PR 15 | Merged PR 20 |
| 09 | Correct product slug and seller channel links | Merged PR 20 |
| 10 | Reject stale search suggestion responses | Merged PR 20 |
| 11 | Honest product imagery/material/stock states | Merged PR 20 |
| 12 | Reconcile runtime dependency fixes from PR 16 | Merged PR 21 |
| 13 | Production-only installation smoke test | Merged PR 21 |
| 14 | Catalogue input validation | Included; CI pending |
| 15 | Bounded optional response pagination | Included; CI pending |
| 16 | Price filter validation | Included; CI pending |
| 17 | Separate readiness endpoint | Included; CI pending |
| 18 | Regression tests for contracts | Included; CI pending |
| 19 | Hosted database verification and deployment smoke | Pending; requires hosted environment |
| 20 | Final merged-phase CI and end-to-end review | Pending |

Pagination currently limits API output, not DB row retrieval. It is backward compatible: existing clients without pagination retain the full response. Later phase must implement database-backed pagination and migrate catalogue UI. Next.js, Python intelligence, automation and premium design are later milestones, not claimed complete here.

## A1 baseline reconciliation — 2026-12-11

- Verified baseline `19252590bfa60add49add1c602517ba4e21a1f09` (CI 48751463222 passed).
- Merged catalogue reconciliation PR 20 (CI 48751789396 passed) and runtime reconciliation PR 21 (CI 48751849055 passed).
- Integrated main before this correction: `8ba3bfd0852d68fb3ded86c297fa33412194e4ce`.
- PR 22 CI 48751977230 failed Chromium at the editorial iframe removal assertion (line 87); unit test files and Go worker passed. Route teardown was delayed until after asynchronous markup retrieval. Move teardown ahead of that await, including guest and seller-store routes. Keep the existing browser assertion intact.
- Re-run full CI on the integrated PR; no test suppression. Do not claim hosted verification, production checkout or full Next.js migration.
- Legacy PRs 15/16 are superseded by merged 20/21; draft security integration PRs 3/6 still require selective audit, not blind merge.
