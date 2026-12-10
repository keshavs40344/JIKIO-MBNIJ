const puppeteer = require('puppeteer');
(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.goto('http://localhost:3000/shop', { waitUntil: 'networkidle2' });
  const btn = await page.$('#btn-toggle-filters');
  console.log('btn found:', !!btn);
  if (btn) {
    const isVisible = await page.evaluate(el => {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return {
        display: style.display,
        visibility: style.visibility,
        rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
      };
    }, btn);
    console.log('btn metrics:', isVisible);
  }
  await browser.close();
})();
