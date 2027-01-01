# JIKIO marketplace

The application serves the ICM Madhubani storefront, seller workspace and owner console from one TypeScript and Express process. The browser uses the static HTML, CSS and JavaScript in `public/`.

See the [customer marketplace changes and architecture decision](docs/phase-1-customer.md).

## Run locally

Use Node.js 24 and run these commands from the repository root.

```sh
npm ci
npm start
```

Open http://localhost:3000. Customers can register at `/account`. Seller applicants can register and apply at `/seller/onboarding`. Approved sellers sign in at `/seller/orders` and use the same workspace for inventory, catalogue and settlement views. Owner sign-in at `/admin` requires an authenticator code.

Normal startup begins with an empty merchant catalogue and no seeded accounts. For sample products, set `JIKIO_DEMO_MODE=true` before starting. To enable the local seller account `weaver@banaras.local`, set `JIKIO_DEMO_SELLER_PASSWORD`. For `owner@vespera.local`, set `JIKIO_DEMO_ADMIN_PASSWORD` and provide a 20-byte hex authenticator secret through `JIKIO_DEMO_ADMIN_TOTP_SECRET`. Production mode rejects the demo flag and requires a TLS PostgreSQL URL with explicit `sslmode=require` or `verify-full` and independently configured `JWT_SECRET`, `INTEGRATIONS_MASTER_KEY`, `STORAGE_SIGNING_SECRET` and `MFA_ENCRYPTION_KEY` values of at least 32 characters. Set an integration key in local development if you want provider settings to survive restarts. Older files encrypted with the previous development fallback require re-entering provider credentials.

## Original marketplace demo

Run `npm ci` followed by `npm run demo` (or `npm run demo -- 3001` for another port). Open the loopback URL printed in the terminal. This starts the original Express storefront, seller workspace and owner console with synthetic memory data, not the static Pages replica. The launcher generates temporary seller and owner credentials and prints them locally. Owner MFA remains required; the printed authenticator key is hexadecimal. Register a synthetic customer through the normal account page.

The launcher does not inherit database credentials or integration configuration. Never expose the terminal credentials or proxy this local demo to the public internet. Restarting resets the sample data. Features not implemented in the original marketplace remain unavailable; this is not a feature-completeness or hosted-release claim.

## PostgreSQL persistence

Set the server-side `DATABASE_URL` to a PostgreSQL connection string, then run `npm run db:deploy` and `npm start`. For a hosted Supabase project, use the session pooler or a direct connection. Set `DATABASE_CA_FILE` to the absolute CA certificate path when the connection needs a custom trust root. The application uses the private `jikio_app` schema and requires verified TLS for remote hosts. `DIRECT_URL` is optional and applies only to migrations.

Keep `JWT_SECRET` and `MFA_ENCRYPTION_KEY` stable across restarts. After migrating, configure a strong `OWNER_BOOTSTRAP_INVITE_TOKEN` and run `npm run auth:bootstrap-owner` from a private terminal. Add the one-time setup key to your authenticator. The CLI creates the first owner in the configured database and leaves it available to the server.

The memory demo remains available with `DATABASE_URL` and `DIRECT_URL` unset, `PERSISTENCE_BACKEND` unset and `JIKIO_DEMO_MODE=true`. Demo mode rejects PostgreSQL configuration, including loopback databases. Run PostgreSQL persistence checks separately against a disposable local database in development mode. Hosted checkout remains disabled until verified live payments are integrated.

## Verify changes

```sh
npm test
npm run typecheck
npm run build
```

For the restart and concurrent checkout check, configure a fresh disposable PostgreSQL database on loopback, run `npm run db:deploy`, then run `npm run db:verify`. The check creates sample records in that database.

## Release status

See the [Phase 0 audit](docs/phase-0.md), [implementation status](PROJECT_STATUS.md) for runtime boundaries and the [integration roadmap](docs/JIKIO_IMPLEMENTATION_ROADMAP.md) for release criteria.
