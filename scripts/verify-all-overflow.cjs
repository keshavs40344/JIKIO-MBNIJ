const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const viewports = [320, 360, 390, 430, 768, 1280, 1440];
  const pages = [
    { name: 'Homepage', url: 'http://localhost:3000/' },
    { name: 'Shop / PLP', url: 'http://localhost:3000/shop' },
    { name: 'Product Detail / PDP', url: 'http://localhost:3000/product/handpainted-madhubani-tussar-silk-saree' },
    { name: 'Multi-Size PDP', url: 'http://localhost:3000/product/tussar-silk-embroidered-bandhgala' }
  ];

  let totalFailures = 0;
  for (const p of pages) {
    for (const w of viewports) {
      const page = await browser.newPage();
      await page.setViewport({ width: w, height: 800 });
      await page.goto(p.url, { waitUntil: 'networkidle2' });
      await new Promise(r => setTimeout(r, 400));

      const res = await page.evaluate(() => {
        const docWidth = document.documentElement.offsetWidth;
        const scrollWidth = document.documentElement.scrollWidth;
        const bodyScrollWidth = document.body.scrollWidth;
        const maxScroll = Math.max(scrollWidth, bodyScrollWidth);
        const hasOverflow = maxScroll > docWidth + 1;
        return { hasOverflow, docWidth, maxScroll };
      });

      if (res.hasOverflow) {
        console.log(`[FAIL] ${p.name} at ${w}px has overflow! docWidth: ${res.docWidth}, maxScroll: ${res.maxScroll}`);
        totalFailures++;
      } else {
        console.log(`[PASS] ${p.name} at ${w}px: Clean (${res.docWidth}px)`);
      }
      await page.close();
    }
  }

  await browser.close();
  console.log(`\nFinal Overflow Verification: ${totalFailures === 0 ? 'ALL VIEWPORTS PASS WITH ZERO OVERFLOW!' : `${totalFailures} failures found.`}`);
  if (totalFailures > 0) process.exit(1);
})();
