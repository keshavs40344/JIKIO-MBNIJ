import { CatalogueService } from "./database/catalogue-service.js";
import { createApp } from "./server/app.js";
import { FoundationRepository } from "./database/repository.js";

if (process.env.NODE_ENV === "production") {
  throw new Error("Production startup blocked: persistent marketplace storage and verified payment processing are required.");
}

const PORT = process.env.PORT || 3000;
const repo = new FoundationRepository();
if (process.env.JIKIO_ENABLE_DEMO_USERS === "true") repo.seedDemoUsers();
const databaseUrl = process.env.DATABASE_URL;
if (process.env.JIKIO_REQUIRE_DATABASE === "true" && !databaseUrl) {
  throw new Error("JIKIO database configuration is required.");
}
let catalogueService: CatalogueService | undefined;
if (databaseUrl) {
  // Node's built-in fetch is not a PostgreSQL driver; load the installed pg driver.
  const driverName = "pg";
  const { Pool } = await import(driverName).catch(() => {
    throw new Error("JIKIO database driver missing; install the PostgreSQL driver before startup.");
  });
  const ca = process.env.DATABASE_CA_CERT;
  const connection = new URL(databaseUrl);
  if (ca) {
    for (const key of ["sslmode", "sslcert", "sslkey", "sslrootcert", "ssl"]) connection.searchParams.delete(key);
  }
  const pool = new Pool({
    connectionString: connection.toString(),
    connectionTimeoutMillis: 5000,
    max: 5,
    ...(ca ? { ssl: { ca, rejectUnauthorized: true } } : {})
  });
  try {
    await pool.query("SELECT 1 FROM jikio_marketplace_catalogue LIMIT 1");
  } catch (error) {
    await pool.end();
    throw error;
  }
  catalogueService = new CatalogueService({ query: (sql, values) => pool.query(sql, values) });
  process.once("SIGTERM", () => { void pool.end().finally(() => process.exit(0)); });
}
const app = createApp({ repo, catalogueService });

app.listen(PORT, () => {
  console.log(`================================================================`);
  console.log(`  JIKIO — MARKETPLACE ENGINE ACTIVE`);
  console.log(`  Storefront & Portals: http://localhost:${PORT}`);
  console.log(`  API Base URL:         http://localhost:${PORT}/api/v1`);
  console.log(`  Health Check:         http://localhost:${PORT}/api/v1/health`);
  console.log(`================================================================`);
});
