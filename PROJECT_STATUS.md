# JIKIO implementation status

| Area | Current implementation | Remaining release work |
| --- | --- | --- |
| Customer | Storefront, search, cart repricing, registration, sign-in and order history | Durable accounts, live checkout, returns, refunds and support |
| Seller | Application and status views, approved-seller catalogue, stock, orders and settlement views | Complete KYC review flow, staff permissions, configurable seller domains and channel publishing |
| Owner | TOTP sign-in, seller and product moderation, category and tax controls, integration settings | Persistent owner provisioning, staff permissions, campaign and sponsored listing management |
| Data | Express uses `FoundationRepository` in memory. `prisma/schema.prisma` describes identity entities | Connect PostgreSQL persistence, add commerce migrations and verify restart recovery, transactions and backups |
| Payments | Paytm simulation supports local development and automated tests. Normal startup blocks order creation while live payments are pending | Official transaction initiation, verified provider sandbox flow, reconciliation, courier integration and COD controls |
| Finance | Settlement ledger and configurable pricing and tax rules | JIKIO Books journals, immutable posting, reconciliation and verified invoicing |
| Automation | Integration settings and diagnostics | Durable jobs, Google Sheets projections, notifications and monitoring |

Customer, seller, product and order records are lost when the server restarts. The owner bootstrap CLI currently uses its own in-memory repository. It cannot provision an owner account for a separate running server.

The runtime checks are `npm test`, `npm run typecheck` and `npm run build`. Treat [DEPLOYMENT.md](DEPLOYMENT.md) as architecture planning material while the production data and provider integrations are pending.
