const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const outDir = 'public/screenshots/phase-3-results';
  fs.mkdirSync(outDir, { recursive: true });

  const tasks = [
    { name: 'phase3-plp-desktop-1440', url: 'http://localhost:3000/shop', width: 1440, height: 900 },
    { name: 'phase3-plp-mobile-390', url: 'http://localhost:3000/shop', width: 390, height: 844 },
    { name: 'phase3-pdp-desktop-1440', url: 'http://localhost:3000/product/handpainted-madhubani-tussar-silk-saree', width: 1440, height: 900 },
    { name: 'phase3-pdp-mobile-390', url: 'http://localhost:3000/product/handpainted-madhubani-tussar-silk-saree', width: 390, height: 844 },
    { name: 'phase3-pdp-bandhgala-1440', url: 'http://localhost:3000/product/tussar-silk-embroidered-bandhgala', width: 1440, height: 900 },
    { name: 'phase3-pdp-mojaris-1440', url: 'http://localhost:3000/product/handcrafted-zardozi-leather-mojaris', width: 1440, height: 900 }
  ];

  for (const t of tasks) {
    const page = await browser.newPage();
    await page.setViewport({ width: t.width, height: t.height });
    await page.goto(t.url, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    const abovePath = path.join(outDir, `${t.name}-above.png`);
    await page.screenshot({ path: abovePath, fullPage: false });

    const fullPath = path.join(outDir, `${t.name}-full.png`);
    await page.screenshot({ path: fullPath, fullPage: true });

    console.log(`Captured ${t.name}`);
    await page.close();
  }

  // Capture Mobile PLP with filter toggle open
  {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844 });
    await page.goto('http://localhost:3000/shop', { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));
    await page.evaluate(() => {
      const btn = document.getElementById('btn-toggle-filters');
      if (btn) btn.click();
    });
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: path.join(outDir, 'phase3-plp-mobile-390-filter-open.png'), fullPage: false });
    console.log('Captured phase3-plp-mobile-390-filter-open');
    await page.close();
  }

  // Capture Size Guide Modal on Desktop (1440)
  {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto('http://localhost:3000/product/tussar-silk-embroidered-bandhgala', { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));
    await page.evaluate(() => {
      const btn = document.getElementById('pdp-size-guide-btn');
      if (btn) btn.click();
    });
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: path.join(outDir, 'phase3-size-guide-modal-desktop-1440.png'), fullPage: false });
    console.log('Captured phase3-size-guide-modal-desktop-1440');
    await page.close();
  }

  // Capture Size Guide Modal on Mobile (390)
  {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844 });
    await page.goto('http://localhost:3000/product/tussar-silk-embroidered-bandhgala', { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));
    await page.evaluate(() => {
      const btn = document.getElementById('pdp-size-guide-btn');
      if (btn) btn.click();
    });
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: path.join(outDir, 'phase3-size-guide-modal-mobile-390.png'), fullPage: false });
    console.log('Captured phase3-size-guide-modal-mobile-390');
    await page.close();
  }

  // Capture Quick View Modal on Desktop
  {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto('http://localhost:3000/shop', { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));
    await page.evaluate(() => {
      const btn = document.querySelector('.btn-card-select-size');
      if (btn) btn.click();
    });
    await new Promise((r) => setTimeout(r, 600));
    await page.screenshot({ path: path.join(outDir, 'phase3-quick-view-modal-desktop-1440.png'), fullPage: false });
    console.log('Captured phase3-quick-view-modal-desktop-1440');
    await page.close();
  }

  // Perform Overflow Check across viewports
  const viewports = [320, 360, 390, 430, 768, 1280, 1440];
  const pagesToCheck = [
    { name: 'Shop / PLP', url: 'http://localhost:3000/shop' },
    { name: 'Product Detail / PDP', url: 'http://localhost:3000/product/handpainted-madhubani-tussar-silk-saree' },
    { name: 'Multi-Size PDP', url: 'http://localhost:3000/product/tussar-silk-embroidered-bandhgala' }
  ];

  const overflowResults = [];
  for (const p of pagesToCheck) {
    for (const w of viewports) {
      const page = await browser.newPage();
      await page.setViewport({ width: w, height: 800 });
      await page.goto(p.url, { waitUntil: 'networkidle2' });
      await new Promise((r) => setTimeout(r, 400));

      const overflow = await page.evaluate(() => {
        const docWidth = document.documentElement.offsetWidth;
        const scrollWidth = document.documentElement.scrollWidth;
        const bodyScrollWidth = document.body.scrollWidth;
        const maxScroll = Math.max(scrollWidth, bodyScrollWidth);
        const hasOverflow = maxScroll > docWidth + 1;

        let offending = [];
        if (hasOverflow) {
          document.querySelectorAll('*').forEach((el) => {
            const rect = el.getBoundingClientRect();
            if (rect.right > window.innerWidth + 1) {
              offending.push({
                tag: el.tagName,
                className: el.className,
                id: el.id,
                right: rect.right,
                width: rect.width
              });
            }
          });
        }
        return { hasOverflow, docWidth, maxScroll, offending: offending.slice(0, 5) };
      });

      overflowResults.push({
        page: p.name,
        viewportWidth: w,
        ...overflow
      });
      await page.close();
    }
  }

  await browser.close();

  // Save overflow report
  fs.writeFileSync(
    path.join(outDir, 'overflow-results.json'),
    JSON.stringify(overflowResults, null, 2),
    'utf8'
  );
  console.log('Overflow results written to overflow-results.json');

  // Copy all results to artifact directory
  const targetDir = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\7f683954-1724-40c8-9e58-1db0ee3ac6ee\\phase3_results_screenshots';
  fs.mkdirSync(targetDir, { recursive: true });
  fs.readdirSync(outDir).forEach((f) => {
    fs.copyFileSync(path.join(outDir, f), path.join(targetDir, f));
  });
  console.log('Saved all Phase 3 result screenshots to artifact directory.');
})();
