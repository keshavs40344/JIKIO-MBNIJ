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

async function runAudit() {
  console.log('================================================================');
  console.log('ICM MADHUBANI — VISUAL ACCEPTANCE AUDIT EXECUTION');
  console.log('Target URL:', BASE_URL);
  console.log('Artifacts Directory:', ARTIFACT_DIR);
  console.log('================================================================\n');

  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const auditData = {
    consoleErrors: [],
    pageErrors: [],
    viewportResults: [],
    tests: {},
  };

  try {
    const page = await browser.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        auditData.consoleErrors.push({ text: msg.text(), location: msg.location() });
      }
    });

    page.on('pageerror', (err) => {
      auditData.pageErrors.push(err.toString());
    });

    // ------------------------------------------------------------------------
    // SECTION 1: HOMEPAGE ACROSS ALL 7 VIEWPORTS & OVERFLOW CHECK
    // ------------------------------------------------------------------------
    console.log('>>> [1/9] Inspecting Homepage & 7 Viewports (ATF + Fullpage)...');
    for (const vp of VIEWPORTS) {
      await page.setViewport(vp);
      await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
      await new Promise((r) => setTimeout(r, 600));

      const overflow = await page.evaluate((vpName) => {
        const docWidth = document.documentElement.scrollWidth;
        const winWidth = window.innerWidth;
        const diff = docWidth - winWidth;
        const badEls = [];
        for (const el of document.querySelectorAll('*')) {
          const r = el.getBoundingClientRect();
          if (r.right > winWidth + 1 && el.offsetParent !== null) {
            badEls.push({
              tag: el.tagName.toLowerCase(),
              className: (el.className || '').toString().slice(0, 40),
              right: Math.round(r.right),
              width: Math.round(r.width),
            });
          }
        }
        return { vpName, docWidth, winWidth, diff, badEls: badEls.slice(0, 3) };
      }, vp.name);

      auditData.viewportResults.push(overflow);

      // Save fresh ATF and full page screenshots
      const atfPath = path.join(ARTIFACT_DIR, `audit-v2-home-${vp.name}-atf.png`);
      const fullPath = path.join(ARTIFACT_DIR, `audit-v2-home-${vp.name}-full.png`);
      await page.screenshot({ path: atfPath, fullPage: false });
      await page.screenshot({ path: fullPath, fullPage: true });

      console.log(`  Viewport ${vp.name} (${vp.width}x${vp.height}): DocWidth=${overflow.docWidth}, Diff=${overflow.diff}px, BadElements=${overflow.badEls.length}`);
    }

    // Reset to Desktop 1440 for deep page testing
    await page.setViewport(VIEWPORTS[0]);

    // ------------------------------------------------------------------------
    // SECTION 2: HOMEPAGE HEADER SCROLL & REDUCED MOTION BEHAVIOR
    // ------------------------------------------------------------------------
    console.log('\n>>> [2/9] Inspecting Header Scroll Dynamics & Reduced Motion...');
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
    const initialHeaderHeight = await page.evaluate(() => {
      const h = document.getElementById('site-header');
      return h ? h.offsetHeight : null;
    });

    await page.evaluate(() => window.scrollTo(0, 600));
    await new Promise((r) => setTimeout(r, 600));

    const scrolledHeaderState = await page.evaluate(() => {
      const h = document.getElementById('site-header');
      const cs = window.getComputedStyle(h);
      return {
        hasScrolledClass: h.classList.contains('scrolled'),
        scrolledHeight: h.offsetHeight,
        backdropFilter: cs.backdropFilter || cs.webkitBackdropFilter,
        backgroundColor: cs.backgroundColor,
      };
    });

    auditData.tests.headerScroll = {
      initialHeight: initialHeaderHeight,
      ...scrolledHeaderState,
    };
    console.log('  Initial Header Height:', initialHeaderHeight, 'px');
    console.log('  Scrolled Header Height:', scrolledHeaderState.scrolledHeight, 'px');
    console.log('  Scrolled Class Present:', scrolledHeaderState.hasScrolledClass);
    console.log('  Backdrop Filter:', scrolledHeaderState.backdropFilter);

    // ------------------------------------------------------------------------
    // SECTION 3: WOMEN, MEN, KIDS CATEGORY PAGES
    // ------------------------------------------------------------------------
    console.log('\n>>> [3/9] Inspecting Women, Men, and Kids Category Landing Pages...');

    // Women
    await page.goto(`${BASE_URL}/women`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));
    const womenData = await page.evaluate(() => {
      const title = document.getElementById('shop-title')?.textContent.trim();
      const breadcrumbs = document.getElementById('shop-breadcrumbs')?.innerText.trim().replace(/\n+/g, ' ');
      const count = document.getElementById('shop-results-count')?.textContent.trim();
      const cards = document.querySelectorAll('#catalog-products-grid .product-card').length;
      const pills = Array.from(document.querySelectorAll('.subcat-pill')).map((p) => p.textContent.trim());
      return { title, breadcrumbs, count, cards, pills };
    });
    const womenImgPath = path.join(ARTIFACT_DIR, 'audit-v2-page-women.png');
    await page.screenshot({ path: womenImgPath, fullPage: false });
    auditData.tests.womenPage = womenData;
    console.log('  Women Page:', womenData.title, '| Cards:', womenData.cards, '| Subcats:', womenData.pills.length);

    // Men
    await page.goto(`${BASE_URL}/men`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));
    const menData = await page.evaluate(() => {
      const title = document.getElementById('shop-title')?.textContent.trim();
      const breadcrumbs = document.getElementById('shop-breadcrumbs')?.innerText.trim().replace(/\n+/g, ' ');
      const count = document.getElementById('shop-results-count')?.textContent.trim();
      const cards = document.querySelectorAll('#catalog-products-grid .product-card').length;
      const pills = Array.from(document.querySelectorAll('.subcat-pill')).map((p) => p.textContent.trim());
      return { title, breadcrumbs, count, cards, pills };
    });
    const menImgPath = path.join(ARTIFACT_DIR, 'audit-v2-page-men.png');
    await page.screenshot({ path: menImgPath, fullPage: false });
    auditData.tests.menPage = menData;
    console.log('  Men Page:', menData.title, '| Cards:', menData.cards, '| Subcats:', menData.pills.length);

    // Kids (Truthful Empty State Verification)
    await page.goto(`${BASE_URL}/kids`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));
    const kidsData = await page.evaluate(() => {
      const title = document.getElementById('shop-title')?.textContent.trim();
      const desc = document.getElementById('shop-desc')?.textContent.trim();
      const emptyVisible = window.getComputedStyle(document.getElementById('catalog-empty-state')).display !== 'none';
      const count = document.getElementById('shop-results-count')?.textContent.trim();
      const cards = document.querySelectorAll('#catalog-products-grid .product-card').length;
      return { title, desc, emptyVisible, count, cards };
    });
    const kidsImgPath = path.join(ARTIFACT_DIR, 'audit-v2-page-kids.png');
    await page.screenshot({ path: kidsImgPath, fullPage: false });
    auditData.tests.kidsPage = kidsData;
    console.log('  Kids Page (Truthful State):', kidsData.title, '| Cards:', kidsData.cards, '| EmptyStateVisible:', kidsData.emptyVisible);

    // ------------------------------------------------------------------------
    // SECTION 4: SUBCATEGORY NAVIGATION & FILTERING INTERACTION
    // ------------------------------------------------------------------------
    console.log('\n>>> [4/9] Testing Subcategory Navigation Interaction & State...');
    await page.goto(`${BASE_URL}/men`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 500));

    // Click on "Royal Bandhgalas" subcat pill
    const clickedPill = await page.evaluate(() => {
      const pills = Array.from(document.querySelectorAll('.subcat-pill'));
      const target = pills.find((p) => p.textContent.includes('Royal Bandhgalas'));
      if (target) {
        target.click();
        return true;
      }
      return false;
    });
    await new Promise((r) => setTimeout(r, 700));

    const subFilteredData = await page.evaluate(() => {
      const url = window.location.pathname;
      const activePill = document.querySelector('.subcat-pill.active')?.textContent.trim();
      const title = document.getElementById('shop-title')?.textContent.trim();
      const breadcrumbs = document.getElementById('shop-breadcrumbs')?.innerText.trim().replace(/\n+/g, ' ');
      const cardsCount = document.querySelectorAll('#catalog-products-grid .product-card').length;
      const firstCardTitle = document.querySelector('.product-card-title a')?.textContent.trim();
      const firstCardSeller = document.querySelector('.product-card-seller')?.textContent.trim();
      return { url, activePill, title, breadcrumbs, cardsCount, firstCardTitle, firstCardSeller };
    });
    const subcatImgPath = path.join(ARTIFACT_DIR, 'audit-v2-subcat-filtering.png');
    await page.screenshot({ path: subcatImgPath, fullPage: false });
    auditData.tests.subcatInteraction = { clickedPill, ...subFilteredData };
    console.log('  Subcategory Pill Clicked:', clickedPill);
    console.log('  New URL:', subFilteredData.url);
    console.log('  Active Pill:', subFilteredData.activePill);
    console.log('  Title:', subFilteredData.title);
    console.log('  Cards Rendered:', subFilteredData.cardsCount);
    console.log('  Product:', subFilteredData.firstCardTitle, `(${subFilteredData.firstCardSeller})`);

    // ------------------------------------------------------------------------
    // SECTION 5: PRODUCT CARD HOVER & QUICK VIEW MODAL
    // ------------------------------------------------------------------------
    console.log('\n>>> [5/9] Testing Product Cards & Quick View Modal...');
    // Hover on product card
    await page.hover('.product-card');
    await new Promise((r) => setTimeout(r, 300));
    const quickViewBtnVisible = await page.evaluate(() => {
      const btn = document.querySelector('.card-quick-view-btn');
      if (!btn) return false;
      const cs = window.getComputedStyle(btn);
      return cs.opacity === '1' && cs.pointerEvents !== 'none';
    });

    // Click Quick View button
    await page.click('.card-quick-view-btn');
    await new Promise((r) => setTimeout(r, 600));

    const qvModalData = await page.evaluate(() => {
      const modal = document.getElementById('quick-view-modal');
      const isVisible = modal && window.getComputedStyle(modal).display !== 'none';
      const title = document.getElementById('quick-view-title')?.textContent.trim();
      const price = document.querySelector('.quick-view-price')?.textContent.trim();
      const mrp = document.querySelector('.quick-view-mrp')?.textContent.trim();
      const discount = document.querySelector('.quick-view-discount')?.textContent.trim();
      const seller = document.querySelector('.quick-view-seller')?.textContent.trim();
      const primaryCta = document.querySelector('.quick-view-actions-stack .btn-gold')?.textContent.trim();
      const primaryCtaHref = document.querySelector('.quick-view-actions-stack .btn-gold')?.getAttribute('href');
      const secondaryCta = document.querySelector('.quick-view-actions-stack .btn-outline-dark')?.textContent.trim();
      const thumbsCount = document.querySelectorAll('.quick-view-thumb').length;
      return { isVisible, title, price, mrp, discount, seller, primaryCta, primaryCtaHref, secondaryCta, thumbsCount };
    });

    // Test 2x Zoom toggle in Quick View
    await page.click('#quick-view-stage');
    await new Promise((r) => setTimeout(r, 300));
    const isQvZoomed = await page.evaluate(() => {
      const stage = document.getElementById('quick-view-stage');
      return stage && stage.classList.contains('is-zoomed');
    });

    const qvImgPath = path.join(ARTIFACT_DIR, 'audit-v2-quick-view-modal.png');
    await page.screenshot({ path: qvImgPath });
    auditData.tests.quickView = { quickViewBtnVisible, ...qvModalData, isQvZoomed };
    console.log('  Quick View Button Reveal on Hover:', quickViewBtnVisible);
    console.log('  Modal Open:', qvModalData.isVisible);
    console.log('  Title:', qvModalData.title);
    console.log('  Price & Discount:', qvModalData.price, '|', qvModalData.discount);
    console.log('  Seller Provenance:', qvModalData.seller);
    console.log('  Primary CTA:', qvModalData.primaryCta, '->', qvModalData.primaryCtaHref);
    console.log('  2x Zoom Toggle Active:', isQvZoomed);

    // Close modal
    await page.click('#quick-view-close-btn');
    await new Promise((r) => setTimeout(r, 400));

    // ------------------------------------------------------------------------
    // SECTION 6: PRODUCT DETAIL PAGE (PDP) & INTERACTIVE WEAVE ZOOM
    // ------------------------------------------------------------------------
    console.log('\n>>> [6/9] Inspecting Product Detail Page (PDP) & Weave Zoom...');
    await page.goto(`${BASE_URL}/product/tussar-silk-embroidered-bandhgala`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    const pdpData = await page.evaluate(() => {
      const title = document.getElementById('pdp-title')?.textContent.trim();
      const breadcrumbs = document.getElementById('pdp-breadcrumbs')?.innerText.trim().replace(/\n+/g, ' ');
      const seller = document.getElementById('pdp-seller-link')?.textContent.trim();
      const sellerHref = document.getElementById('pdp-seller-link')?.getAttribute('href');
      const price = document.getElementById('pdp-price')?.textContent.trim();
      const fabricSpec = document.getElementById('pdp-spec-fabric')?.textContent.trim();
      const fitSpec = document.getElementById('pdp-spec-fit')?.textContent.trim();
      const careSpec = document.getElementById('pdp-spec-care')?.textContent.trim();
      const thumbsCount = document.querySelectorAll('.pdp-thumb').length;
      return { title, breadcrumbs, seller, sellerHref, price, fabricSpec, fitSpec, careSpec, thumbsCount };
    });

    // Test PDP Weave Zoom coordinates
    await page.hover('#pdp-zoom-stage');
    await page.mouse.move(400, 300);
    await new Promise((r) => setTimeout(r, 300));

    const pdpZoomTransform = await page.evaluate(() => {
      const img = document.getElementById('pdp-main-img');
      return {
        transform: img.style.transform,
        transformOrigin: img.style.transformOrigin,
      };
    });

    const pdpImgPath = path.join(ARTIFACT_DIR, 'audit-v2-product-detail.png');
    await page.screenshot({ path: pdpImgPath, fullPage: false });
    auditData.tests.pdp = { ...pdpData, zoomTransform: pdpZoomTransform };
    console.log('  PDP Title:', pdpData.title);
    console.log('  Breadcrumbs Hierarchy:', pdpData.breadcrumbs);
    console.log('  Seller Provenance Link:', pdpData.seller, '->', pdpData.sellerHref);
    console.log('  Interactive Zoom Transform:', pdpZoomTransform.transform, '| Origin:', pdpZoomTransform.transformOrigin);

    // ------------------------------------------------------------------------
    // SECTION 7: SELLER STOREFRONT & PROVENANCE CLAIMS
    // ------------------------------------------------------------------------
    console.log('\n>>> [7/9] Inspecting Seller Storefront & Verified Provenance...');
    await page.goto(`${BASE_URL}/seller/seller_jaipur_royal`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    const sellerData = await page.evaluate(() => {
      const name = document.getElementById('seller-profile-name')?.textContent.trim();
      const bio = document.getElementById('seller-profile-bio')?.textContent.trim();
      const breadcrumbs = document.getElementById('seller-breadcrumbs')?.innerText.trim().replace(/\n+/g, ' ');
      const payoutStatus = document.querySelector('.seller-verified-status')?.textContent.trim();
      const productsCount = document.querySelectorAll('#seller-products-grid .product-card').length;
      return { name, bio, breadcrumbs, payoutStatus, productsCount };
    });

    const sellerImgPath = path.join(ARTIFACT_DIR, 'audit-v2-seller-storefront.png');
    await page.screenshot({ path: sellerImgPath, fullPage: false });
    auditData.tests.sellerStorefront = sellerData;
    console.log('  Seller Name:', sellerData.name);
    console.log('  Bio / Registered Location:', sellerData.bio);
    console.log('  Payout Claim:', sellerData.payoutStatus);
    console.log('  Catalogue Creations:', sellerData.productsCount);

    // ------------------------------------------------------------------------
    // SECTION 8: CART & PATRON CHECKOUT
    // ------------------------------------------------------------------------
    console.log('\n>>> [8/9] Inspecting Shopping Bag & Checkout Flow...');
    // Add item to bag from PDP
    await page.goto(`${BASE_URL}/product/tussar-silk-embroidered-bandhgala`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 400));
    await page.click('#pdp-btn-add-bag');
    await new Promise((r) => setTimeout(r, 700));

    // Navigate to Bag
    await page.goto(`${BASE_URL}/cart`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    const cartData = await page.evaluate(() => {
      const items = document.querySelectorAll('.cart-item-row').length;
      const totalVal = document.getElementById('cart-total-val')?.textContent.trim();
      const shippingBar = document.getElementById('shipping-progress-text')?.textContent.trim();
      return { items, totalVal, shippingBar };
    });

    const cartImgPath = path.join(ARTIFACT_DIR, 'audit-v2-shopping-bag.png');
    await page.screenshot({ path: cartImgPath, fullPage: false });
    auditData.tests.cart = cartData;
    console.log('  Cart Items:', cartData.items);
    console.log('  Grand Total Value:', cartData.totalVal);
    console.log('  Shipping Progress:', cartData.shippingBar);

    // Navigate to Checkout
    await page.goto(`${BASE_URL}/checkout`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    const checkoutData = await page.evaluate(() => {
      const isVisible = window.getComputedStyle(document.getElementById('view-checkout')).display !== 'none';
      const title = document.querySelector('#view-checkout h1, #view-checkout .page-main-title')?.textContent.trim();
      const formFields = document.querySelectorAll('#checkout-form input, #checkout-form select').length;
      return { isVisible, title, formFields };
    });

    const checkoutImgPath = path.join(ARTIFACT_DIR, 'audit-v2-checkout.png');
    await page.screenshot({ path: checkoutImgPath, fullPage: false });
    auditData.tests.checkout = checkoutData;
    console.log('  Checkout View Active:', checkoutData.isVisible, `(${checkoutData.title})`);
    console.log('  Checkout Input Fields:', checkoutData.formFields);

    // ------------------------------------------------------------------------
    // SECTION 9: MOBILE NAVIGATION DRAWER & TOUCH TARGETS
    // ------------------------------------------------------------------------
    console.log('\n>>> [9/9] Inspecting Mobile Navigation Drawer & Touch Usability...');
    await page.setViewport(VIEWPORTS[5]); // 390x844
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 600));

    // Capture mobile homepage
    const mobileHomeImgPath = path.join(ARTIFACT_DIR, 'audit-v2-mobile-homepage.png');
    await page.screenshot({ path: mobileHomeImgPath, fullPage: false });

    // Open mobile menu drawer
    await page.click('#mobile-menu-toggle');
    await new Promise((r) => setTimeout(r, 500));

    // Expand an accordion inside mobile drawer
    await page.click('#drawer-acc-women .drawer-accordion-btn');
    await new Promise((r) => setTimeout(r, 400));

    const mobileDrawerData = await page.evaluate(() => {
      const drawer = document.getElementById('mobile-drawer');
      const backdrop = document.getElementById('mobile-drawer-backdrop');
      const isDrawerActive = drawer && drawer.classList.contains('active');
      const isBackdropActive = backdrop && backdrop.classList.contains('active');
      const navLinks = Array.from(document.querySelectorAll('.drawer-accordion-content a, .drawer-direct-link')).map((l) => l.textContent.trim());
      const womenSubLinksVisible = document.querySelectorAll('#drawer-acc-women .drawer-accordion-content a').length;
      return { isDrawerActive, isBackdropActive, navLinksCount: navLinks.length, womenSubLinksVisible };
    });

    const mobileDrawerImgPath = path.join(ARTIFACT_DIR, 'audit-v2-mobile-drawer-open.png');
    await page.screenshot({ path: mobileDrawerImgPath });
    auditData.tests.mobileDrawer = mobileDrawerData;
    console.log('  Mobile Drawer Active:', mobileDrawerData.isDrawerActive);
    console.log('  Mobile Backdrop Active:', mobileDrawerData.isBackdropActive);
    console.log('  Nav Links in Drawer:', mobileDrawerData.navLinksCount);
    console.log('  Expanded Women Sub-links:', mobileDrawerData.womenSubLinksVisible);

    console.log('\n================================================================');
    console.log('AUDIT COMPLETED. TOTAL CONSOLE ERRORS:', auditData.consoleErrors.length);
    console.log('TOTAL PAGE ERRORS:', auditData.pageErrors.length);
    console.log('================================================================\n');

    // Save audit output JSON
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'visual-acceptance-audit-data.json'), JSON.stringify(auditData, null, 2));
  } catch (err) {
    console.error('Audit failed with error:', err);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

runAudit();
