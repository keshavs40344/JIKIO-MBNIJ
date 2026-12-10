import puppeteer from "puppeteer";
import path from "path";

async function run() {
  console.log("Launching browser for visual verification...");
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  // 1. Visit Admin Portal Settings -> API & Integrations
  console.log("Navigating to http://localhost:3000/admin/integrations...");
  await page.goto("http://localhost:3000/admin/integrations", { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 1500));

  const adminScreenshotPath = path.resolve(
    process.cwd(),
    "public",
    "screenshots",
    "admin-integrations-control-center-verified.png"
  );
  await page.screenshot({ path: adminScreenshotPath, fullPage: true });
  console.log(`Saved screenshot to ${adminScreenshotPath}`);

  // 2. Visit Checkout page
  console.log("Navigating to http://localhost:3000/checkout...");
  // Put an item in cart via localStorage
  await page.evaluate(() => {
    localStorage.setItem(
      "icm_cart",
      JSON.stringify([
        {
          variantId: "v_saree_crimson_free",
          quantity: 1,
        },
      ])
    );
  });
  await page.goto("http://localhost:3000/checkout", { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 1500));

  const checkoutScreenshotPath = path.resolve(
    process.cwd(),
    "public",
    "screenshots",
    "checkout-paytm-gateway-verified.png"
  );
  await page.screenshot({ path: checkoutScreenshotPath, fullPage: true });
  console.log(`Saved screenshot to ${checkoutScreenshotPath}`);

  await browser.close();
  console.log("Verification completed successfully.");
}

run().catch((err) => {
  console.error("Browser verification failed:", err);
  process.exit(1);
});
