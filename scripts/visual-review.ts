import puppeteer from "puppeteer";

async function runVisualReview() {
  console.log("========================================================");
  console.log("  ICM MADHUBANI — DETAILED VISUAL ACCEPTANCE AUDIT");
  console.log("========================================================\n");

  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  const page = await browser.newPage();

  // 1. Measure Desktop Loading Performance
  console.log("1. Measuring Desktop Performance (1440x900)...");
  await page.setViewport({ width: 1440, height: 900 });
  const t0 = Date.now();
  await page.goto("http://localhost:3000", { waitUntil: "networkidle0" });
  const desktopWallMs = Date.now() - t0;

  const desktopPerf = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const fcpEntry = performance.getEntriesByName("first-contentful-paint")[0];
    const resources = performance.getEntriesByType("resource");
    const totalBytes = resources.reduce((acc, r: any) => acc + (r.transferSize || 0), 0);
    return {
      domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd - nav.startTime),
      loadMs: Math.round(nav.loadEventEnd - nav.startTime),
      fcpMs: fcpEntry ? Math.round(fcpEntry.startTime) : null,
      resourceCount: resources.length,
      totalTransferBytes: totalBytes,
    };
  });

  console.log(`   Desktop Wall Clock Load: ${desktopWallMs}ms`);
  console.log(`   DOMContentLoaded: ${desktopPerf.domContentLoadedMs}ms`);
  console.log(`   Window Load Event: ${desktopPerf.loadMs}ms`);
  console.log(`   First Contentful Paint (FCP): ${desktopPerf.fcpMs}ms`);
  console.log(`   Total Network Requests: ${desktopPerf.resourceCount}`);
  console.log(`   Total Transferred: ${(desktopPerf.totalTransferBytes / 1024).toFixed(1)} KB`);

  // 2. Test Virtual Atelier Hotspot Interactivity
  console.log("\n2. Testing Virtual Atelier Hotspot & Scene Interactivity...");
  const initialTitle = await page.$eval("#drawer-feature-title", (el) => el.textContent?.trim());
  console.log(`   [Initial Madhubani Hotspot 1] Title: "${initialTitle}"`);

  // Click Hotspot 2
  await page.click("#atelier-hotspot-2");
  await new Promise((r) => setTimeout(r, 350));
  const hs2Title = await page.$eval("#drawer-feature-title", (el) => el.textContent?.trim());
  const hs2Desc = await page.$eval("#drawer-feature-desc", (el) => el.textContent?.trim());
  console.log(`   [Clicked Hotspot 2] Title: "${hs2Title}"`);
  console.log(`   [Clicked Hotspot 2] Desc: "${hs2Desc}"`);

  // Click Varanasi Tab
  await page.click("#atelier-tab-varanasi");
  await new Promise((r) => setTimeout(r, 350));
  const varanasiTitle = await page.$eval("#drawer-feature-title", (el) => el.textContent?.trim());
  const varanasiSceneImg = await page.$eval("#atelier-scene-img", (el) => (el as HTMLImageElement).src);
  console.log(`   [Switched to Varanasi] Title: "${varanasiTitle}"`);
  console.log(`   [Switched to Varanasi] Scene Img: "${varanasiSceneImg}"`);

  // Click Jaipur Tab
  await page.click("#atelier-tab-jaipur");
  await new Promise((r) => setTimeout(r, 350));
  const jaipurTitle = await page.$eval("#drawer-feature-title", (el) => el.textContent?.trim());
  console.log(`   [Switched to Jaipur] Title: "${jaipurTitle}"`);

  // 3. Inspect Broken Category Images
  console.log("\n3. Inspecting Category Pillar Images...");
  const categoryImageAudit = await page.evaluate(() => {
    const results: { name: string; src: string; complete: boolean; naturalWidth: number }[] = [];
    document.querySelectorAll(".category-pillar-card").forEach((card) => {
      const name = card.querySelector(".category-name")?.textContent?.trim() || "";
      const img = card.querySelector("img") as HTMLImageElement;
      if (img) {
        results.push({
          name,
          src: img.src,
          complete: img.complete,
          naturalWidth: img.naturalWidth,
        });
      }
    });
    return results;
  });

  categoryImageAudit.forEach((item) => {
    const isBroken = !item.complete || item.naturalWidth === 0;
    console.log(`   - ${item.name}: ${isBroken ? "BROKEN (naturalWidth 0)" : "LOADED OK (" + item.naturalWidth + "px)"} -> ${item.src}`);
  });

  // 4. Measure Mobile Loading Performance
  console.log("\n4. Measuring Mobile Performance (390x844)...");
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const tMobile0 = Date.now();
  await page.goto("http://localhost:3000", { waitUntil: "networkidle0" });
  const mobileWallMs = Date.now() - tMobile0;

  const mobilePerf = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const fcpEntry = performance.getEntriesByName("first-contentful-paint")[0];
    return {
      domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd - nav.startTime),
      loadMs: Math.round(nav.loadEventEnd - nav.startTime),
      fcpMs: fcpEntry ? Math.round(fcpEntry.startTime) : null,
    };
  });

  console.log(`   Mobile Wall Clock Load: ${mobileWallMs}ms`);
  console.log(`   Mobile DOMContentLoaded: ${mobilePerf.domContentLoadedMs}ms`);
  console.log(`   Mobile Window Load: ${mobilePerf.loadMs}ms`);
  console.log(`   Mobile FCP: ${mobilePerf.fcpMs}ms`);

  await browser.close();
  console.log("\n========================================================");
  console.log("  DETAILED VISUAL AUDIT COMPLETE");
  console.log("========================================================\n");
}

runVisualReview().catch(console.error);
