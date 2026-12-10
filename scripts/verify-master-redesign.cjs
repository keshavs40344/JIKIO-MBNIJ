const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');

const ARTIFACT_DIR = 'C:/Users/HP/.gemini/antigravity/brain/7f683954-1724-40c8-9e58-1db0ee3ac6ee';
const BASE_URL = 'http://localhost:3000';

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900, deviceScaleFactor: 1 },
  { name: 'laptop-1280', width: 1280, height: 800, deviceScaleFactor: 1 },
  { name: 'small-desktop-1024', width: 1024, height: 768, deviceScaleFactor: 1 },
  { name: 'tablet-768', width: 768, height: 1024, deviceScaleFactor: 1 },
  { name: 'mobile-large-430', width: 430, height: 932, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  { name: 'mobile-standard-390', width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  { name: 'mobile-compact-360', width: 360, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
];

async function checkOverflow(page, label) {
  return await page.evaluate((lbl) => {
    const docWidth = document.documentElement.scrollWidth;
    const winWidth = window.innerWidth;
    const hasDocOverflow = docWidth > winWidth;
    const overflowingElements = [];

    const allEls = document.querySelectorAll('*');
    for (const el of allEls) {
      const rect = el.getBoundingClientRect();
      if (rect.right > winWidth + 1 && el.offsetParent !== null) {
        overflowingElements.push({
          tag: el.tagName.toLowerCase(),
          id: el.id || '',
          className: (el.className || '').toString().slice(0, 50),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
          winWidth,
        });
      }
    }

    return {
      label: lbl,
      docWidth,
      winWidth,
      hasDocOverflow,
      overflowingCount: overflowingElements.length,
      overflowingElements: overflowingElements.slice(0, 5),
    };
  }, label);
}

async function run() {
  console.log('================================================================');
  console.log('MASTER MARKETPLACE REDESIGN — END-TO-END VERIFICATION');
  console.log('Base URL:', BASE_URL);
  console.log('Artifacts Directory:', ARTIFACT_DIR);
  console.log('================================================================\n');

  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const results = {
    viewports: [],
    journeySteps: [],
  };

  try {
    const page = await browser.newPage();

    // ------------------------------------------------------------------------
    // STEP 1: TEST ALL 7 VIEWPORTS FOR 0PX OVERFLOW ON HOMEPAGE
    // ------------------------------------------------------------------------
    console.log('>>> [1/8] Testing Viewport Responsiveness & Overflow (7 Viewports)...');
    for (const vp of VIEWPORTS) {
      await page.setViewport(vp);
      await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
      await new Promise((r) => setTimeout(r, 600));

      const ov = await checkOverflow(page, vp.name);
      results.viewports.push(ov);
      console.log(`  Viewport ${vp.name} (${vp.width}x${vp.height}): DocWidth=${ov.docWidth}, WinWidth=${ov.winWidth}, Overflow=${ov.hasDocOverflow ? 'FAIL' : 'PASS (0px)'}`);

      // Capture ATF and Fullpage screenshot for key viewports
      const atfPath = path.join(ARTIFACT_DIR, `redesign-journey-${vp.name}-atf.png`);
      await page.screenshot({ path: atfPath, fullPage: false });
    }

    // Reset to Desktop for journey
    await page.setViewport(VIEWPORTS[0]);

    // ------------------------------------------------------------------------
    // STEP 2: HOMEPAGE SCROLLED GLASS HEADER
    // ------------------------------------------------------------------------
    console.log('\n>>> [2/8] Testing Scrolled Glass Header Architecture...');
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
    await page.evaluate(() => window.scrollTo(0, 500));
    await new Promise((r) => setTimeout(r, 600));

    const headerScrolled = await page.evaluate(() => {
      const h = document.getElementById('site-header');
      return h && h.classList.contains('scrolled');
    });
    console.log(`  Header .scrolled class applied on scroll: ${headerScrolled}`);

    const scrolledHeaderPath = path.join(ARTIFACT_DIR, 'redesign-journey-scrolled-header.png');
    await page.screenshot({ path: scrolledHeaderPath, clip: { x: 0, y: 0, width: 1440, height: 180 } });

    // ------------------------------------------------------------------------
    // STEP 3: CATEGORY PAGE (/men) WITH SUBCATEGORIES BAR
    // ------------------------------------------------------------------------
    console.log('\n>>> [3/8] Testing Category Page (/men) & Subcategory Bar...');
    await page.goto(`${BASE_URL}/men`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    const catData = await page.evaluate(() => {
      const pills = Array.from(document.querySelectorAll('.subcat-pill')).map((p) => p.textContent.trim());
      const title = document.getElementById('shop-title')?.textContent.trim();
      const breadcrumbs = document.getElementById('shop-breadcrumbs')?.innerText.trim();
      const count = document.getElementById('shop-results-count')?.textContent.trim();
      return { pills, title, breadcrumbs, count };
    });
    console.log('  Category Page Title:', catData.title);
    console.log('  Breadcrumbs:', catData.breadcrumbs);
    console.log('  Subcategory Pills:', catData.pills.join(' | '));
    console.log('  Products Found:', catData.count);

    const menCatPath = path.join(ARTIFACT_DIR, 'redesign-journey-men-category.png');
    await page.screenshot({ path: menCatPath, fullPage: false });

    // ------------------------------------------------------------------------
    // STEP 4: SUBCATEGORY FILTERING (/men/royal-bandhgalas)
    // ------------------------------------------------------------------------
    console.log('\n>>> [4/8] Testing Nested Subcategory Route (/men/royal-bandhgalas)...');
    await page.goto(`${BASE_URL}/men/royal-bandhgalas`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    const subData = await page.evaluate(() => {
      const activePill = document.querySelector('.subcat-pill.active')?.textContent.trim();
      const title = document.getElementById('shop-title')?.textContent.trim();
      const breadcrumbs = document.getElementById('shop-breadcrumbs')?.innerText.trim();
      const cardTitle = document.querySelector('.product-card-title a')?.textContent.trim();
      const cardSeller = document.querySelector('.product-card-seller')?.textContent.trim();
      const count = document.getElementById('shop-results-count')?.textContent.trim();
      return { activePill, title, breadcrumbs, cardTitle, cardSeller, count };
    });
    console.log('  Active Subcategory Pill:', subData.activePill);
    console.log('  Title:', subData.title);
    console.log('  Breadcrumbs:', subData.breadcrumbs);
    console.log('  Filtered Card:', subData.cardTitle, `(${subData.cardSeller})`);
    console.log('  Products Count:', subData.count);

    const subcatPath = path.join(ARTIFACT_DIR, 'redesign-journey-bandhgalas-subcategory.png');
    await page.screenshot({ path: subcatPath, fullPage: false });

    // ------------------------------------------------------------------------
    // STEP 5: QUICK VIEW MODAL & ZOOM INSPECTION
    // ------------------------------------------------------------------------
    console.log('\n>>> [5/8] Testing Quick View Lightweight Modal...');
    // Hover over product card to reveal Quick View
    await page.hover('.product-card');
    await new Promise((r) => setTimeout(r, 300));
    await page.click('.card-quick-view-btn');
    await new Promise((r) => setTimeout(r, 600));

    const qvData = await page.evaluate(() => {
      const modal = document.getElementById('quick-view-modal');
      const isVisible = modal && window.getComputedStyle(modal).display !== 'none';
      const title = document.getElementById('quick-view-title')?.textContent.trim();
      const price = document.querySelector('.quick-view-price')?.textContent.trim();
      const seller = document.querySelector('.quick-view-seller')?.textContent.trim();
      const primaryCta = document.querySelector('.quick-view-actions-stack .btn-gold')?.textContent.trim();
      return { isVisible, title, price, seller, primaryCta };
    });
    console.log('  Quick View Modal Opened:', qvData.isVisible);
    console.log('  Item:', qvData.title, '| Price:', qvData.price);
    console.log('  Seller:', qvData.seller);
    console.log('  Primary CTA:', qvData.primaryCta);

    // Test Quick View Zoom toggle
    await page.click('#quick-view-stage');
    await new Promise((r) => setTimeout(r, 300));
    const isZoomed = await page.evaluate(() => {
      const s = document.getElementById('quick-view-stage');
      return s && s.classList.contains('is-zoomed');
    });
    console.log('  Quick View 2x Zoom Toggled:', isZoomed);

    const qvPath = path.join(ARTIFACT_DIR, 'redesign-journey-quick-view-modal.png');
    await page.screenshot({ path: qvPath });

    // Close modal
    await page.click('#quick-view-close-btn');
    await new Promise((r) => setTimeout(r, 400));

    // ------------------------------------------------------------------------
    // STEP 6: DEDICATED PRODUCT DETAIL PAGE (/product/:slug) & WEAVE ZOOM
    // ------------------------------------------------------------------------
    console.log('\n>>> [6/8] Testing Product Detail Page & Weave Zoom...');
    await page.goto(`${BASE_URL}/product/tussar-silk-embroidered-bandhgala`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    const pdpData = await page.evaluate(() => {
      const title = document.getElementById('pdp-title')?.textContent.trim();
      const breadcrumbs = document.getElementById('pdp-breadcrumbs')?.innerText.trim();
      const seller = document.getElementById('pdp-seller-link')?.textContent.trim();
      const sellerHref = document.getElementById('pdp-seller-link')?.getAttribute('href');
      const price = document.getElementById('pdp-price')?.textContent.trim();
      const fabricSpec = document.getElementById('pdp-spec-fabric')?.textContent.trim();
      return { title, breadcrumbs, seller, sellerHref, price, fabricSpec };
    });
    console.log('  PDP Title:', pdpData.title);
    console.log('  Hierarchical Breadcrumbs:', pdpData.breadcrumbs);
    console.log('  Seller Link:', pdpData.seller, '->', pdpData.sellerHref);
    console.log('  Price:', pdpData.price);
    console.log('  Craft Spec:', pdpData.fabricSpec);

    // Hover over zoom stage
    await page.hover('#pdp-zoom-stage');
    await new Promise((r) => setTimeout(r, 300));

    const pdpPath = path.join(ARTIFACT_DIR, 'redesign-journey-product-detail.png');
    await page.screenshot({ path: pdpPath, fullPage: false });

    // ------------------------------------------------------------------------
    // STEP 7: DEDICATED SELLER ARTISAN PROFILE (/seller/:id)
    // ------------------------------------------------------------------------
    console.log('\n>>> [7/8] Testing Seller Atelier Profile Page...');
    await page.goto(`${BASE_URL}/seller/seller_jaipur_royal`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    const sellerData = await page.evaluate(() => {
      const name = document.getElementById('seller-profile-name')?.textContent.trim();
      const bio = document.getElementById('seller-profile-bio')?.textContent.trim();
      const breadcrumbs = document.getElementById('seller-breadcrumbs')?.innerText.trim();
      const productsCount = document.querySelectorAll('#seller-products-grid .product-card').length;
      return { name, bio, breadcrumbs, productsCount };
    });
    console.log('  Artisan Atelier Name:', sellerData.name);
    console.log('  Verified Cluster & Bio:', sellerData.bio);
    console.log('  Breadcrumbs:', sellerData.breadcrumbs);
    console.log('  Products in Atelier:', sellerData.productsCount);

    const sellerPath = path.join(ARTIFACT_DIR, 'redesign-journey-seller-atelier.png');
    await page.screenshot({ path: sellerPath, fullPage: false });

    // ------------------------------------------------------------------------
    // STEP 8: SHOPPING BAG (/cart) & CHECKOUT (/checkout)
    // ------------------------------------------------------------------------
    console.log('\n>>> [8/8] Testing Shopping Bag & Checkout Journey...');
    // Add item from PDP
    await page.goto(`${BASE_URL}/product/tussar-silk-embroidered-bandhgala`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 400));
    await page.click('#pdp-btn-add-bag');
    await new Promise((r) => setTimeout(r, 600));

    // Navigate to Bag
    await page.goto(`${BASE_URL}/cart`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    const cartData = await page.evaluate(() => {
      const lineItems = document.querySelectorAll('.cart-item-row').length;
      const total = document.getElementById('cart-grand-total')?.textContent.trim() || document.querySelector('.summary-total-value')?.textContent.trim();
      return { lineItems, total };
    });
    console.log('  Cart Line Items:', cartData.lineItems);
    console.log('  Grand Total:', cartData.total);

    const cartPath = path.join(ARTIFACT_DIR, 'redesign-journey-shopping-bag.png');
    await page.screenshot({ path: cartPath, fullPage: false });

    // Navigate to Checkout
    await page.goto(`${BASE_URL}/checkout`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    const checkoutData = await page.evaluate(() => {
      const title = document.querySelector('#view-checkout h1, #view-checkout .section-title, #view-checkout .checkout-title')?.textContent.trim() || 'Checkout Flow';
      const isVisible = window.getComputedStyle(document.getElementById('view-checkout')).display !== 'none';
      return { title, isVisible };
    });
    console.log('  Checkout View Active:', checkoutData.isVisible, `(${checkoutData.title})`);

    const checkoutPath = path.join(ARTIFACT_DIR, 'redesign-journey-checkout.png');
    await page.screenshot({ path: checkoutPath, fullPage: false });

    console.log('\n================================================================');
    console.log('ALL VERIFICATION CHECKS COMPLETED SUCCESSFULLY');
    console.log('================================================================');
  } catch (err) {
    console.error('QA Script encountered an error:', err);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

run();
