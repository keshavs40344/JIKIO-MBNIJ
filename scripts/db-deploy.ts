import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { marketplaceDatabaseUrl } from "../src/database/repository-factory.js";

try {
  const url = marketplaceDatabaseUrl(process.env, true);
  if (!url) throw new Error("Set DATABASE_URL or DIRECT_URL before applying migrations.");
  const prisma = createRequire(import.meta.url).resolve("prisma/build/index.js");
  const result = spawnSync(process.execPath, [prisma, "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url },
    encoding: "utf8",
  });
  if (result.status !== 0) {
    const errorCodes = [...new Set((result.stderr ?? "").match(/\bP\d{4}\b/g) ?? [])];
    console.error("JIKIO database migration failed.", errorCodes.join(", "));
    process.exitCode = 1;
  } else {
    console.log("JIKIO database migrations are up to date.");
  }
} catch {
  console.error("JIKIO database migration could not start. Check the server-side database configuration.");
  process.exitCode = 1;
}
