const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const outDir = 'public/screenshots/phase-3-baseline';
  fs.mkdirSync(outDir, { recursive: true });

  const tasks = [
    { name: 'plp-desktop-1440', url: 'http://localhost:3000/shop', width: 1440, height: 900 },
    { name: 'plp-mobile-390', url: 'http://localhost:3000/shop', width: 390, height: 844 },
    { name: 'pdp-desktop-1440', url: 'http://localhost:3000/product/handpainted-madhubani-tussar-silk-saree', width: 1440, height: 900 },
    { name: 'pdp-mobile-390', url: 'http://localhost:3000/product/handpainted-madhubani-tussar-silk-saree', width: 390, height: 844 }
  ];

  for (const t of tasks) {
    const page = await browser.newPage();
    await page.setViewport({ width: t.width, height: t.height });
    await page.goto(t.url, { waitUntil: 'domcontentloaded' });
    await new Promise(r => setTimeout(r, 600));

    const abovePath = path.join(outDir, `baseline-${t.name}-above.png`);
    await page.screenshot({ path: abovePath, fullPage: false });

    const fullPath = path.join(outDir, `baseline-${t.name}-full.png`);
    await page.screenshot({ path: fullPath, fullPage: true });

    console.log(`Captured baseline for ${t.name}`);
    await page.close();
  }

  await browser.close();

  // Copy to brain artifact directory
  const targetDir = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\7f683954-1724-40c8-9e58-1db0ee3ac6ee\\phase3_baseline_screenshots';
  fs.mkdirSync(targetDir, { recursive: true });
  fs.readdirSync(outDir).forEach(f => {
    fs.copyFileSync(path.join(outDir, f), path.join(targetDir, f));
  });
  console.log('Saved baseline Phase 3 screenshots to artifact dir.');
})();
