const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const viewports = [
    { name: 'mobile-320', width: 320, height: 600 },
    { name: 'mobile-360', width: 360, height: 740 },
    { name: 'mobile-390', width: 390, height: 844 },
    { name: 'mobile-430', width: 430, height: 932 },
    { name: 'tablet-768', width: 768, height: 1024 },
    { name: 'laptop-1280', width: 1280, height: 800 },
    { name: 'desktop-1440', width: 1440, height: 900 }
  ];

  fs.mkdirSync('public/screenshots/phase-2', { recursive: true });

  const results = {};

  for (const vp of viewports) {
    const page = await browser.newPage();
    await page.setViewport({ width: vp.width, height: vp.height, deviceScaleFactor: 1 });
    await page.goto('http://localhost:3000', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.product-card', { timeout: 6000 }).catch(() => {});
    await new Promise(r => setTimeout(r, 600));

    // Measure product position and overflow
    const metrics = await page.evaluate(() => {
      const firstCard = document.querySelector('.product-card');
      const productSection = document.getElementById('marketplace-trending-section');
      const collectionsSection = document.getElementById('curated-collections-section');
      const trustBar = document.querySelector('.hero-trust-bar');
      const hero = document.getElementById('hero-campaign-carousel');
      
      const cardRect = firstCard ? firstCard.getBoundingClientRect() : null;
      const sectionRect = productSection ? productSection.getBoundingClientRect() : null;
      const collectionsRect = collectionsSection ? collectionsSection.getBoundingClientRect() : null;
      const trustRect = trustBar ? trustBar.getBoundingClientRect() : null;
      const heroRect = hero ? hero.getBoundingClientRect() : null;

      const scrollY = window.scrollY;

      const cards = document.querySelectorAll('.product-card');
      const collections = document.querySelectorAll('.category-editorial-card');

      return {
        firstCardTop: cardRect ? cardRect.top + scrollY : null,
        productSectionTop: sectionRect ? sectionRect.top + scrollY : null,
        curatedCollectionsTop: collectionsRect ? collectionsRect.top + scrollY : null,
        trustBarTop: trustRect ? trustRect.top + scrollY : null,
        heroHeight: heroRect ? heroRect.height : null,
        productCardCount: cards.length,
        collectionCardCount: collections.length,
        hasHorizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        documentHeight: document.documentElement.scrollHeight
      };
    });

    // Capture above-the-fold
    const aboveFoldPath = path.join('public', 'screenshots', 'phase-2', `phase2-${vp.name}-above-fold.png`);
    await page.screenshot({ path: aboveFoldPath, fullPage: false });

    // Capture full-page
    const fullPagePath = path.join('public', 'screenshots', 'phase-2', `phase2-${vp.name}-full.png`);
    await page.screenshot({ path: fullPagePath, fullPage: true });

    results[vp.name] = { ...metrics, aboveFold: aboveFoldPath, fullPage: fullPagePath };
    console.log(`[Phase 2 ${vp.name}] Card Y: ${metrics.firstCardTop}px | Overflow: ${metrics.hasHorizontalOverflow} (${metrics.scrollWidth}w / ${metrics.innerWidth}vw) | Products: ${metrics.productCardCount} | Collections: ${metrics.collectionCardCount}`);

    await page.close();
  }

  // Test Quick Add to Bag on Desktop
  console.log('Testing Quick Add interaction...');
  const testPage = await browser.newPage();
  await testPage.setViewport({ width: 1440, height: 900 });
  await testPage.goto('http://localhost:3000', { waitUntil: 'domcontentloaded' });
  await testPage.waitForSelector('.btn-card-quick-add', { timeout: 5000 });
  await new Promise(r => setTimeout(r, 500));

  // Click first Add to Bag button
  await testPage.click('.btn-card-quick-add');
  await new Promise(r => setTimeout(r, 600));

  const cartState = await testPage.evaluate(() => {
    const badge = document.getElementById('cart-badge');
    const drawer = document.getElementById('cart-drawer');
    return {
      badgeText: badge ? badge.textContent.trim() : null,
      badgeVisible: badge ? window.getComputedStyle(badge).display !== 'none' : false,
      drawerOpen: document.body.classList.contains('cart-drawer-open') || (drawer && window.getComputedStyle(drawer).display !== 'none')
    };
  });
  console.log('Cart Interaction Result:', cartState);

  // Test Search Overlay
  console.log('Testing Search Overlay & Suggested Terms...');
  await testPage.click('#header-search-trigger');
  await new Promise(r => setTimeout(r, 400));

  // Click a suggested pill: Tussar Silk
  const pillSelector = '.search-curated-pills button';
  await testPage.waitForSelector(pillSelector);
  const pills = await testPage.$$eval(pillSelector, els => els.map(e => e.textContent.trim()));
  console.log('Curated Search Pills:', pills);

  await testPage.close();
  await browser.close();

  fs.writeFileSync('public/screenshots/phase-2/phase2-metrics.json', JSON.stringify(results, null, 2));
  console.log('Verification finished. Saved to public/screenshots/phase-2/phase2-metrics.json');
})();
