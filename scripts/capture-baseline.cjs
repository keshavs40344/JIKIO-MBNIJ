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

  const results = {};

  for (const vp of viewports) {
    const page = await browser.newPage();
    await page.setViewport({ width: vp.width, height: vp.height, deviceScaleFactor: 1 });
    await page.goto('http://localhost:3000', { waitUntil: 'domcontentloaded' });
    // Wait a brief moment for products to render
    await page.waitForSelector('.product-card', { timeout: 5000 }).catch(() => {});
    await new Promise(r => setTimeout(r, 600));

    // Capture above the fold
    const aboveFoldPath = path.join('public', 'screenshots', 'baseline', `baseline-${vp.name}-above-fold.png`);
    await page.screenshot({ path: aboveFoldPath, fullPage: false });

    // Capture full page
    const fullPagePath = path.join('public', 'screenshots', 'baseline', `baseline-${vp.name}-full.png`);
    await page.screenshot({ path: fullPagePath, fullPage: true });

    // Measure product position
    const metrics = await page.evaluate(() => {
      const firstCard = document.querySelector('.product-card');
      const productSection = document.getElementById('product-cards-grid') || document.querySelector('.product-grid-section');
      const trustBar = document.querySelector('.hero-trust-bar');
      const hero = document.getElementById('campaign-carousel') || document.querySelector('.campaign-carousel');
      
      const cardRect = firstCard ? firstCard.getBoundingClientRect() : null;
      const sectionRect = productSection ? productSection.getBoundingClientRect() : null;
      const trustRect = trustBar ? trustBar.getBoundingClientRect() : null;
      const heroRect = hero ? hero.getBoundingClientRect() : null;

      const scrollY = window.scrollY;

      return {
        firstCardTop: cardRect ? cardRect.top + scrollY : null,
        productSectionTop: sectionRect ? sectionRect.top + scrollY : null,
        trustBarTop: trustRect ? trustRect.top + scrollY : null,
        heroHeight: heroRect ? heroRect.height : null,
        documentHeight: document.documentElement.scrollHeight,
        hasHorizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth
      };
    });

    results[vp.name] = { ...metrics, aboveFold: aboveFoldPath, fullPage: fullPagePath };
    console.log(`[Baseline ${vp.name}] Card Y: ${results[vp.name].firstCardTop}px | Section Y: ${results[vp.name].productSectionTop}px | Overflow: ${results[vp.name].hasHorizontalOverflow}`);
    await page.close();
  }

  await browser.close();
  fs.writeFileSync('public/screenshots/baseline/baseline-metrics.json', JSON.stringify(results, null, 2));
  console.log('Saved baseline metrics to public/screenshots/baseline/baseline-metrics.json');
})();
