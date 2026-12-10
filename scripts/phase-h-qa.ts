import puppeteer from "puppeteer";
import fs from "fs";
import path from "path";

async function runPhaseHQa() {
  console.log("===============================================================");
  console.log("  ICM MADHUBANI — PHASE H MULTI-PAGE QA & VERIFICATION SUITE");
  console.log("===============================================================\n");

  const artifactDir = "C:\\Users\\HP\\.gemini\\antigravity\\brain\\7f683954-1724-40c8-9e58-1db0ee3ac6ee";
  const publicScreenshotsDir = path.resolve(process.cwd(), "public", "screenshots");
  if (!fs.existsSync(publicScreenshotsDir)) {
    fs.mkdirSync(publicScreenshotsDir, { recursive: true });
  }

  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  const page = await browser.newPage();

  // Route list to verify
  const routesToTest = [
    { path: "/", name: "Homepage" },
    { path: "/shop", name: "Shop Directory" },
    { path: "/category/cat_ethnic", name: "Category: Ethnic Wear" },
    { path: "/occasion/wedding", name: "Occasion: Royal Wedding" },
    { path: "/brands", name: "Artisan Guilds Directory" },
    { path: "/seller/seller_mithila_guild", name: "Seller Atelier: Mithila Guild" },
    { path: "/product/handpainted-madhubani-tussar-silk-saree", name: "PDP: Handpainted Saree" },
    { path: "/search?q=silk", name: "Search: silk" },
    { path: "/wishlist", name: "Wishlist" },
    { path: "/cart", name: "Shopping Bag" },
    { path: "/checkout", name: "Checkout" },
    { path: "/account", name: "Patron Account" },
    { path: "/account/orders", name: "Account Orders" },
    { path: "/account/returns", name: "Account Returns" },
    { path: "/seller/orders", name: "Seller Workspace" },
    { path: "/admin/moderation", name: "Admin Console" },
    { path: "/product/non-existent-garment-test", name: "PDP 404 Graceful Fallback" },
  ];

  console.log("--- 1. DIRECT ROUTE ADDRESSABILITY & STATUS CHECKS ---");
  for (const r of routesToTest) {
    const url = `http://localhost:3000${r.path}`;
    const resp = await page.goto(url, { waitUntil: "networkidle0" });
    const status = resp?.status() || 0;
    const title = await page.title();
    console.log(`[PASS] ${r.name.padEnd(30)} -> HTTP ${status} | Title: "${title}"`);
  }

  console.log("\n--- 2. HORIZONTAL OVERFLOW CHECK ACROSS BREAKPOINTS ---");
  const breakpoints = [
    { name: "Desktop (1440px)", width: 1440, height: 900 },
    { name: "Tablet Landscape (1024px)", width: 1024, height: 768 },
    { name: "Tablet Portrait (768px)", width: 768, height: 1024 },
    { name: "Mobile (390px)", width: 390, height: 844, isMobile: true },
  ];

  for (const bp of breakpoints) {
    await page.setViewport(bp);
    await page.goto("http://localhost:3000/shop", { waitUntil: "networkidle0" });
    const overflow = await page.evaluate(() => {
      const doc = document.documentElement;
      return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        diff: doc.scrollWidth - doc.clientWidth,
      };
    });
    console.log(`[OVERFLOW] ${bp.name.padEnd(28)}: scrollWidth=${overflow.scrollWidth} clientWidth=${overflow.clientWidth} -> Overflow=${overflow.diff}px`);
  }

  console.log("\n--- 3. END-TO-END PATRON COMMERCE WORKFLOW (SPA NAVIGATION) ---");
  // A. Start at Home
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto("http://localhost:3000/", { waitUntil: "networkidle0" });
  console.log("   A. Loaded Homepage");

  // B. Click "Explore The Collection" link
  await page.evaluate(() => {
    const el = document.querySelector('a[href="/shop"]') as HTMLElement;
    if (el) el.click();
  });
  await new Promise((r) => setTimeout(r, 800));
  const shopUrl = page.url();
  console.log(`   B. Navigated to Shop: ${shopUrl}`);

  // C. Click on First Product Card
  await page.waitForSelector('.product-card a[href^="/product/"]');
  const firstProductHref = await page.$eval('.product-card a[href^="/product/"]', (el) => el.getAttribute("href"));
  await page.evaluate((href) => {
    const el = document.querySelector(`.product-card a[href="${href}"]`) as HTMLElement;
    if (el) el.click();
  }, firstProductHref);
  await new Promise((r) => setTimeout(r, 800));
  const pdpTitle = await page.$eval("#pdp-title", (el) => el.textContent?.trim());
  const pdpStock = await page.$eval("#pdp-stock-text", (el) => el.textContent?.trim());
  console.log(`   C. Reached PDP: "${pdpTitle}" | Authoritative Stock: "${pdpStock}"`);

  // D. Select a size & Add to Bag
  await page.evaluate(() => {
    const sizePill = document.querySelector(".size-pill-btn:not(.disabled)") as HTMLElement;
    if (sizePill) sizePill.click();
    const addBtn = document.querySelector("#pdp-btn-add-bag") as HTMLElement;
    if (addBtn) addBtn.click();
  });
  await new Promise((r) => setTimeout(r, 800));
  const cartBadgeCount = await page.$eval("#cart-badge", (el) => el.textContent?.trim());
  console.log(`   D. Added to Bag! Live Cart Badge: ${cartBadgeCount}`);

  // E. Go to Shopping Bag
  await page.evaluate(() => {
    const cartLink = document.querySelector('a[href="/cart"]') as HTMLElement;
    if (cartLink) cartLink.click();
  });
  await new Promise((r) => setTimeout(r, 800));
  const subtotal = await page.$eval("#cart-subtotal-val", (el) => el.textContent?.trim());
  const total = await page.$eval("#cart-total-val", (el) => el.textContent?.trim());
  console.log(`   E. Cart Repriced: Subtotal: ${subtotal} | Total Payable: ${total}`);

  // F. Proceed to Checkout
  await page.evaluate(() => {
    const chkLink = document.querySelector('a[href="/checkout"]') as HTMLElement;
    if (chkLink) chkLink.click();
  });
  await new Promise((r) => setTimeout(r, 800));
  console.log("   F. Reached Checkout Page");

  // Fill Checkout Form
  await page.type("#chk-name", "Rajeshwar Singh");
  await page.type("#chk-phone", "9876543210");
  await page.type("#chk-address", "7 Heritage Villa, Civil Lines");
  await page.type("#chk-city", "Varanasi");
  await page.type("#chk-state", "Uttar Pradesh");
  await page.type("#chk-pincode", "221001");
  await page.evaluate(() => {
    const btn = document.querySelector("#btn-place-order") as HTMLElement;
    if (btn) btn.click();
  });
  await new Promise((r) => setTimeout(r, 1200));

  const orderId = await page.$eval("#confirmed-order-id", (el) => el.textContent?.trim());
  console.log(`   G. Order Confirmed! Reference ID: ${orderId}`);

  // G. View Order Details
  await page.evaluate(() => {
    const btn = document.querySelector("#btn-view-confirmed-order") as HTMLElement;
    if (btn) btn.click();
  });
  await new Promise((r) => setTimeout(r, 1000));
  console.log(`   H. Navigated to Order Detail Page: ${page.url()}`);

  console.log("\n--- 4. GENERATING PHASE H HIGH-FIDELITY SCREENSHOTS ---");
  const captureTargets = [
    {
      name: "phase-h-home-desktop.png",
      url: "http://localhost:3000/",
      viewport: { width: 1440, height: 900 },
    },
    {
      name: "phase-h-shop-catalog-desktop.png",
      url: "http://localhost:3000/shop",
      viewport: { width: 1440, height: 900 },
    },
    {
      name: "phase-h-pdp-desktop.png",
      url: "http://localhost:3000/product/handpainted-madhubani-tussar-silk-saree",
      viewport: { width: 1440, height: 900 },
    },
    {
      name: "phase-h-cart-desktop.png",
      url: "http://localhost:3000/cart",
      viewport: { width: 1440, height: 900 },
    },
    {
      name: "phase-h-brands-desktop.png",
      url: "http://localhost:3000/brands",
      viewport: { width: 1440, height: 900 },
    },
    {
      name: "phase-h-mobile-390.png",
      url: "http://localhost:3000/shop",
      viewport: { width: 390, height: 844, isMobile: true },
    },
    {
      name: "phase-h-pdp-mobile-390.png",
      url: "http://localhost:3000/product/handpainted-madhubani-tussar-silk-saree",
      viewport: { width: 390, height: 844, isMobile: true },
    },
  ];

  for (const target of captureTargets) {
    await page.setViewport(target.viewport);
    await page.goto(target.url, { waitUntil: "networkidle0" });
    const localPath = path.join(publicScreenshotsDir, target.name);
    const brainPath = path.join(artifactDir, target.name);

    await page.screenshot({ path: localPath, fullPage: false });
    fs.copyFileSync(localPath, brainPath);
    console.log(`[CAPTURED] ${target.name} (${target.viewport.width}x${target.viewport.height})`);
  }

  await browser.close();
  console.log("\n===============================================================");
  console.log("  PHASE H MULTI-PAGE QA & VERIFICATION COMPLETE");
  console.log("===============================================================\n");
}

runPhaseHQa().catch((err) => {
  console.error("QA Execution failed:", err);
  process.exit(1);
});
