const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 320, height: 800 });
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 600));

  const offenders = await page.evaluate(() => {
    const list = [];
    document.querySelectorAll('*').forEach(el => {
      const rect = el.getBoundingClientRect();
      if (rect.right > 320.5) {
        list.push({
          tag: el.tagName,
          id: el.id,
          className: el.className,
          right: rect.right,
          width: rect.width,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth
        });
      }
    });
    return list;
  });

  console.log('Homepage 320px overflowing elements:', offenders.length);
  offenders.slice(0, 15).forEach((o, i) => {
    console.log(`[${i+1}] <${o.tag}> id="${o.id}" class="${o.className}" right=${o.right} width=${o.width}`);
  });

  await browser.close();
})();
