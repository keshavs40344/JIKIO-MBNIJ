# JIKIO implementation status

| Area | Current implementation | Remaining release work |
| --- | --- | --- |
| Customer | Storefront, search, cart repricing, registration, sign-in and order history | Live checkout, returns, refunds and support |
| Seller | Application and status views, approved-seller catalogue, stock, orders and settlement views | Complete KYC review flow, staff permissions, configurable seller domains and channel publishing |
| Owner | TOTP sign-in, seller and product moderation, category and tax controls, integration settings | Staff permissions, campaign and sponsored listing management |
| Data | Express uses PostgreSQL when `DATABASE_URL` is configured. Accounts, sessions, listings, stock, orders, fulfillment and ledger persist. | Backup and restore drills, multi-instance operational testing |
| Payments | Paytm simulation supports local development and automated tests. Normal startup blocks order creation while live payments are pending | Official transaction initiation, verified provider sandbox flow, reconciliation, courier integration and COD controls |
| Finance | Settlement ledger and configurable pricing and tax rules | JIKIO Books journals, immutable posting, reconciliation and verified invoicing |
| Automation | Integration settings and diagnostics | Durable jobs, Google Sheets projections, notifications and monitoring |

The standalone memory demo resets on restart. PostgreSQL mode shares the persistent database with the owner bootstrap CLI. Supabase’s earlier catalogue prototype tables remain separate from the `jikio_app` schema.

The runtime checks are `npm test`, `npm run typecheck` and `npm run build`. Treat [DEPLOYMENT.md](DEPLOYMENT.md) as architecture planning material while the production data and provider integrations are pending.
