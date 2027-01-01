# IKIO implementation status

| Area | Current implementation | Remaining release work |
| --- | --- | --- |
| Customer | Marketplace and seller storefronts, scoped simulated checkout, scheduled shipping offers, reviewed empty-account deletion, manual exchange tracking, verified reviews, on-device photo and category matching, moderated product videos, package progress, size charts, configurable PIN estimates and Watch & Shop | Live checkout, return pickup, refunds and support |
| Seller | Application and status views, approved-seller catalogue, stock, orders and settlement views | Complete KYC review flow, staff permissions, live DNS and HTTPS setup for seller domains, and store branding |
| Owner | TOTP sign-in, seller and product moderation, category and tax controls, integration settings | Staff permissions, campaign and sponsored listing management |
| Data | Express uses PostgreSQL when `DATABASE_URL` is configured. Accounts, sessions, listings, stock, orders, fulfillment and ledger persist. | Backup and restore drills, multi-instance operational testing |
| Payments | Paytm simulation supports local development and automated tests. Normal startup blocks order creation while live payments are pending | Official transaction initiation, verified provider sandbox flow, reconciliation, courier integration and COD controls |
| Finance | Settlement ledger and configurable pricing and tax rules | JIKIO Books journals, immutable posting, reconciliation and verified invoicing |
| Automation | Integration settings and diagnostics | Durable jobs, Google Sheets projections, notifications and monitoring |

The standalone memory demo resets on restart. PostgreSQL mode shares the persistent database with the owner bootstrap CLI. Supabase’s earlier catalogue prototype tables remain separate from the `jikio_app` schema.

The runtime checks are `npm test`, `npm run typecheck` and `npm run build`. Treat [DEPLOYMENT.md](DEPLOYMENT.md) as architecture planning material while the production data and provider integrations are pending.


## Blueprint rollout

Seller listings support Marketplace and store, Marketplace only, and Store only.
Past orders keep their original records. New seller-store orders retain their
source store. Watch & Shop appears after `IKIO_EDITORIAL_YOUTUBE_ID` and
`IKIO_EDITORIAL_VIDEO_TITLE` are configured. `IKIO_EDITORIAL_CATEGORY_ID` is optional.
Deploy the Prisma migrations before starting this build.

The mode selector links separate configured environments. Live checkout
requires provider approval and verification. Paid campaign booking, advertiser
billing and real refunds remain planned.


The homepage shows New arrivals, or Editor’s picks when approved in-stock product
slugs are configured in `IKIO_EDITORIAL_PICK_SLUGS`. Trending is limited to the
Live marketplace and requires `IKIO_TRENDING_LIVE_PROVIDERS` to list the payment
providers verified for production use. It ranks delivered purchases from the past
seven days after excluding simulation, unpaid or unreconciled orders, store
orders, and qualifying refunds and returns. A listing needs three distinct buyers.
Keep the provider setting empty until real payments and reconciliation are operational.
