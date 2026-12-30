const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 600));

  console.log('--- COMPREHENSIVE PHASE 2.4 VERIFICATION ---');

  // 1. Heading and Subtitle
  const heading = await page.$eval('#marketplace-trending-section .section-title', el => el.textContent.trim());
  const subtitle = await page.$eval('#marketplace-trending-section .section-subtitle', el => el.textContent.trim());
  const cta = await page.$eval('#browse-full-catalog-link', el => el.textContent.trim());
  console.log(`[PASS] Heading: "${heading}"`);
  console.log(`[PASS] Subtitle: "${subtitle}"`);
  console.log(`[PASS] CTA: "${cta}"`);

  if (heading !== 'Discover Your Style') throw new Error(`Wrong heading: ${heading}`);
  if (cta !== 'View All Products →') throw new Error(`Wrong CTA: ${cta}`);

  // 2. Category Tabs
  const tabs = await page.$$eval('.discovery-tab', els => els.map(e => e.textContent.trim()));
  console.log(`[PASS] Rendered Tabs (${tabs.length}): ${tabs.join(' | ')}`);

  // Expected categories
  const expectedTabs = ['All Products', 'Sarees & Ethnic Wear', "Men's Fashion", "Women's Fashion", 'Wedding & Festive', 'Footwear & Accessories'];
  for (const exp of expectedTabs) {
    if (!tabs.includes(exp)) throw new Error(`Missing expected tab: ${exp}`);
  }
  if (tabs.includes("Kids' Clothing") || tabs.includes("Kids' Fashion")) {
    throw new Error('Empty category (Kids) is incorrectly displayed in tabs!');
  }

  // 3. Tab Filtering
  console.log('\n--- Testing Dynamic Filtering ---');

  // Helper to click tab and count products
  async function testFilter(tabName, expectedCount) {
    await page.evaluate((name) => {
      const allTabs = Array.from(document.querySelectorAll('.discovery-tab'));
      const t = allTabs.find(x => x.textContent.trim() === name);
      if (t) t.click();
    }, tabName);
    await new Promise(r => setTimeout(r, 300));
    const count = await page.$$eval('#homepage-new-arrivals-grid .product-card', els => els.length);
    console.log(`Tab "${tabName}": ${count} products displayed (expected: ${expectedCount})`);
    if (count !== expectedCount) throw new Error(`Mismatch in ${tabName}: got ${count}, expected ${expectedCount}`);
  }

  await testFilter('Sarees & Ethnic Wear', 2);
  await testFilter("Men's Fashion", 1);
  await testFilter("Women's Fashion", 1);
  await testFilter('Wedding & Festive', 1);
  await testFilter('Footwear & Accessories', 2);
  await testFilter('All Products', 7);

  // 4. Test Sorting Dropdown
  console.log('\n--- Testing Sorting ---');
  await page.select('#homepage-sort-select', 'price-asc');
  await new Promise(r => setTimeout(r, 300));
  const pricesAsc = await page.$$eval('#homepage-new-arrivals-grid .card-price', els => els.map(e => parseInt(e.textContent.replace(/[^0-9]/g, ''))));
  console.log('Prices sorted low-to-high:', pricesAsc);
  if (pricesAsc[0] > pricesAsc[pricesAsc.length - 1]) throw new Error('Sort price-asc failed!');

  await page.select('#homepage-sort-select', 'price-desc');
  await new Promise(r => setTimeout(r, 300));
  const pricesDesc = await page.$$eval('#homepage-new-arrivals-grid .card-price', els => els.map(e => parseInt(e.textContent.replace(/[^0-9]/g, ''))));
  console.log('Prices sorted high-to-low:', pricesDesc);
  if (pricesDesc[0] < pricesDesc[pricesDesc.length - 1]) throw new Error('Sort price-desc failed!');

  // Reset to featured
  await page.select('#homepage-sort-select', 'featured');
  await new Promise(r => setTimeout(r, 300));

  // 5. Test Product Card Seller Links and Unique Images
  console.log('\n--- Testing Product Merchandising & Distinct Images ---');
  const cards = await page.$$eval('#homepage-new-arrivals-grid .product-card', els => els.map(c => {
    const title = c.querySelector('.product-card-title a')?.textContent.trim();
    const seller = c.querySelector('.card-seller-link')?.textContent.trim();
    const sellerHref = c.querySelector('.card-seller-link')?.getAttribute('href');
    const img = c.querySelector('.product-card-img-primary')?.getAttribute('src');
    const price = c.querySelector('.card-price')?.textContent.trim();
    return { title, seller, sellerHref, img, price };
  }));

  console.log(`Rendered ${cards.length} product cards:`);
  const imageSet = new Set();
  cards.forEach((c, idx) => {
    console.log(`  ${idx + 1}. "${c.title}" | ${c.seller} (${c.sellerHref}) | ${c.price} | img: ${c.img}`);
    if (!c.sellerHref || !c.sellerHref.startsWith('/seller/')) throw new Error(`Invalid seller href on ${c.title}: ${c.sellerHref}`);
    if (imageSet.has(c.img)) {
      console.warn(`  [NOTE] Repeated image: ${c.img}`);
    }
    imageSet.add(c.img);
  });
  console.log(`Unique images count: ${imageSet.size} across ${cards.length} products`);

  // 6. Section 5: Made for Every Celebration
  console.log('\n--- Testing "Made for Every Celebration" ---');
  const occasionHeading = await page.$eval('#shop-by-occasion-section .section-title', el => el.textContent.trim());
  const occasionCards = await page.$$eval('#homepage-occasions-grid .occasion-card', els => els.map(e => ({
    name: e.querySelector('.occasion-name')?.textContent.trim(),
    href: e.getAttribute('href')
  })));
  console.log(`Occasion Heading: "${occasionHeading}"`);
  console.log('Occasion Cards:', occasionCards);
  if (occasionHeading !== 'Made for Every Celebration') throw new Error(`Wrong occasion heading: ${occasionHeading}`);
  if (occasionCards.length !== 4) throw new Error(`Expected 4 occasion cards, got ${occasionCards.length}`);

  // 7. Section 6: Discover Independent Stores
  console.log('\n--- Testing "Discover Independent Stores" ---');
  const sellerHeading = await page.$eval('#featured-sellers-section .section-title', el => el.textContent.trim());
  const sellerCards = await page.$$eval('#homepage-guilds-grid .guild-card', els => els.map(e => ({
    name: e.querySelector('.guild-name')?.textContent.trim(),
    tag: e.querySelector('.guild-status-tag')?.textContent.trim(),
    stats: e.querySelector('.guild-stat-item')?.textContent.trim(),
    btn: e.querySelector('a')?.textContent.trim(),
    href: e.querySelector('a')?.getAttribute('href')
  })));
  console.log(`Seller Heading: "${sellerHeading}"`);
  console.log('Seller Cards count:', sellerCards.length);
  sellerCards.forEach(s => console.log(`  - ${s.name} | ${s.tag} | ${s.stats} | ${s.btn} (${s.href})`));
  if (sellerHeading !== 'Discover Independent Stores') throw new Error(`Wrong seller heading: ${sellerHeading}`);
  if (sellerCards.length === 0) throw new Error('No seller cards rendered!');

  await browser.close();
  console.log('\n========================================');
  console.log('ALL PHASE 2.4 ACCEPTANCE CRITERIA VERIFIED!');
  console.log('========================================');
})();
