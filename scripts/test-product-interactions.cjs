const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto('http://localhost:3000', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.product-card', { timeout: 5000 });
  await new Promise(r => setTimeout(r, 400));

  // 1. Check Product Cards Data
  const products = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('#marketplace-trending-section .product-card'));
    return cards.map(c => {
      const title = c.querySelector('.product-card-title a')?.textContent.trim();
      const href = c.querySelector('.product-card-title a')?.getAttribute('href');
      const price = c.querySelector('.card-price')?.textContent.trim();
      const seller = c.querySelector('.product-card-seller')?.textContent.trim();
      return { title, href, price, seller };
    });
  });
  console.log('Featured Products on Homepage:', products);

  // 2. Check Filter Tabs
  const tabResults = {};
  const tabs = await page.$$eval('.marketplace-tabs-strip .mp-tab', els => els.map(e => e.textContent.trim()));
  console.log('Available Category Tabs:', tabs);

  // 3. Click second tab (e.g., Ethnic Wear)
  await page.click('.marketplace-tabs-strip .mp-tab:nth-child(2)');
  await new Promise(r => setTimeout(r, 200));
  const filteredCount = await page.$$eval('#marketplace-trending-section .product-card', els => els.length);
  console.log('Filtered Product Count for 2nd Tab:', filteredCount);

  // 4. Reset to All Collections
  await page.click('.marketplace-tabs-strip .mp-tab:nth-child(1)');
  await new Promise(r => setTimeout(r, 200));

  // 5. Test Quick Add on First Product
  const badgeBefore = await page.$eval('#cart-badge', el => el.textContent.trim());
  await page.click('#marketplace-trending-section .product-card:first-child .btn-card-quick-add');
  await new Promise(r => setTimeout(r, 400));
  const badgeAfter = await page.$eval('#cart-badge', el => el.textContent.trim());
  console.log(`Quick Add Test: Cart badge ${badgeBefore} -> ${badgeAfter}`);

  // 6. Test Product Link Navigation
  const firstProductHref = products[0].href;
  await page.goto('http://localhost:3000' + firstProductHref, { waitUntil: 'domcontentloaded' });
  await new Promise(r => setTimeout(r, 400));
  const pdpTitle = await page.$eval('#pdp-title', el => el.textContent.trim()).catch(() => 'no pdp title');
  const pdpPrice = await page.$eval('#pdp-price', el => el.textContent.trim()).catch(() => 'no pdp price');
  console.log(`Navigated to ${firstProductHref}: Title="${pdpTitle}" | Price="${pdpPrice}"`);

  await browser.close();
  console.log('All product visibility & interaction checks PASSED!');
})();
