# JIKIO marketplace

The application serves the ICM Madhubani storefront, seller workspace and owner console from one TypeScript and Express process. The browser uses the static HTML, CSS and JavaScript in `public/`.

## Run locally

Use Node.js 24 and run these commands from the repository root.

```sh
npm ci
npm start
```

Open http://localhost:3000. Customers can register at `/account`. Seller applicants can register and apply at `/seller/onboarding`. Approved sellers sign in at `/seller/orders` and use the same workspace for inventory, catalogue and settlement views. Owner sign-in at `/admin` requires an authenticator code.

Normal startup begins with an empty merchant catalogue and no seeded accounts. For sample products, set `JIKIO_DEMO_MODE=true` before starting. To enable the local seller account `weaver@banaras.local`, set `JIKIO_DEMO_SELLER_PASSWORD`. For `owner@vespera.local`, set `JIKIO_DEMO_ADMIN_PASSWORD` and provide a 20-byte hex authenticator secret through `JIKIO_DEMO_ADMIN_TOTP_SECRET`. Production mode rejects the demo flag and requires independently configured `JWT_SECRET` and `INTEGRATIONS_MASTER_KEY` values of at least 32 bytes. Set an integration key in local development if you want provider settings to survive restarts. Older files encrypted with the previous development fallback require re-entering provider credentials.

## Verify changes

```sh
npm test
npm run typecheck
npm run build
```

## Release status

See [implementation status](PROJECT_STATUS.md) for runtime boundaries and the [integration roadmap](docs/JIKIO_IMPLEMENTATION_ROADMAP.md) for release criteria.
