const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 320, height: 800 });
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 400));

  const offenders = await page.evaluate(() => {
    const list = [];
    document.querySelectorAll('*').forEach(el => {
      const rect = el.getBoundingClientRect();
      if (rect.right > 321 || rect.width > 321) {
        list.push({
          tag: el.tagName,
          id: el.id,
          className: el.className,
          right: rect.right,
          width: rect.width
        });
      }
    });
    return list;
  });

  console.log('Homepage 320px offenders:');
  console.log(JSON.stringify(offenders.slice(0, 10), null, 2));

  await page.goto('http://localhost:3000/shop', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 400));

  const shopOffenders = await page.evaluate(() => {
    const list = [];
    document.querySelectorAll('*').forEach(el => {
      const rect = el.getBoundingClientRect();
      if (rect.right > 321 || rect.width > 321) {
        list.push({
          tag: el.tagName,
          id: el.id,
          className: el.className,
          right: rect.right,
          width: rect.width
        });
      }
    });
    return list;
  });

  console.log('Shop 320px offenders:');
  console.log(JSON.stringify(shopOffenders.slice(0, 10), null, 2));

  await browser.close();
})();
