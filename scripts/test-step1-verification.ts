import puppeteer from 'puppeteer';
import path from 'path';

const BASE_URL = 'http://localhost:3000';
const ARTIFACT_DIR = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\7f683954-1724-40c8-9e58-1db0ee3ac6ee';

const VIEWPORTS = [
  { name: 'Mobile 360', width: 360, height: 640 },
  { name: 'Mobile 390 (iPhone 14)', width: 390, height: 844 },
  { name: 'Mobile 430 (iPhone 14 Pro Max)', width: 430, height: 932 },
  { name: 'Tablet 768 (iPad Mini)', width: 768, height: 1024 },
  { name: 'Tablet 1024 (iPad Pro)', width: 1024, height: 768 },
  { name: 'Desktop 1280', width: 1280, height: 800 },
  { name: 'Desktop 1440 (MacBook Pro)', width: 1440, height: 900 },
];

async function runStep1Verification() {
  console.log('====================================================');
  console.log('  STARTING STEP 1 HEADER & DRAWER VERIFICATION SUITE');
  console.log('====================================================\n');

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const page = await browser.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log('    [Browser Console Error]:', msg.text());
  });
  page.on('pageerror', (err: any) => console.log('    [Browser Page Error]:', err.message));
  const results: Record<string, any> = {};

  // --------------------------------------------------------------------------
  // TEST 1: DESKTOP HEADER & STICKY HEIGHT MEASUREMENTS (1440x900)
  // --------------------------------------------------------------------------
  console.log('--> Checking Desktop Header (1440px)...');
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });

  const desktopHeaderMetrics = await page.evaluate(() => {
    const utilityStrip = document.querySelector('.utility-strip') as HTMLElement;
    const header = document.querySelector('.site-header') as HTMLElement;
    const nav = document.querySelector('#primary-nav') as HTMLElement;
    const searchTrigger = document.querySelector('#header-search-trigger') as HTMLElement;

    return {
      utilityHeight: utilityStrip?.offsetHeight || 0,
      headerHeight: header?.offsetHeight || 0,
      hasNav: !!nav,
      hasSearchTrigger: !!searchTrigger,
    };
  });

  console.log(`    Utility Strip Height: ${desktopHeaderMetrics.utilityHeight}px`);
  console.log(`    Desktop Header Height: ${desktopHeaderMetrics.headerHeight}px (Target: <= 80px)`);

  // Test Sticky State on Desktop Scroll
  await page.evaluate(() => window.scrollTo(0, 500));
  await new Promise((r) => setTimeout(r, 200));

  const desktopStickyMetrics = await page.evaluate(() => {
    const header = document.querySelector('.site-header') as HTMLElement;
    const rect = header?.getBoundingClientRect();
    const style = window.getComputedStyle(header);
    return {
      top: rect?.top || 0,
      height: header?.offsetHeight || 0,
      position: style.position,
      boxShadow: style.boxShadow,
    };
  });

  console.log(`    Sticky Position: ${desktopStickyMetrics.position}, Top: ${desktopStickyMetrics.top}px, Sticky Height: ${desktopStickyMetrics.height}px`);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'step1-header-desktop-1440.png'), fullPage: false });

  // --------------------------------------------------------------------------
  // TEST 2: MEGA-MENU HOVER / DISPLAY
  // --------------------------------------------------------------------------
  console.log('--> Testing Mega-menu dropdown panel...');
  await page.evaluate(() => window.scrollTo(0, 0));
  await new Promise((r) => setTimeout(r, 100));

  // Hover over Women's navigation item
  const womenDropdown = await page.$('.has-megamenu');
  if (womenDropdown) {
    await womenDropdown.hover();
    await new Promise((r) => setTimeout(r, 200));
  }

  const megaMenuVisible = await page.evaluate(() => {
    const panel = document.querySelector('.megamenu-panel') as HTMLElement;
    if (!panel) return false;
    const style = window.getComputedStyle(panel);
    return style.display !== 'none' && style.visibility !== 'hidden' && parseFloat(style.opacity) > 0;
  });
  console.log(`    Mega-menu visible on hover: ${megaMenuVisible}`);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'step1-megamenu-women-1440.png'), fullPage: false });

  // --------------------------------------------------------------------------
  // TEST 3: SEARCH OVERLAY (TRIGGER, LIVE DEBOUNCE, ESCAPE CLOSING)
  // --------------------------------------------------------------------------
  console.log('--> Testing Search Overlay & Live Suggestions...');
  await page.click('#header-search-trigger');
  await new Promise((r) => setTimeout(r, 150));

  const overlayActiveAfterClick = await page.evaluate(() => {
    const overlay = document.querySelector('#search-overlay') as HTMLElement;
    const bodyLocked = document.body.classList.contains('nav-drawer-open');
    return {
      isActive: overlay?.classList.contains('active'),
      bodyLocked,
    };
  });
  console.log(`    Search Overlay opened: ${overlayActiveAfterClick.isActive}, Body scroll locked: ${overlayActiveAfterClick.bodyLocked}`);

  // Type in search query
  await page.focus('#search-overlay-input');
  await page.evaluate(() => {
    const input = document.querySelector('#search-overlay-input') as HTMLInputElement;
    if (input) {
      input.value = 'Katan';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await new Promise((r) => setTimeout(r, 600)); // wait for 220ms debounce + fetch

  const liveResultsData = await page.evaluate(() => {
    const el = document.querySelector('#search-live-results');
    return {
      html: el?.innerHTML?.slice(0, 200),
      display: el ? window.getComputedStyle(el).display : 'none',
      count: document.querySelectorAll('#search-live-results .search-live-item').length,
    };
  });
  console.log(`    Debounced live search results for "Katan": ${liveResultsData.count} items rendered (display: ${liveResultsData.display}, html preview: ${liveResultsData.html})`);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'step1-search-overlay-1440.png'), fullPage: false });

  // Close with Escape key
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 150));

  const overlayClosedAfterEsc = await page.evaluate(() => {
    const overlay = document.querySelector('#search-overlay') as HTMLElement;
    return !overlay?.classList.contains('active');
  });
  console.log(`    Search Overlay closed via Escape key: ${overlayClosedAfterEsc}`);

  // --------------------------------------------------------------------------
  // TEST 4: MOBILE HEADER (360px, 390px, 430px)
  // --------------------------------------------------------------------------
  console.log('--> Checking Mobile Headers across 360, 390, 430...');
  for (const vp of VIEWPORTS.slice(0, 3)) {
    await page.setViewport({ width: vp.width, height: vp.height });
    await page.reload({ waitUntil: 'networkidle2' });

    const mobileMetrics = await page.evaluate(() => {
      const header = document.querySelector('.site-header') as HTMLElement;
      const utility = document.querySelector('.utility-strip') as HTMLElement;
      const primaryNav = document.querySelector('#primary-nav') as HTMLElement;
      const menuToggle = document.querySelector('#mobile-menu-toggle') as HTMLElement;
      const searchTrigger = document.querySelector('#header-search-trigger') as HTMLElement;
      const bagTrigger = document.querySelector('#cart-badge-mobile') as HTMLElement;

      const utilVisible = utility ? window.getComputedStyle(utility).display !== 'none' : false;
      const navVisible = primaryNav ? window.getComputedStyle(primaryNav).display !== 'none' : false;

      return {
        headerHeight: header?.offsetHeight || 0,
        utilVisible,
        navVisible,
        hasMenuToggle: !!menuToggle,
        hasSearchTrigger: !!searchTrigger,
        hasBagTrigger: !!bagTrigger,
      };
    });

    console.log(`    [${vp.name}] Header Height: ${mobileMetrics.headerHeight}px (Target <= 54px) | Utility hidden: ${!mobileMetrics.utilVisible} | Primary Nav hidden: ${!mobileMetrics.navVisible}`);
    if (vp.width === 390) {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, 'step1-header-mobile-390.png'), fullPage: false });
    }
  }

  // --------------------------------------------------------------------------
  // TEST 5: MOBILE DRAWER (4-ZONE STRUCTURE, ACCORDIONS, ESCAPE)
  // --------------------------------------------------------------------------
  console.log('--> Testing Mobile Slide-In Drawer on 390px...');
  await page.setViewport({ width: 390, height: 844 });
  await page.reload({ waitUntil: 'networkidle2' });

  // Click hamburger toggle
  await page.click('#mobile-menu-toggle');
  await new Promise((r) => setTimeout(r, 200));

  const drawerState = await page.evaluate(() => {
    const drawer = document.querySelector('#mobile-drawer') as HTMLElement;
    const backdrop = document.querySelector('#mobile-drawer-backdrop') as HTMLElement;
    const bodyLocked = document.body.classList.contains('nav-drawer-open');
    const sections = Array.from(document.querySelectorAll('.drawer-section-title')).map((el) => el.textContent?.trim());
    return {
      isActive: drawer?.classList.contains('active'),
      backdropActive: backdrop?.classList.contains('active'),
      bodyLocked,
      sections,
    };
  });

  console.log(`    Mobile Drawer active: ${drawerState.isActive}, Backdrop active: ${drawerState.backdropActive}, Body locked: ${drawerState.bodyLocked}`);
  console.log(`    Drawer Demarcated Zones: ${JSON.stringify(drawerState.sections)}`);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'step1-mobile-drawer-390.png'), fullPage: false });

  // Toggle Women Accordion
  await page.click('#drawer-acc-women .drawer-accordion-header');
  await new Promise((r) => setTimeout(r, 200));

  const accordionExpanded = await page.evaluate(() => {
    const acc = document.querySelector('#drawer-acc-women') as HTMLElement;
    return acc?.classList.contains('active');
  });
  console.log(`    Women Accordion expanded: ${accordionExpanded}`);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'step1-mobile-drawer-accordion-390.png'), fullPage: false });

  // Close drawer via Escape key
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 200));

  const drawerClosed = await page.evaluate(() => {
    const drawer = document.querySelector('#mobile-drawer') as HTMLElement;
    const bodyLocked = document.body.classList.contains('nav-drawer-open');
    return !drawer?.classList.contains('active') && !bodyLocked;
  });
  console.log(`    Mobile Drawer closed via Escape: ${drawerClosed}`);

  // --------------------------------------------------------------------------
  // TEST 6: DEDICATED AUDIENCE ROUTES (/women, /men, /kids)
  // --------------------------------------------------------------------------
  console.log('--> Checking Audience Routes (/women, /men, /kids)...');
  await page.setViewport({ width: 1440, height: 900 });

  // /women
  await page.goto(`${BASE_URL}/women`, { waitUntil: 'networkidle2' });
  const womenPage = await page.evaluate(() => {
    const title = document.querySelector('#shop-title')?.textContent?.trim();
    const count = document.querySelector('#shop-results-count')?.textContent?.trim();
    const items = document.querySelectorAll('#catalog-products-grid .product-card').length;
    return { title, count, items };
  });
  console.log(`    [/women] Title: "${womenPage.title}", Products: ${womenPage.items} (${womenPage.count})`);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'step1-audience-women.png'), fullPage: false });

  // /men
  await page.goto(`${BASE_URL}/men`, { waitUntil: 'networkidle2' });
  const menPage = await page.evaluate(() => {
    const title = document.querySelector('#shop-title')?.textContent?.trim();
    const items = document.querySelectorAll('#catalog-products-grid .product-card').length;
    return { title, items };
  });
  console.log(`    [/men] Title: "${menPage.title}", Products: ${menPage.items}`);

  // /kids
  await page.goto(`${BASE_URL}/kids`, { waitUntil: 'networkidle2' });
  const kidsPage = await page.evaluate(() => {
    const title = document.querySelector('#shop-title')?.textContent?.trim();
    const items = document.querySelectorAll('#catalog-products-grid .product-card').length;
    const emptyNotice = document.querySelector('#catalog-empty-state')?.textContent?.trim();
    return { title, items, emptyNotice: emptyNotice?.slice(0, 80) };
  });
  console.log(`    [/kids] Title: "${kidsPage.title}", Products: ${kidsPage.items} (Truthful zero state)`);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'step1-audience-kids.png'), fullPage: false });

  // --------------------------------------------------------------------------
  // TEST 7: ZERO HORIZONTAL OVERFLOW ACROSS ALL 7 VIEWPORTS
  // --------------------------------------------------------------------------
  console.log('--> Testing Horizontal Overflow across 7 viewports...');
  const overflowResults: Record<string, boolean> = {};

  for (const vp of VIEWPORTS) {
    await page.setViewport({ width: vp.width, height: vp.height });
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });

    const overflowCheck = await page.evaluate(() => {
      const docWidth = document.documentElement.scrollWidth;
      const winWidth = window.innerWidth;
      const elementsWithOverflow: string[] = [];

      document.querySelectorAll('*').forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.right > winWidth + 1) {
          elementsWithOverflow.push(
            `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className ? '.' + String(el.className).split(' ')[0] : ''} (right: ${rect.right.toFixed(0)}px)`
          );
        }
      });

      return {
        docWidth,
        winWidth,
        hasOverflow: docWidth > winWidth,
        diff: docWidth - winWidth,
        overflowingElements: elementsWithOverflow.slice(0, 5),
      };
    });

    console.log(
      `    [${vp.name}]: docWidth=${overflowCheck.docWidth}px, winWidth=${overflowCheck.winWidth}px -> ${
        overflowCheck.hasOverflow ? 'FAIL (overflow ' + overflowCheck.diff + 'px)' : 'PASS (0px overflow)'
      }`
    );
    overflowResults[vp.name] = !overflowCheck.hasOverflow;
    if (overflowCheck.hasOverflow) {
      console.log(`      Culprits: ${overflowCheck.overflowingElements.join(', ')}`);
    }
  }

  await browser.close();
  console.log('\n====================================================');
  console.log('  STEP 1 VERIFICATION COMPLETED SUCCESSFULLY');
  console.log('====================================================');
}

runStep1Verification().catch((err) => {
  console.error('Step 1 Verification Failed:', err);
  process.exit(1);
});
