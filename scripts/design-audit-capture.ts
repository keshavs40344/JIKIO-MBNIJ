import puppeteer from 'puppeteer';
import path from 'path';
import fs from 'fs';

const BASE_URL = 'http://localhost:3000';
const ARTIFACT_DIR = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\7f683954-1724-40c8-9e58-1db0ee3ac6ee';

const VIEWPORTS = [
  { name: 'desktop-1440', label: '1440px Desktop', width: 1440, height: 900 },
  { name: 'desktop-1280', label: '1280px Desktop', width: 1280, height: 800 },
  { name: 'tablet-768', label: '768px Tablet', width: 768, height: 1024 },
  { name: 'mobile-430', label: '430px Mobile (iPhone Pro Max)', width: 430, height: 932 },
  { name: 'mobile-390', label: '390px Mobile (iPhone Standard)', width: 390, height: 844 },
  { name: 'mobile-360', label: '360px Mobile (Android Compact)', width: 360, height: 800 },
];

async function runDesignAuditCapture() {
  console.log('====================================================');
  console.log('  HOMEPAGE DESIGN AUDIT — BROWSER CAPTURE & METRICS');
  console.log('====================================================\n');

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const page = await browser.newPage();
  const auditData: any = {
    viewports: {},
    computedStyles: {},
    productCards: {},
    firstScreenBreakdown: {},
    imageSources: [],
  };

  for (const vp of VIEWPORTS) {
    console.log(`Inspecting ${vp.label} (${vp.width}x${vp.height})...`);
    await page.setViewport({ width: vp.width, height: vp.height });
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    // ATF screenshot
    const atfPath = path.join(ARTIFACT_DIR, `audit-atf-${vp.name}.png`);
    await page.screenshot({ path: atfPath, fullPage: false });

    // Full page screenshot
    const fullPath = path.join(ARTIFACT_DIR, `audit-full-${vp.name}.png`);
    await page.screenshot({ path: fullPath, fullPage: true });

    // Inspect first screen
    const firstScreen = await page.evaluate((vpHeight, vpWidth) => {
      const header = document.querySelector('.site-header');
      const headerH = header ? header.getBoundingClientRect().height : 0;
      const carousel = document.querySelector('#hero-campaign-carousel');
      const carouselRect = carousel ? carousel.getBoundingClientRect() : null;

      // Check what elements intersect with the first viewport height
      const visibleElements: any[] = [];
      const sections = document.querySelectorAll('#view-home > section, header');
      sections.forEach((sec) => {
        const rect = sec.getBoundingClientRect();
        if (rect.top < vpHeight && rect.bottom > 0) {
          const visibleTop = Math.max(0, rect.top);
          const visibleBottom = Math.min(vpHeight, rect.bottom);
          const visibleHeight = Math.max(0, visibleBottom - visibleTop);
          const percentOfViewport = Math.round((visibleHeight / vpHeight) * 100);
          visibleElements.push({
            id: sec.id || sec.tagName.toLowerCase(),
            className: sec.className.split(' ')[0],
            top: Math.round(rect.top),
            height: Math.round(rect.height),
            visibleHeight: Math.round(visibleHeight),
            percentOfViewport,
          });
        }
      });

      return {
        headerHeight: Math.round(headerH),
        carouselHeight: carouselRect ? Math.round(carouselRect.height) : 0,
        carouselVisibleHeight: carouselRect ? Math.round(Math.min(vpHeight - carouselRect.top, carouselRect.height)) : 0,
        visibleElements,
      };
    }, vp.height, vp.width);

    auditData.firstScreenBreakdown[vp.name] = firstScreen;
    auditData.viewports[vp.name] = {
      label: vp.label,
      width: vp.width,
      height: vp.height,
      atfScreenshot: `audit-atf-${vp.name}.png`,
      fullScreenshot: `audit-full-${vp.name}.png`,
    };
  }

  // Close-up component captures at 1440px
  console.log('\nCapturing component close-up screenshots at 1440px...');
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 600));

  const components = [
    { selector: '.site-header', file: 'audit-component-header.png' },
    { selector: '#hero-campaign-carousel', file: 'audit-component-hero.png' },
    { selector: '#audience-entry-section', file: 'audit-component-audience.png' },
    { selector: '#category-discovery-section', file: 'audit-component-categories.png' },
    { selector: '#marketplace-trending-section', file: 'audit-component-product-grid.png' },
    { selector: '#wedding-festive-section', file: 'audit-component-wedding.png' },
    { selector: '#virtual-atelier', file: 'audit-component-atelier.png' },
    { selector: '#guilds-section', file: 'audit-component-guilds.png' },
    { selector: '.trust-strip', file: 'audit-component-trust.png' },
    { selector: '.site-footer', file: 'audit-component-footer.png' },
  ];

  for (const comp of components) {
    const el = await page.$(comp.selector);
    if (el) {
      await el.screenshot({ path: path.join(ARTIFACT_DIR, comp.file) });
      console.log(`  Captured ${comp.selector} -> ${comp.file}`);
    }
  }

  // Single Product Card close up
  const productCard = await page.$('.product-cards-grid .product-card');
  if (productCard) {
    await productCard.screenshot({ path: path.join(ARTIFACT_DIR, 'audit-component-single-product-card.png') });
    console.log('  Captured single product card -> audit-component-single-product-card.png');
  }

  // Deep inspection of styles & design tokens
  console.log('\nExtracting computed typography, colours and card design metrics...');
  const designMetrics = await page.evaluate(`(() => {
    function getComp(sel) {
      var el = document.querySelector(sel);
      if (!el) return null;
      var cs = window.getComputedStyle(el);
      return {
        fontFamily: cs.fontFamily,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        lineHeight: cs.lineHeight,
        color: cs.color,
        letterSpacing: cs.letterSpacing,
        textTransform: cs.textTransform,
      };
    }

    var pCards = Array.from(document.querySelectorAll('.product-cards-grid .product-card')).map(function(card) {
      var titleEl = card.querySelector('.product-card-title, .p-title, h3');
      var priceEl = card.querySelector('.price-current, .product-price');
      var mrpEl = card.querySelector('.price-mrp, .product-mrp');
      var badgeEl = card.querySelector('.product-card-badge, .badge');
      var imgEl = card.querySelector('img');
      var sellerEl = card.querySelector('.product-seller, .seller-name');
      var cardRect = card.getBoundingClientRect();
      var imgRect = imgEl ? imgEl.getBoundingClientRect() : null;

      return {
        title: titleEl ? titleEl.textContent.trim() : '',
        seller: sellerEl ? sellerEl.textContent.trim() : '',
        price: priceEl ? priceEl.textContent.trim() : '',
        mrp: mrpEl ? mrpEl.textContent.trim() : '',
        badge: badgeEl ? badgeEl.textContent.trim() : '',
        imgSrc: imgEl ? imgEl.src : '',
        cardDimensions: { width: Math.round(cardRect.width), height: Math.round(cardRect.height) },
        imgDimensions: imgRect ? { width: Math.round(imgRect.width), height: Math.round(imgRect.height) } : null,
        imgAspectRatio: imgRect && imgRect.height ? (imgRect.width / imgRect.height).toFixed(2) : '',
      };
    });

    var catCards = Array.from(document.querySelectorAll('.category-editorial-card')).map(function(card) {
      var title = card.querySelector('.category-card-name') ? card.querySelector('.category-card-name').textContent.trim() : '';
      var tag = card.querySelector('.category-card-tag') ? card.querySelector('.category-card-tag').textContent.trim() : '';
      var count = card.querySelector('.category-card-count') ? card.querySelector('.category-card-count').textContent.trim() : '';
      var rect = card.getBoundingClientRect();
      var img = card.querySelector('img');
      return {
        title: title,
        tag: tag,
        count: count,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        imgSrc: img ? img.src : '',
      };
    });

    var allImages = Array.from(document.querySelectorAll('#view-home img')).map(function(img) {
      return {
        alt: img.alt || '',
        src: img.src || '',
        isUnsplash: (img.src || '').indexOf('unsplash.com') !== -1,
        isLocal: (img.src || '').indexOf('/assets/') !== -1 || (img.src || '').indexOf('/images/') !== -1,
        naturalWidth: img.naturalWidth || 0,
        naturalHeight: img.naturalHeight || 0,
        renderedWidth: Math.round(img.getBoundingClientRect().width),
        renderedHeight: Math.round(img.getBoundingClientRect().height),
      };
    });

    return {
      typography: {
        body: getComp('body'),
        brandMain: getComp('.brand-main'),
        navLink: getComp('.nav-link'),
        heroTitle: getComp('.campaign-slide__title'),
        heroDesc: getComp('.campaign-slide__description'),
        heroEyebrow: getComp('.campaign-slide__eyebrow'),
        sectionTitle: getComp('.section-title'),
        sectionBadge: getComp('.section-badge'),
        audienceTitle: getComp('.audience-card-title'),
        productTitle: getComp('.product-card .product-card-title, .product-card h3'),
        productPrice: getComp('.price-current'),
      },
      productCards: pCards,
      categoryCards: catCards,
      allImages: allImages,
    };
  })()`);

  auditData.designMetrics = designMetrics;
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'homepage-design-audit-data.json'), JSON.stringify(auditData, null, 2));

  await browser.close();
  console.log('\nAudit capture complete. JSON saved to homepage-design-audit-data.json');
}

runDesignAuditCapture().catch(console.error);
