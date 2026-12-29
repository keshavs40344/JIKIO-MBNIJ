# Marketplace completion gates

This checklist is not an implementation claim. All unchecked items require evidence before release.

## P0
- [ ] Verified live payment initiation, signed callbacks, idempotency and reconciliation.
- [ ] Atomic inventory reservation and concurrent checkout tests.
- [ ] Preserve API origin and authentication attempt guards.
- [ ] Clean production dependency installation and startup.
- [ ] Verify demo/live isolation and correct conflicting README instructions.

## P1
- [ ] Compare private frontend features individually without publishing credentials or private customer data.
- [ ] Seller KYC review, staff permissions and storefront branding.
- [ ] Courier tracking, COD reconciliation, returns and refunds.
- [ ] Accounting journals, invoices and settlement reconciliation.
- [ ] Backup and restore drills, tenant isolation and authorization tests.
- [ ] Durable notifications and background jobs.

## P2
- [ ] Premium responsive storefront, editorial sections and accessible motion.
- [ ] Campaign management and sponsored listings.
- [ ] Browser regression tests across customer, seller and owner workflows.
- [ ] Performance and accessibility measurement.

## Release evidence
Record clean install, test, typecheck, build, database migration and browser test results. Do not enable live checkout until provider verification and reconciliation pass. Do not merge untested private frontend replacements over existing protected portal bundles.
