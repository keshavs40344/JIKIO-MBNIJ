const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const viewports = [
    { name: 'mobile-360', width: 360, height: 740 },
    { name: 'mobile-390', width: 390, height: 844 },
    { name: 'tablet-768', width: 768, height: 1024 },
    { name: 'laptop-1280', width: 1280, height: 800 },
    { name: 'desktop-1440', width: 1440, height: 900 }
  ];

  const outDir = 'public/screenshots/phase-2-1';
  fs.mkdirSync(outDir, { recursive: true });

  for (const vp of viewports) {
    const page = await browser.newPage();
    await page.setViewport({ width: vp.width, height: vp.height, deviceScaleFactor: 1 });
    await page.goto('http://localhost:3000', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.product-card', { timeout: 5000 }).catch(() => {});
    await new Promise(r => setTimeout(r, 400));

    // Above fold
    const abovePath = path.join(outDir, `phase2-1-${vp.name}-above-fold.png`);
    await page.screenshot({ path: abovePath, fullPage: false });

    // Full page
    const fullPath = path.join(outDir, `phase2-1-${vp.name}-full.png`);
    await page.screenshot({ path: fullPath, fullPage: true });

    console.log(`Captured updated screenshots for ${vp.name}`);
    await page.close();
  }

  await browser.close();

  // Copy to brain artifact directory
  const targetDir = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\7f683954-1724-40c8-9e58-1db0ee3ac6ee\\phase2_1_screenshots';
  fs.mkdirSync(targetDir, { recursive: true });
  const files = fs.readdirSync(outDir);
  files.forEach(f => {
    fs.copyFileSync(path.join(outDir, f), path.join(targetDir, f));
  });
  console.log(`Copied ${files.length} updated Phase 2.1 screenshots to artifact dir.`);
})();
