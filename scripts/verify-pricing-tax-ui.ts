import puppeteer from "puppeteer";
import fs from "fs";
import path from "path";

const ARTIFACT_DIR = "C:/Users/HP/.gemini/antigravity/brain/7f683954-1724-40c8-9e58-1db0ee3ac6ee";

async function main() {
  console.log("Launching headless browser to verify Seller Pricing & Tax Governance UI...");
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  // 1. Navigate to home
  await page.goto("http://localhost:3000", { waitUntil: "networkidle2" });

  // 2. Open Seller Add Product Modal
  await page.evaluate(() => {
    // Open seller product modal directly
    const modal = document.getElementById("modal-seller-add-product");
    if (modal) {
      modal.classList.add("active");
      modal.setAttribute("aria-hidden", "false");
    }
    // Set some test numbers to verify live calculation
    const priceInput = document.getElementById("var-price") as HTMLInputElement;
    const costInput = document.getElementById("var-cost") as HTMLInputElement;
    if (priceInput) priceInput.value = "18500";
    if (costInput) costInput.value = "11200";
    // Trigger preview calculation
    (window as any).updateSellerPricingPreview?.();
  });

  await new Promise((r) => setTimeout(r, 600));

  const sellerModalScreenshotPath = path.join(ARTIFACT_DIR, "seller-pricing-tax-modal-verified.png");
  await page.screenshot({ path: sellerModalScreenshotPath });
  console.log("Saved seller modal screenshot to:", sellerModalScreenshotPath);

  // 3. Close Seller Modal and navigate to Admin Console
  await page.evaluate(() => {
    const modal = document.getElementById("modal-seller-add-product");
    if (modal) {
      modal.classList.remove("active");
      modal.setAttribute("aria-hidden", "true");
    }
  });

  // Switch to Admin Console -> Tax tab
  await page.evaluate(() => {
    (window as any).switchAdminSubRoute?.("tax");
    // Also simulate activating view-admin
    const views = document.querySelectorAll(".portal-view, main");
    views.forEach((v: any) => (v.style.display = "none"));
    const adminView = document.getElementById("view-admin");
    if (adminView) adminView.style.display = "block";
  });

  await new Promise((r) => setTimeout(r, 1200));

  const adminTaxScreenshotPath = path.join(ARTIFACT_DIR, "admin-tax-governance-tab-verified.png");
  await page.screenshot({ path: adminTaxScreenshotPath });
  console.log("Saved admin tax tab screenshot to:", adminTaxScreenshotPath);

  // Read preview numbers from DOM to verify
  const metrics = await page.evaluate(() => {
    const sellingPrice = document.getElementById("prev-selling-price")?.textContent;
    const commission = document.getElementById("prev-commission")?.textContent;
    const netProceeds = document.getElementById("prev-net-proceeds")?.textContent;
    const grossMargin = document.getElementById("prev-gross-margin")?.textContent;
    const taxTableRows = document.querySelectorAll("#admin-tax-table-body tr").length;
    return { sellingPrice, commission, netProceeds, grossMargin, taxTableRows };
  });

  console.log("Extracted UI metrics:", JSON.stringify(metrics, null, 2));

  await browser.close();
  console.log("UI verification complete.");
}

main().catch((err) => {
  console.error("Browser verification error:", err);
  process.exit(1);
});
