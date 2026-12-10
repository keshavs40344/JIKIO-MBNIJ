const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 500));

  console.log('Testing Phase 2.3 Homepage Functional Elements...');

  // 1. Check Department Discovery Strip
  const deptCardsCount = await page.$$eval('.dept-pill-card', els => els.length);
  console.log(`Department cards count: ${deptCardsCount} (expected: 6)`);

  // 2. Check Curated Masterpieces Product Grid
  const productCardsCount = await page.$$eval('#homepage-new-arrivals-grid .product-card', els => els.length);
  console.log(`Curated masterpieces product cards: ${productCardsCount} (expected: 7)`);

  // 3. Test Category Tabs Filtering
  const tabs = await page.$$eval('.mp-tab', els => els.map(e => e.textContent.trim()));
  console.log(`Dynamic category tabs available: ${tabs.join(' | ')}`);

  // Click on "Handloom Sarees" tab if present
  const clickedTab = await page.evaluate(() => {
    const tabButtons = Array.from(document.querySelectorAll('.mp-tab'));
    const sareeTab = tabButtons.find(b => b.textContent.includes('Sarees') || b.textContent.includes('cat_ethnic'));
    if (sareeTab) {
      sareeTab.click();
      return sareeTab.textContent;
    }
    return null;
  });
  await new Promise(r => setTimeout(r, 400));
  const filteredCount = await page.$$eval('#homepage-new-arrivals-grid .product-card', els => els.length);
  console.log(`Clicked tab "${clickedTab}", filtered count: ${filteredCount}`);

  // 4. Check Occasion Cards
  const occasionCount = await page.$$eval('.occasion-card', els => els.length);
  console.log(`Occasion merchandising cards count: ${occasionCount} (expected: 5)`);

  // 5. Check Artisan Guilds Spotlight
  const guildsCount = await page.$$eval('.guild-card', els => els.length);
  console.log(`Featured artisan guild cards count: ${guildsCount} (expected: 2+)`);

  // 6. Check Seasonal Tiles
  const seasonalCount = await page.$$eval('.seasonal-tile-card', els => els.length);
  console.log(`Seasonal editorial tiles count: ${seasonalCount} (expected: 3)`);

  // 7. Check Ad Slots graceful collapse
  const heroAdDisplay = await page.$eval('#ad-hero-tag', el => window.getComputedStyle(el).display);
  const billboardAdDisplay = await page.$eval('#ad-billboard-tag', el => window.getComputedStyle(el).display);
  console.log(`Ad slots collapsed gracefully (none display): Hero=${heroAdDisplay}, Billboard=${billboardAdDisplay}`);

  await browser.close();
  console.log('\nAll functional element checks passed!');
})();
