# IMPL-03A — Prioritized Implementation Roadmap

**Project:** ICM MADHUBANI — Ishani Collection Mithila  
**Audit Date:** 2026-11-12  
**Branch:** `feat/phase-2-homepage-merchandising`  
**Strategy:** Independently testable, dependency-ordered phases preserving Phase 2.4 design, IMPL-01A–01E security, IMPL-02/02C Neon PostgreSQL persistence, and all approved business policies (`12%` commission, GST slabs, shipping thresholds, admin-controlled seller/product approval).

---

## Phase Sequence Overview

| Phase | Target Goal | Defect IDs Covered | Independent Verification Gate |
| :--- | :--- | :--- | :--- |
| **IMPL-03B** | **P0 Portal & Checkout Stabilization** *(Zero-crash Customer & Seller portals + real Paytm checkout completion + frontend idempotency)* | `ICM-001`, `ICM-002`, `ICM-003`, `ICM-004`, `ICM-006`, `ICM-029` | Puppeteer E2E: `/seller/dashboard` opens Seller Portal, Customer places order (with `Idempotency-Key` & Paytm redirect), `/account/orders` & `/account/orders/:id` render cleanly with 0 console/404 errors. |
| **IMPL-03C** | **Seller Onboarding, KYC & Catalog Workbench UI** *(Connect already-built backend KYC/approval/product APIs + image upload + multi-variant editing)* | `ICM-007`, `ICM-008`, `ICM-009`, `ICM-010`, `ICM-021`, `ICM-022` | Supertest media upload security tests + Puppeteer E2E: Seller registers -> uploads KYC -> Admin views KYC & approves -> Seller uploads image & edits multi-variant product -> Admin approves -> Live on storefront. |
| **IMPL-03D** | **Persistent Cart, Wishlist, Address Book & Pagination** *(Move browser-local customer state into Neon PostgreSQL)* | `ICM-011`, `ICM-012`, `ICM-020` | Vitest + Neon PG tests: Cart/wishlist merge on login, address CRUD with `OwnershipGuard`, paginated `/api/v1/products` & `/api/v1/customer/orders`. |
| **IMPL-03E** | **Returns, Cancellations, Refunds, Payouts & Reconciliation** *(Replace fake return alert with real lifecycle; wire Admin Finance & Policy UI)* | `ICM-005`, `ICM-013`, `ICM-014`, `ICM-015`, `ICM-016`, `ICM-017` | *Blocked on Owner Decisions #2, #3, #4, #5.* Vitest + Supertest + Neon PG: Customer cancel/return -> Seller QC -> Admin refund/COD remittance/payout disbursement -> Ledger balance invariant verified. |
| **IMPL-03F** | **Account Security, Multi-Instance Readiness & Support/Notifications** *(Password reset, MFA UI, DB-backed integration secrets, support tickets, notifications)* | `ICM-018`, `ICM-019`, `ICM-024`, `ICM-025`, `ICM-030` | *Blocked on Owner Decision #6.* Vitest: Password reset token expiry/single-use, Admin MFA UI enrollment, encrypted DB integration persistence, ticket & notification flows. |
| **IMPL-03G** | **Marketplace Growth, Reviews, Promotions & Mithila Provenance** *(Reviews/Q&A, coupons, seller analytics, GI provenance, customization, CMS, fraud/staff)* | `ICM-023`, `ICM-026`, `ICM-027`, `ICM-028`, `ICM-031`, `ICM-032`, `ICM-033`, `ICM-034` | *Blocked on Owner Decision #7.* Full regression + Puppeteer visual acceptance on Desktop `1440x900` & Mobile `390x844`. |

---

## Dependency Graph
- `ICM-003` (`/seller/dashboard` routing) -> unblocks all Seller UI enhancements (`ICM-007`, `ICM-009`, `ICM-022`).
- `ICM-007` (Seller KYC UI) -> pairs with `ICM-008` (Admin KYC Review UI) for full onboarding E2E.
- `ICM-014` (Return Backend APIs) -> unblocks `ICM-005` (replacing fake Customer Return UI).
- `ICM-013` / `ICM-014` / `ICM-016` -> require **Owner Policy Decisions** before implementation so financial/COD/refund rules are never altered unilaterally.
