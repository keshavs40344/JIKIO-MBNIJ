import { createApp } from "./server/app.js";
import { createMarketplaceRepository } from "./database/repository-factory.js";

const port = Number(process.env.PORT || 3000);

async function start() {
  const { repo, backend, demo } = createMarketplaceRepository();
  if(demo&&backend==="memory"&&process.env.IKIO_EXPANDED_DEMO==="true"){
    const {populateBuyerDemo}=await import("./storefront/buyer-demo.js");
    await populateBuyerDemo(repo);
  }
  const app = createApp({ repo, allowSimulatedCheckout: demo });
  if ("initialize" in repo) await repo.initialize();

  const server = app.listen(port, demo ? "127.0.0.1" : "0.0.0.0", () => {
    console.log(`JIKIO running on http://localhost:${port} (${backend}; checkout ${demo ? "simulation" : "disabled"})`);
  });

  const shutdown = () => {
    server.close(async () => {
      if ("disconnect" in repo) await repo.disconnect();
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

start().catch((error) => {
  // Driver errors may contain details from the connection string.
  const code = typeof error?.code === "string" && /^P\d{4}$/.test(error.code) ? ` (${error.code})` : "";
  console.error(`JIKIO startup failed${code}. Check runtime configuration and the database migration status.`);
  process.exitCode = 1;
});
