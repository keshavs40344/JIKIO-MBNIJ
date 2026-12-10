const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 360, height: 800 });
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 800));

  const offenders = await page.evaluate(`(() => {
    const winW = window.innerWidth;
    const all = document.querySelectorAll('*');
    const list = [];
    for (const el of all) {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      if (rect.right > winW + 0.5) {
        list.push({
          tag: el.tagName,
          id: el.id,
          cls: el.className,
          right: Math.round(rect.right),
          width: Math.round(rect.width),
          minWidth: style.minWidth,
          maxWidth: style.maxWidth,
          overflow: style.overflow
        });
      }
    }
    return list;
  })()`);

  console.log('Total offenders on 360px:', offenders.length);
  console.log(JSON.stringify(offenders.slice(0, 15), null, 2));
  await browser.close();
})();
