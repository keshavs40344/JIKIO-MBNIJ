const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/HP/.gemini/antigravity/brain/7f683954-1724-40c8-9e58-1db0ee3ac6ee';
const BASE_URL = 'http://localhost:3000';

async function runAudit() {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900']
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  const consoleLogs = [];
  const networkErrors = [];

  page.on('console', msg => {
    const text = msg.text();
    const type = msg.type();
    consoleLogs.push({ type, text });
    if (type === 'error') {
      console.error(`[Browser Error]:`, text);
    }
  });

  page.on('requestfailed', req => {
    networkErrors.push({
      url: req.url(),
      failure: req.failure() ? req.failure().errorText : 'unknown'
    });
  });

  const auditResults = {
    timestamp: new Date().toISOString(),
    tests: {},
    consoleErrors: [],
    networkErrors: []
  };

  try {
    console.log('--- TEST 1: Semantic Subcategory URLs ---');
    // 1.1 Navigate to /men
    await page.goto(`${BASE_URL}/men`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 600));

    const initialMenUrl = page.url();
    console.log('Initial /men URL:', initialMenUrl);

    // Find and click the Royal Bandhgalas pill button
    const pillButtons = await page.$$('.subcat-pill');
    let royalPillFound = false;
    for (const pill of pillButtons) {
      const text = await page.evaluate(el => el.innerText.trim(), pill);
      if (text.includes('Royal Bandhgalas')) {
        await pill.click();
        royalPillFound = true;
        break;
      }
    }
    await new Promise(r => setTimeout(r, 600));
    const afterClickUrl = page.url();
    console.log('After clicking Royal Bandhgalas pill:', afterClickUrl);

    const activePillText = await page.$eval('.subcat-pill.active', el => el.innerText.trim()).catch(() => 'NONE');
    const breadcrumbText = await page.$eval('#shop-breadcrumbs', el => el.innerText.trim()).catch(() => '');
    const titleText = await page.$eval('#shop-title', el => el.innerText.trim()).catch(() => '');
    const countText = await page.$eval('#shop-results-count', el => el.innerText.trim()).catch(() => '');
    const productTitles = await page.$$eval('#shop-products-grid .product-card-title', els => els.map(e => e.innerText.trim()));

    auditResults.tests.subcatClick = {
      pillFound: royalPillFound,
      targetUrl: afterClickUrl,
      activePillText: activePillText,
      breadcrumb: breadcrumbText,
      title: titleText,
      count: countText,
      productTitles: productTitles
    };

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'evidence-1-subcat-click.png'),
      fullPage: false
    });

    // 1.2 Direct Navigation to /men/royal-bandhgalas
    console.log('Testing direct navigation to /men/royal-bandhgalas...');
    await page.goto(`${BASE_URL}/men/royal-bandhgalas`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 600));

    const directUrl = page.url();
    const directActivePill = await page.$eval('.subcat-pill.active', el => el.innerText.trim()).catch(() => 'NONE');
    const directBreadcrumb = await page.$eval('#shop-breadcrumbs', el => el.innerText.trim()).catch(() => '');
    const directTitle = await page.$eval('#shop-title', el => el.innerText.trim()).catch(() => '');
    const directCount = await page.$eval('#shop-results-count', el => el.innerText.trim()).catch(() => '');
    const directProducts = await page.$$eval('#shop-products-grid .product-card-title', els => els.map(e => e.innerText.trim()));

    auditResults.tests.subcatDirectNav = {
      url: directUrl,
      activePill: directActivePill,
      breadcrumb: directBreadcrumb,
      title: directTitle,
      count: directCount,
      productTitles: directProducts
    };

    // 1.3 Page Refresh
    console.log('Testing page refresh on /men/royal-bandhgalas...');
    await page.reload({ waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 600));

    const refreshUrl = page.url();
    const refreshActivePill = await page.$eval('.subcat-pill.active', el => el.innerText.trim()).catch(() => 'NONE');
    const refreshBreadcrumb = await page.$eval('#shop-breadcrumbs', el => el.innerText.trim()).catch(() => '');
    const refreshCount = await page.$eval('#shop-results-count', el => el.innerText.trim()).catch(() => '');
    const refreshProducts = await page.$$eval('#shop-products-grid .product-card-title', els => els.map(e => e.innerText.trim()));

    auditResults.tests.subcatRefresh = {
      url: refreshUrl,
      activePill: refreshActivePill,
      breadcrumb: refreshBreadcrumb,
      count: refreshCount,
      productTitles: refreshProducts
    };

    // 1.4 Browser Back and Forward
    console.log('Testing browser Back / Forward...');
    // Start at /men
    await page.goto(`${BASE_URL}/men`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 400));
    // Click Royal Bandhgalas
    const pills = await page.$$('.subcat-pill');
    for (const p of pills) {
      const txt = await page.evaluate(el => el.innerText.trim(), p);
      if (txt.includes('Royal Bandhgalas')) {
        await p.click();
        break;
      }
    }
    await new Promise(r => setTimeout(r, 400));

    // Navigate to /women
    await page.goto(`${BASE_URL}/women`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 400));
    const womenUrl = page.url();

    // Browser Back (should return to /men/royal-bandhgalas)
    await page.goBack({ waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 500));
    const backUrl = page.url();
    const backBreadcrumb = await page.$eval('#shop-breadcrumbs', el => el.innerText.trim()).catch(() => '');
    const backActivePill = await page.$eval('.subcat-pill.active', el => el.innerText.trim()).catch(() => 'NONE');

    // Browser Forward (should return to /women)
    await page.goForward({ waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 500));
    const forwardUrl = page.url();

    auditResults.tests.browserHistory = {
      womenUrl,
      backUrl,
      backActivePill,
      backBreadcrumb,
      forwardUrl
    };

    // 1.5 Invalid/Unknown Subcategory Slug
    console.log('Testing invalid subcategory slug /men/invalid-subcat-slug...');
    await page.goto(`${BASE_URL}/men/invalid-subcat-slug`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 600));

    const invalidUrl = page.url();
    const invalidEmptyStateVisible = await page.$eval(
      '#catalog-empty-state',
      el => el.style.display !== 'none' && !el.classList.contains('hidden')
    ).catch(() => false);
    const invalidEmptyText = await page.$eval('#catalog-empty-state', el => el.innerText.trim()).catch(() => '');
    const invalidProductCardCount = await page.$$eval('#shop-products-grid .product-card', els => els.length);

    auditResults.tests.invalidSubcat = {
      url: invalidUrl,
      emptyStateVisible: invalidEmptyStateVisible,
      emptyStateText: invalidEmptyText,
      productCardCount: invalidProductCardCount
    };

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'evidence-2-invalid-subcat-fallback.png'),
      fullPage: false
    });

    // 1.6 Route Safety check
    console.log('Testing other routes safety...');
    await page.goto(`${BASE_URL}/product/tussar-silk-embroidered-bandhgala`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 500));
    const pdpTitle = await page.$eval('.pdp-title', el => el.innerText.trim()).catch(() => 'NOT_FOUND');

    await page.goto(`${BASE_URL}/seller/seller_jaipur_royal`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 500));
    const sellerTitle = await page.$eval('#seller-profile-name', el => el.innerText.trim()).catch(() => 'NOT_FOUND');

    auditResults.tests.routeSafety = {
      pdpTitle,
      sellerTitle
    };

    console.log('--- TEST 2: GST and Checkout Math ---');
    // Clear cart via localStorage first to start clean
    await page.goto(`${BASE_URL}/cart`, { waitUntil: 'networkidle2' });
    await page.evaluate(() => {
      localStorage.setItem('icm_cart', JSON.stringify([]));
      window.dispatchEvent(new Event('storage'));
      if (typeof window.renderCartPage === 'function') window.renderCartPage();
    });
    await page.reload({ waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 500));

    const emptyCartGridDisplay = await page.$eval('#cart-content-grid', el => el.style.display).catch(() => '');
    const emptyCartEmptyStateDisplay = await page.$eval('#cart-empty-state', el => el.style.display).catch(() => '');
    const emptyCartMsg = await page.$eval('#cart-empty-state', el => el.innerText.trim()).catch(() => '');

    auditResults.tests.emptyCart = {
      contentGridDisplay: emptyCartGridDisplay,
      emptyStateDisplay: emptyCartEmptyStateDisplay,
      emptyCartMsg: emptyCartMsg
    };

    // Now add Bandhgala (₹19,500) to cart
    console.log('Adding Bandhgala (₹19,500) to cart...');
    await page.goto(`${BASE_URL}/product/tussar-silk-embroidered-bandhgala`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 600));

    // Click Add to Bag
    const addBagBtn = await page.$('#pdp-btn-add-bag');
    if (addBagBtn) {
      await addBagBtn.click();
      await new Promise(r => setTimeout(r, 600));
    }

    // Navigate to /cart
    await page.goto(`${BASE_URL}/cart`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 600));

    const singleSubtotal = await page.$eval('#cart-subtotal-val', el => el.innerText.trim());
    const singleTax = await page.$eval('#cart-tax-val', el => el.innerText.trim());
    const singleShipping = await page.$eval('#cart-shipping-val', el => el.innerText.trim());
    const singleTotal = await page.$eval('#cart-total-val', el => el.innerText.trim());
    const taxTooltipText = await page.$eval('.tax-info-tooltip', el => el.getAttribute('title')).catch(() => 'NONE');

    auditResults.tests.singleItemCart = {
      subtotal: singleSubtotal,
      tax: singleTax,
      shipping: singleShipping,
      total: singleTotal,
      taxTooltip: taxTooltipText
    };

    // Increase quantity to 2
    console.log('Testing quantity increase to 2...');
    await page.evaluate(() => {
      const stepperBtns = Array.from(document.querySelectorAll('.pdp-quantity-stepper button'));
      const plusBtn = stepperBtns.find(b => b.innerText.trim() === '+');
      if (plusBtn) plusBtn.click();
    });
    await new Promise(r => setTimeout(r, 1000));

    const doubleSubtotal = await page.$eval('#cart-subtotal-val', el => el.innerText.trim());
    const doubleTax = await page.$eval('#cart-tax-val', el => el.innerText.trim());
    const doubleShipping = await page.$eval('#cart-shipping-val', el => el.innerText.trim());
    const doubleTotal = await page.$eval('#cart-total-val', el => el.innerText.trim());

    auditResults.tests.doubleItemCart = {
      subtotal: doubleSubtotal,
      tax: doubleTax,
      shipping: doubleShipping,
      total: doubleTotal
    };

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'evidence-3-cart-qty2-gst.png'),
      fullPage: false
    });

    // Add a second product to cart: Handcrafted Zardozi Leather Mojaris (₹4,200)
    console.log('Adding second product to cart (Mojaris ₹4,200)...');
    await page.goto(`${BASE_URL}/product/handcrafted-zardozi-leather-mojaris`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 600));
    const addMojarisBtn = await page.$('#pdp-btn-add-bag');
    if (addMojarisBtn) {
      await addMojarisBtn.click();
      await new Promise(r => setTimeout(r, 600));
    }

    await page.goto(`${BASE_URL}/cart`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 600));

    const multiSubtotal = await page.$eval('#cart-subtotal-val', el => el.innerText.trim());
    const multiTax = await page.$eval('#cart-tax-val', el => el.innerText.trim());
    const multiShipping = await page.$eval('#cart-shipping-val', el => el.innerText.trim());
    const multiTotal = await page.$eval('#cart-total-val', el => el.innerText.trim());
    const itemTitlesInCart = await page.$$eval('.cart-item-title', els => els.map(e => e.innerText.trim()));

    auditResults.tests.multiProductCart = {
      items: itemTitlesInCart,
      subtotal: multiSubtotal,
      tax: multiTax,
      shipping: multiShipping,
      total: multiTotal
    };

    // Navigate to /checkout
    console.log('Testing /checkout pricing...');
    await page.goto(`${BASE_URL}/checkout`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 600));

    const chkSubtotal = await page.$eval('#chk-subtotal-val', el => el.innerText.trim());
    const chkTax = await page.$eval('#chk-tax-val', el => el.innerText.trim());
    const chkShipping = await page.$eval('#chk-shipping-val', el => el.innerText.trim());
    const chkTotal = await page.$eval('#chk-total-val', el => el.innerText.trim());
    const chkTooltipText = await page.$eval('.tax-info-tooltip', el => el.getAttribute('title')).catch(() => 'NONE');
    const chkLines = await page.$$eval('#checkout-items-list .summary-line', els => els.map(e => e.innerText.trim().replace(/\n/g, ' ')));

    auditResults.tests.checkoutPricing = {
      lines: chkLines,
      subtotal: chkSubtotal,
      tax: chkTax,
      shipping: chkShipping,
      total: chkTotal,
      tooltip: chkTooltipText
    };

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'evidence-4-checkout-gst.png'),
      fullPage: false
    });

    console.log('--- TEST 3: Inspect Seller & Artisan Claims ---');
    // Inspect Seller Profile Page for claims
    await page.goto(`${BASE_URL}/seller/seller_jaipur_royal`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 600));

    const storeHeading = await page.$eval('#seller-profile-name', el => el.innerText.trim());
    const verifiedAtelierBadge = await page.$eval('#view-seller-store .badge-pill', el => el.innerText.trim()).catch(() => '');
    const netPayoutBadge = await page.$eval('#view-seller-store .seller-verified-status', el => el.innerText.trim()).catch(() => '');
    const bioText = await page.$eval('#seller-profile-bio', el => el.innerText.trim()).catch(() => '');
    const sellerProductCount = await page.$$eval('#seller-products-grid .product-card', els => els.length);

    auditResults.tests.sellerClaims = {
      storeName: storeHeading,
      verifiedBadge: verifiedAtelierBadge,
      payoutBadge: netPayoutBadge,
      bio: bioText,
      productsCount: sellerProductCount
    };

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'evidence-5-seller-claims-verified.png'),
      fullPage: false
    });

    console.log('ALL TESTS COMPLETED SUCCESSFULLY.');

  } catch (err) {
    console.error('Audit execution error:', err);
    auditResults.fatalError = err.message;
  } finally {
    auditResults.consoleErrors = consoleLogs.filter(l => l.type === 'error');
    auditResults.networkErrors = networkErrors;

    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'p2-evidence-audit-data.json'),
      JSON.stringify(auditResults, null, 2)
    );
    console.log('Audit completed. Data written to p2-evidence-audit-data.json');
    await browser.close();
  }
}

runAudit();
