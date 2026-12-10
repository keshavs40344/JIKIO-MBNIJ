const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 320, height: 800 });
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 600));

  const res = await page.evaluate(() => {
    const docWidth = document.documentElement.offsetWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const bodyScrollWidth = document.body.scrollWidth;
    const maxScroll = Math.max(scrollWidth, bodyScrollWidth);
    const hasOverflow = maxScroll > docWidth + 1;
    return { hasOverflow, docWidth, maxScroll };
  });

  console.log('Homepage at 320px check result:', res);
  await browser.close();
})();
