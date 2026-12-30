# IKIO live inventory

Use the root Render blueprint for the first deployment of the Express marketplace. The separate GitHub Pages project serves only the design preview. Keep its saved items, example stores and sample stock isolated.

1. Connect the repository on Render and select the main branch. Review the free web service plan and region before deploying. Leave automatic deploys off.
2. Enter DATABASE_URL only in the server's secret configuration. Use the JIKIO Supabase session pooler on port 5432, database postgres, the project-specific user, URL-encoded credentials and sslmode=require. For a private trust root configure DATABASE_CA_FILE with the mounted CA certificate path. Never put a connection string into Pages, repository files, logs or chat.
3. For an existing installation preserve its original secret values. Generated keys are for first use only. Keep MFA and integrations keys stable. Do not reset a database. Apply any reviewed pending Prisma migrations separately with npm run db:deploy before updating.
4. The launch guard verifies the project, production settings, repository connection and approved listing query. Empty inventory is a valid result. Verify /api/v1/ready and /api/v1/products. Configure IKIO_LIVE_ORIGIN to the exact HTTPS origin assigned to the service for browser writes.
5. Use the existing owner bootstrap process from a private terminal if no owner exists. Sellers apply through /seller/onboarding. Only approved listings from approved sellers with active categories, active variants and positive available stock are eligible for marketplace display. Verify stock through the seller workspace. No payment processing is enabled.
6. On failure suspend the web service or revert to the last verified release with the same keys. Keep the database and preview intact.
