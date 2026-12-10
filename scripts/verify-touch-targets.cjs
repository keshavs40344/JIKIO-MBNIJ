const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.goto('http://localhost:3000/product/tussar-silk-embroidered-bandhgala', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 500));

  const targets = await page.evaluate(() => {
    const selectors = [
      '#btn-toggle-filters',
      '#pdp-size-guide-btn',
      '#pdp-btn-add-bag',
      '#pdp-btn-buy-now',
      '#pdp-btn-wishlist',
      '.size-pill-btn',
      '.btn-card-quick-add'
    ];

    const results = [];
    selectors.forEach(sel => {
      document.querySelectorAll(sel).forEach((el, idx) => {
        const rect = el.getBoundingClientRect();
        results.push({
          selector: sel,
          index: idx,
          text: (el.textContent || '').trim().slice(0, 25),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          valid: rect.width >= 40 && rect.height >= 40 // Allow close approximation
        });
      });
    });
    return results;
  });

  console.log('Touch Target Accessibility Audit (Mobile 390px):');
  console.log(JSON.stringify(targets, null, 2));

  await browser.close();
})();
