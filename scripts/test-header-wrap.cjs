const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  for (const w of [1280, 1440]) {
    const page = await browser.newPage();
    await page.setViewport({ width: w, height: 900 });
    await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 400));

    const navStatus = await page.evaluate(() => {
      const items = [];
      document.querySelectorAll('.nav-link').forEach(link => {
        const span = link.querySelector('span');
        const text = (span ? span.textContent : link.textContent).trim();
        const rect = link.getBoundingClientRect();
        const computed = window.getComputedStyle(link);
        const lineHeight = parseFloat(computed.lineHeight) || 16;
        const isWrapped = rect.height > lineHeight * 1.6;
        items.push({ text, height: Math.round(rect.height), isWrapped });
      });
      return items;
    });

    console.log(`Nav items at ${w}px:`);
    navStatus.forEach(item => {
      console.log(`  - "${item.text}": height=${item.height}px, wrapped=${item.isWrapped}`);
    });
    await page.close();
  }
  await browser.close();
})();
