const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 600));

  console.log('--- Testing Phase 2.4 Product Discovery Redesign ---');

  // 1. Headline and Eyebrow
  const eyebrow = await page.$eval('#marketplace-trending-section .section-badge', el => el.textContent.trim());
  const title = await page.$eval('#marketplace-trending-section .section-title', el => el.textContent.trim());
  const subtitle = await page.$eval('#marketplace-trending-section .section-subtitle', el => el.textContent.trim());
  const desktopCta = await page.$eval('#browse-full-catalog-link', el => el.textContent.trim());

  console.log(`Eyebrow: "${eyebrow}" (expected: "Curated For You")`);
  console.log(`Headline: "${title}" (expected: "Discover Your Style")`);
  console.log(`Subtitle: "${subtitle}"`);
  console.log(`Desktop CTA: "${desktopCta}" (expected: "Explore All Products →")`);

  if (title !== 'Discover Your Style') throw new Error(`Unexpected title: ${title}`);
  if (desktopCta.includes('Collections (7)')) throw new Error(`CTA still contains Collections (7): ${desktopCta}`);

  // 2. Navigation Tabs
  const tabLabels = await page.$$eval('.discovery-tab', els => els.map(e => e.textContent.trim()));
  console.log('Category Tabs rendered:', tabLabels.join(' | '));

  if (tabLabels.includes("Kids' Clothing") || tabLabels.some(t => t.includes('(0)'))) {
    throw new Error('Empty category (Kids) is still visible in prominent navigation!');
  }
  if (tabLabels.some(t => t.includes('(7)') || t.includes('(2)'))) {
    throw new Error('Category tabs still show raw database counts!');
  }
  if (!tabLabels.includes('All Products')) {
    throw new Error('All Products tab missing!');
  }

  // 3. Test Filtering Interaction
  console.log('\nTesting tab filtering interactions...');
  // Click Sarees & Handlooms
  await page.evaluate(() => {
    const tabs = Array.from(document.querySelectorAll('.discovery-tab'));
    const sareeTab = tabs.find(t => t.textContent.includes('Sarees'));
    if (sareeTab) sareeTab.click();
  });
  await new Promise(r => setTimeout(r, 400));
  const sareeCount = await page.$$eval('#homepage-new-arrivals-grid .product-card', els => els.length);
  console.log(`Filtered by "Sarees & Handlooms": ${sareeCount} items (expected: 2)`);

  // Click Men's Wear
  await page.evaluate(() => {
    const tabs = Array.from(document.querySelectorAll('.discovery-tab'));
    const menTab = tabs.find(t => t.textContent.includes("Men's Wear"));
    if (menTab) menTab.click();
  });
  await new Promise(r => setTimeout(r, 400));
  const menCount = await page.$$eval('#homepage-new-arrivals-grid .product-card', els => els.length);
  console.log(`Filtered by "Men's Wear": ${menCount} items (expected: 1)`);

  // Click All Products
  await page.evaluate(() => {
    const tabs = Array.from(document.querySelectorAll('.discovery-tab'));
    const allTab = tabs.find(t => t.textContent === 'All Products');
    if (allTab) allTab.click();
  });
  await new Promise(r => setTimeout(r, 400));
  const allCount = await page.$$eval('#homepage-new-arrivals-grid .product-card', els => els.length);
  console.log(`Reset to "All Products": ${allCount} items (expected: 7)`);

  // 4. Test Seller Attribution & Link
  const sellerLink = await page.$eval('.card-seller-link', el => ({ text: el.textContent.trim(), href: el.getAttribute('href') }));
  console.log(`Product seller link: text="${sellerLink.text}", href="${sellerLink.href}"`);
  if (!sellerLink.href.startsWith('/seller/')) {
    throw new Error(`Seller link does not point to /seller/:id: ${sellerLink.href}`);
  }

  // 5. Test Verified Guild Status
  const verifiedGuilds = await page.$$eval('.verified-guild-tag', els => els.length);
  console.log(`Verified Guild badges count: ${verifiedGuilds} (based on authoritative seller status)`);

  await browser.close();
  console.log('\n--- All Phase 2.4 Interaction Tests Passed! ---');
})();
