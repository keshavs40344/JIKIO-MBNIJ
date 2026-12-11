# IKIO implementation status

| Area | Current implementation | Remaining release work |
| --- | --- | --- |
| Customer | Marketplace and seller-scoped storefronts, separate bags, scoped repricing and simulated orders, verified reviews and item-level return requests | Live checkout, pickup, refunds and support |
| Seller | Application and status views, approved-seller catalogue, stock, orders and settlement views, with per-listing marketplace/storefront visibility | Complete KYC review flow, staff permissions, store branding, wildcard host routing and verified custom domains |
| Owner | TOTP sign-in, seller and product moderation, category and tax controls, integration settings, order channels, review and return decisions | Staff permissions, campaign and sponsored listing management, advertiser portal |
| Data | Express uses PostgreSQL when `DATABASE_URL` is configured. Accounts, sessions, listings, stock, orders, fulfillment and ledger persist. | Backup and restore drills, multi-instance operational testing |
| Payments | Paytm simulation supports local development and automated tests. Normal startup blocks order creation while live payments are pending | Official transaction initiation, verified provider sandbox flow, reconciliation, courier integration and COD controls |
| Finance | Settlement ledger and configurable pricing and tax rules | JIKIO Books journals, immutable posting, reconciliation and verified invoicing |
| Automation | Integration settings and diagnostics | Durable jobs, Google Sheets projections, notifications and monitoring |

The standalone memory demo resets on restart. PostgreSQL mode shares the persistent database with the owner bootstrap CLI. Supabase’s earlier catalogue prototype tables remain separate from the `jikio_app` schema.

The runtime checks are `npm test`, `npm run typecheck` and `npm run build`. Treat [DEPLOYMENT.md](DEPLOYMENT.md) as architecture planning material while the production data and provider integrations are pending.


## Storefront and editorial rollout

Apply the additive listing-channel migration before starting this release. Existing
products keep their marketplace and seller-directory availability. A seller can
choose Marketplace and store, Marketplace only, or My store only from Catalogue.
Moderation, approval and publication rules still apply. Use `/stores/<seller-id>`
to test the seller’s shop. The old public seller route still works.

Watch & Shop is hidden until `IKIO_EDITORIAL_YOUTUBE_ID` and
`IKIO_EDITORIAL_VIDEO_TITLE` are configured with an approved video.
`IKIO_EDITORIAL_CATEGORY_ID` optionally links the editorial to a category.
The player loads only after the customer chooses Play. Trending based on real
sales, paid placements and a fully isolated Demo/Live switch remain planned.
