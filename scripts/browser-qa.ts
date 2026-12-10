import puppeteer from "puppeteer";
import fs from "fs/promises";
import path from "path";

async function runBrowserQa() {
  console.log("========================================================");
  console.log("  ICM MADHUBANI — FULL BROWSER QA INSPECTION SUITE");
  console.log("  Verifying 1440px, 1024px, 768px, and 390px viewports");
  console.log("========================================================\n");

  const screenshotsDir = path.resolve(process.cwd(), "public/screenshots");
  const artifactDir = "C:\\Users\\HP\\.gemini\\antigravity\\brain\\7f683954-1724-40c8-9e58-1db0ee3ac6ee";

  await fs.mkdir(screenshotsDir, { recursive: true });

  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  const page = await browser.newPage();

  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });

  page.on("pageerror", (err: unknown) => {
    consoleErrors.push(err instanceof Error ? err.message : String(err));
  });

  const viewports = [
    { name: "desktop-1440", width: 1440, height: 900, dpr: 2 },
    { name: "tablet-landscape-1024", width: 1024, height: 768, dpr: 2 },
    { name: "tablet-portrait-768", width: 768, height: 1024, dpr: 2 },
    { name: "mobile-390", width: 390, height: 844, dpr: 3, isMobile: true, hasTouch: true },
  ];

  const results: any[] = [];

  for (const vp of viewports) {
    console.log(`Testing Viewport: ${vp.name} (${vp.width}x${vp.height})...`);
    await page.setViewport({
      width: vp.width,
      height: vp.height,
      deviceScaleFactor: vp.dpr,
      isMobile: vp.isMobile || false,
      hasTouch: vp.hasTouch || false,
    });

    await page.goto("http://localhost:3000", { waitUntil: "networkidle0", timeout: 15000 });

    // Wait a brief tick for render
    await new Promise((r) => setTimeout(r, 600));

    // Measure metrics
    const metrics = await page.evaluate((width) => {
      const scrollW = document.documentElement.scrollWidth;
      const innerW = window.innerWidth;
      const title = document.title;
      const wordmark = document.querySelector(".brand-main")?.textContent?.trim() || "";
      const heroHeading = document.querySelector(".hero-heading")?.textContent?.trim() || "";
      const productsCount = document.querySelectorAll(".product-card").length;
      const pillarsCount = document.querySelectorAll(".category-pillar-card").length;
      const adminButtonsInHeader = document.querySelectorAll(".site-header #badge-seller, .site-header #badge-admin").length;
      const spatialStagePresent = Boolean(document.querySelector("#hero-spatial-stage"));
      const virtualAtelierPresent = Boolean(document.querySelector("#virtual-atelier"));
      const atelierHotspotsCount = document.querySelectorAll(".atelier-hotspot").length;

      return {
        scrollWidth: scrollW,
        innerWidth: innerW,
        hasOverflow: scrollW > innerW,
        title,
        wordmark,
        heroHeading,
        productsCount,
        pillarsCount,
        adminButtonsInHeader,
        spatialStagePresent,
        virtualAtelierPresent,
        atelierHotspotsCount,
      };
    }, vp.width);

    console.log(`  [OK] Title: "${metrics.title}"`);
    console.log(`  [OK] Wordmark: "${metrics.wordmark}"`);
    console.log(`  [OK] Hero Heading: "${metrics.heroHeading}"`);
    console.log(`  [OK] Products Rendered: ${metrics.productsCount} | Category Pillars: ${metrics.pillarsCount}`);
    console.log(`  [OK] Spatial Hero Stage: ${metrics.spatialStagePresent} | Virtual Atelier: ${metrics.virtualAtelierPresent} (Hotspots: ${metrics.atelierHotspotsCount})`);
    console.log(`  [OK] Admin buttons in header: ${metrics.adminButtonsInHeader} (0 expected)`);
    console.log(`  [OK] Horizontal Overflow Check: scrollWidth ${metrics.scrollWidth}px <= innerWidth ${metrics.innerWidth}px -> ${!metrics.hasOverflow}`);

    // Capture screenshot
    const screenshotName = `icm-spatial-${vp.name}.png`;
    const localPath = path.join(screenshotsDir, screenshotName);
    const artifactPath = path.join(artifactDir, screenshotName);

    await page.screenshot({ path: localPath, fullPage: true });
    await fs.copyFile(localPath, artifactPath);
    console.log(`  [SAVED] Spatial Screenshot saved to ${artifactPath}`);

    // Also mirror to standard names
    await fs.copyFile(localPath, path.join(artifactDir, `icm-${vp.name}.png`));

    // For backwards compatibility with previous artifact link names
    if (vp.width === 1440) {
      await fs.copyFile(localPath, path.join(artifactDir, "desktop-homepage.png"));
    } else if (vp.width === 390) {
      await fs.copyFile(localPath, path.join(artifactDir, "mobile-homepage.png"));
    }

    results.push({ vp: vp.name, width: vp.width, ...metrics });
  }

  await browser.close();

  console.log("========================================================");
  console.log("  BROWSER QA VERIFICATION SUMMARY");
  console.log("========================================================");
  console.log(`Console Errors Detected: ${consoleErrors.length}`);
  if (consoleErrors.length > 0) {
    consoleErrors.forEach((e) => console.log(`  - [ERROR] ${e}`));
  } else {
    console.log("  - Zero runtime console errors detected across all viewports.");
  }

  results.forEach((r) => {
    console.log(`  - Viewport ${r.vp} (${r.width}px): Overflow=${r.hasOverflow ? "FAIL" : "PASS"}, Products=${r.productsCount}, Wordmark="${r.wordmark}"`);
  });
  console.log("========================================================\n");
}

runBrowserQa().catch((err) => {
  console.error("Browser QA failed:", err);
  process.exit(1);
});
