const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();

  const vps = [
    { name: '1440px Desktop', width: 1440, height: 900 },
    { name: '1280px Laptop', width: 1280, height: 800 },
    { name: '768px Tablet', width: 768, height: 1024 },
    { name: '430px Mobile', width: 430, height: 932 },
    { name: '390px Mobile', width: 390, height: 844 },
    { name: '360px Mobile', width: 360, height: 740 },
    { name: '320px Mobile', width: 320, height: 600 }
  ];

  for (const vp of vps) {
    await page.setViewport({ width: vp.width, height: vp.height });
    await page.goto('http://localhost:3000', { waitUntil: 'domcontentloaded' });
    await new Promise(r => setTimeout(r, 400));

    const check = await page.evaluate(() => {
      const prevBtn = document.getElementById('carousel-prev-btn');
      const content = document.querySelector('.campaign-slide.active .campaign-slide__content');
      const actions = document.querySelector('.campaign-slide.active .campaign-slide__actions');
      const controls = document.querySelector('.carousel-controls-cluster');

      const prevRect = prevBtn ? prevBtn.getBoundingClientRect() : null;
      const contentRect = content ? content.getBoundingClientRect() : null;
      const actRect = actions ? actions.getBoundingClientRect() : null;
      const ctrlRect = controls ? controls.getBoundingClientRect() : null;

      const isPrevVisible = prevBtn ? window.getComputedStyle(prevBtn).display !== 'none' : false;

      return {
        isPrevVisible,
        arrowContentGap: (isPrevVisible && prevRect && contentRect) ? (contentRect.left - prevRect.right) : 'N/A (arrow hidden)',
        controlsActionsGap: (ctrlRect && actRect) ? (ctrlRect.top - actRect.bottom) : 'N/A',
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth
      };
    });

    console.log(`[${vp.name}] Arrow Gap: ${check.arrowContentGap}px | Controls Gap: ${check.controlsActionsGap}px | Overflow: ${check.overflow}`);
  }

  await browser.close();
})();
