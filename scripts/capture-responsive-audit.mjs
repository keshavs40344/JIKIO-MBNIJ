import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import puppeteer from "puppeteer";

const PORT = 38091;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = process.env.SCREENSHOT_DIR || path.resolve(process.cwd(), "../screenshots");

const VIEWPORTS = [
  { name: "320", width: 320, height: 800 },
  { name: "375", width: 375, height: 812 },
  { name: "430", width: 430, height: 932 },
  { name: "768", width: 768, height: 1024 },
  { name: "1024", width: 1024, height: 768 },
  { name: "1440", width: 1440, height: 900 },
  { name: "1920", width: 1920, height: 1080 },
];

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/v1/health`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Demo server failed to respond on ${url}`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const server = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    env: {
      ...process.env,
      NODE_ENV: "development",
      IKIO_MODE: "demo",
      PORT: String(PORT),
      DATABASE_URL: "",
      DIRECT_URL: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  try {
    await waitForServer(BASE_URL);

    // Verify demo catalog API live against running server
    const catRes = await fetch(`${BASE_URL}/api/v1/demo/catalog?page=1&limit=10`);
    const catJson = await catRes.json();
    console.log(`DEMO_CATALOG_API: status=${catRes.status} total=${catJson?.data?.total} items=${catJson?.data?.items?.length}`);

    const executablePath = findChrome();
    console.log(`CHROME_EXECUTABLE=${executablePath || "puppeteer-default"}`);

    const browser = await puppeteer.launch({
      headless: true,
      executablePath,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
    });

    try {
      const page = await browser.newPage();
      const consoleErrors = [];
      const failedRequests = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });
      page.on("response", (res) => {
        if (res.status() >= 400 && !res.url().includes("/favicon")) {
          failedRequests.push(`${res.status()} ${res.url()}`);
        }
      });

      const results = [];
      for (const vp of VIEWPORTS) {
        await page.setViewport({ width: vp.width, height: vp.height });
        await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle2", timeout: 25000 });
        const metrics = await page.evaluate(() => {
          const cssLoaded = Array.from(document.styleSheets).some((s) =>
            (s.href || "").includes("jikio-design-system.css")
          );
          return {
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            overflowX: document.documentElement.scrollWidth > window.innerWidth,
            cssLoaded,
            title: document.title,
            h1: document.querySelector("h1")?.textContent?.trim() || null,
          };
        });
        const file = path.join(OUT_DIR, `home-${vp.name}.png`);
        await page.screenshot({ path: file, fullPage: false });
        results.push({ viewport: vp.name, ...metrics, screenshot: file });
      }

      // Also capture /browse (script-free storefront) at 375 and 1440
      for (const vp of [{ name: "375", width: 375, height: 812 }, { name: "1440", width: 1440, height: 900 }]) {
        await page.setViewport({ width: vp.width, height: vp.height });
        await page.goto(`${BASE_URL}/browse`, { waitUntil: "networkidle2", timeout: 25000 });
        const file = path.join(OUT_DIR, `browse-${vp.name}.png`);
        await page.screenshot({ path: file, fullPage: false });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        results.push({ viewport: `browse-${vp.name}`, overflowX: overflow, screenshot: file });
      }

      console.log("AUDIT_RESULTS=" + JSON.stringify(results, null, 2));
      console.log("CONSOLE_ERRORS=" + JSON.stringify(consoleErrors));
      console.log("FAILED_REQUESTS=" + JSON.stringify(failedRequests));
    } finally {
      await browser.close();
    }
  } finally {
    server.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error("BROWSER_AUDIT_FAILED:", err);
  process.exit(1);
});
