import { createApp } from "./server/app.js";
import { FoundationRepository } from "./database/repository.js";

const PORT = Number(process.env.PORT || 3000);
const demoMode = process.env.JIKIO_DEMO_MODE === "true";
if (demoMode && process.env.NODE_ENV === "production") {
  throw new Error("JIKIO_DEMO_MODE is restricted to local development.");
}

const repo = new FoundationRepository(undefined, { seedDemoCatalog: demoMode });
if (demoMode) repo.seedDemoUsers();
const app = createApp({ repo, allowSimulatedCheckout: demoMode });

app.listen(PORT, () => {
  console.log(`================================================================`);
  console.log(`  VESPERA ATELIER — FASHION MARKETPLACE ENGINE ACTIVE`);
  console.log(`  Storefront & Portals: http://localhost:${PORT}`);
  console.log(`  API Base URL:         http://localhost:${PORT}/api/v1`);
  console.log(`  Health Check:         http://localhost:${PORT}/api/v1/health`);
  console.log(`================================================================`);
});
