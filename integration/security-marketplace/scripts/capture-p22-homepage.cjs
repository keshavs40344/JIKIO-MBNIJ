const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const outDir = 'public/screenshots/phase-2-2';
  fs.mkdirSync(outDir, { recursive: true });

  const tasks = [
    { name: 'current-homepage-desktop-1440', url: 'http://localhost:3000/', width: 1440, height: 900 },
    { name: 'current-homepage-mobile-390', url: 'http://localhost:3000/', width: 390, height: 844 },
    { name: 'current-brands-desktop-1440', url: 'http://localhost:3000/brands', width: 1440, height: 900 },
    { name: 'current-seller-store-desktop-1440', url: 'http://localhost:3000/seller/seller_mithila_guild', width: 1440, height: 900 }
  ];

  for (const t of tasks) {
    const page = await browser.newPage();
    await page.setViewport({ width: t.width, height: t.height });
    await page.goto(t.url, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    await page.screenshot({ path: path.join(outDir, `${t.name}-above.png`), fullPage: false });
    await page.screenshot({ path: path.join(outDir, `${t.name}-full.png`), fullPage: true });
    console.log(`Captured ${t.name}`);
    await page.close();
  }

  await browser.close();

  // Copy to brain artifact directory
  const targetDir = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\7f683954-1724-40c8-9e58-1db0ee3ac6ee\\phase2_2_audit_screenshots';
  fs.mkdirSync(targetDir, { recursive: true });
  fs.readdirSync(outDir).forEach((f) => {
    fs.copyFileSync(path.join(outDir, f), path.join(targetDir, f));
  });
  console.log('Saved Phase 2.2 audit screenshots to artifact directory.');
})();
