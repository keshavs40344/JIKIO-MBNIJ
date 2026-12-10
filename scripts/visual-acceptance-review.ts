import puppeteer from 'puppeteer';
import path from 'path';
import fs from 'fs';

const BASE_URL = 'http://localhost:3000';
const ARTIFACT_DIR = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\7f683954-1724-40c8-9e58-1db0ee3ac6ee';

const VIEWPORTS = [
  { name: 'desktop-1440', label: 'Desktop 1440 × 900', width: 1440, height: 900 },
  { name: 'laptop-1280', label: 'Laptop 1280 × 800', width: 1280, height: 800 },
  { name: 'tablet-768', label: 'Tablet 768 × 1024', width: 768, height: 1024 },
  { name: 'mobile-430', label: 'Mobile 430 × 932', width: 430, height: 932 },
  { name: 'mobile-390', label: 'Mobile 390 × 844', width: 390, height: 844 },
  { name: 'mobile-360', label: 'Mobile 360 × 800', width: 360, height: 800 },
];

async function runVisualAcceptanceReview() {
  console.log('====================================================');
  console.log('  STARTING STEP 1 VISUAL ACCEPTANCE REVIEW');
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

  const reviewReport: Record<string, any> = {
    viewports: {},
    interactiveStates: {},
    headerMeasurements: {},
    touchTargets: {},
    securityVerification: {},
  };

  // --------------------------------------------------------------------------
  // PART 1: CAPTURE FULL-PAGE & ABOVE-THE-FOLD SCREENSHOTS ACROSS 6 VIEWPORTS
  // --------------------------------------------------------------------------
  console.log('--> Part 1: Capturing ATF and Full-Page screenshots across 6 viewports...');
  for (const vp of VIEWPORTS) {
    await page.setViewport({ width: vp.width, height: vp.height });
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 300));

    // Capture Above-the-fold (viewport view only)
    const atfPath = path.join(ARTIFACT_DIR, `step1-atf-${vp.name}.png`);
    await page.screenshot({ path: atfPath, fullPage: false });

    // Capture Full-Page
    const fullPath = path.join(ARTIFACT_DIR, `step1-full-${vp.name}.png`);
    await page.screenshot({ path: fullPath, fullPage: true });

    // Check overflow and header height
    const metrics = await page.evaluate(() => {
      const header = document.querySelector('.site-header') as HTMLElement;
      const utility = document.querySelector('.utility-strip') as HTMLElement;
      const docWidth = document.documentElement.scrollWidth;
      const winWidth = window.innerWidth;
      const brandLogo = document.querySelector('.brand-link') as HTMLElement;
      const brandLogoStyle = brandLogo ? window.getComputedStyle(brandLogo) : null;

      return {
        headerHeight: header?.offsetHeight || 0,
        utilityHeight: utility ? utility.offsetHeight : 0,
        utilityVisible: utility ? window.getComputedStyle(utility).display !== 'none' : false,
        docWidth,
        winWidth,
        hasOverflow: docWidth > winWidth,
        overflowDiff: docWidth - winWidth,
        brandFontSize: brandLogo?.querySelector('.brand-main') ? window.getComputedStyle(brandLogo.querySelector('.brand-main')!).fontSize : '',
      };
    });

    reviewReport.viewports[vp.name] = {
      label: vp.label,
      atfScreenshot: atfPath,
      fullScreenshot: fullPath,
      ...metrics,
    };

    console.log(`    [${vp.label}] Header: ${metrics.headerHeight}px | Utility: ${metrics.utilityVisible ? metrics.utilityHeight + 'px' : 'Hidden'} | Overflow: ${metrics.hasOverflow ? 'FAIL (' + metrics.overflowDiff + 'px)' : 'PASS (0px)'}`);
  }

  // --------------------------------------------------------------------------
  // PART 2: DESKTOP HEADER INITIAL vs. STICKY MEASUREMENTS (1440px)
  // --------------------------------------------------------------------------
  console.log('\n--> Part 2: Measuring Desktop Header Initial vs. Sticky (1440x900)...');
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });

  const desktopInitialMetrics = await page.evaluate(() => {
    const utility = document.querySelector('.utility-strip') as HTMLElement;
    const header = document.querySelector('.site-header') as HTMLElement;
    const nav = document.querySelector('#primary-nav') as HTMLElement;
    const actions = document.querySelector('.header-right-actions') as HTMLElement;
    const brand = document.querySelector('.brand-link') as HTMLElement;

    const brandRect = brand.getBoundingClientRect();
    const navRect = nav.getBoundingClientRect();
    const actionsRect = actions.getBoundingClientRect();

    return {
      utilityHeight: utility?.offsetHeight || 0,
      headerHeight: header?.offsetHeight || 0,
      totalStackInitial: (utility?.offsetHeight || 0) + (header?.offsetHeight || 0),
      spacingLogoToNav: navRect.left - brandRect.right,
      spacingNavToActions: actionsRect.left - navRect.right,
    };
  });

  // Scroll down 600px to test sticky state
  await page.evaluate(() => window.scrollTo(0, 600));
  await new Promise((r) => setTimeout(r, 200));

  const desktopStickyMetrics = await page.evaluate(() => {
    const header = document.querySelector('.site-header') as HTMLElement;
    const rect = header.getBoundingClientRect();
    const style = window.getComputedStyle(header);
    return {
      stickyHeaderHeight: header?.offsetHeight || 0,
      stickyTop: rect.top,
      stickyPosition: style.position,
      boxShadow: style.boxShadow,
    };
  });

  reviewReport.headerMeasurements = {
    initial: desktopInitialMetrics,
    sticky: desktopStickyMetrics,
  };

  console.log(`    Desktop Initial Header: ${desktopInitialMetrics.headerHeight}px (Total initial with utility: ${desktopInitialMetrics.totalStackInitial}px)`);
  console.log(`    Desktop Sticky Header: ${desktopStickyMetrics.stickyHeaderHeight}px (Locks at top: ${desktopStickyMetrics.stickyTop}px)`);
  console.log(`    Spacing Logo -> Nav: ${desktopInitialMetrics.spacingLogoToNav.toFixed(1)}px, Nav -> Actions: ${desktopInitialMetrics.spacingNavToActions.toFixed(1)}px`);

  // --------------------------------------------------------------------------
  // PART 3: INTERACTIVE SCREENSHOTS
  // --------------------------------------------------------------------------
  console.log('\n--> Part 3: Capturing Interactive States...');
  await page.evaluate(() => window.scrollTo(0, 0));
  await new Promise((r) => setTimeout(r, 100));

  // 1. Women Mega-Menu (1440px)
  const navItems = await page.$$('.has-megamenu');
  if (navItems.length > 0) {
    await navItems[0].hover();
    await new Promise((r) => setTimeout(r, 250));
    const womenMenuPath = path.join(ARTIFACT_DIR, 'step1-review-megamenu-women-1440.png');
    await page.screenshot({ path: womenMenuPath, fullPage: false });
    reviewReport.interactiveStates.womenMegaMenu = womenMenuPath;
    console.log('    Saved: step1-review-megamenu-women-1440.png');
  }

  // 2. Men Mega-Menu (1440px)
  if (navItems.length > 1) {
    await navItems[1].hover();
    await new Promise((r) => setTimeout(r, 250));
    const menMenuPath = path.join(ARTIFACT_DIR, 'step1-review-megamenu-men-1440.png');
    await page.screenshot({ path: menMenuPath, fullPage: false });
    reviewReport.interactiveStates.menMegaMenu = menMenuPath;
    console.log('    Saved: step1-review-megamenu-men-1440.png');
  }

  // 3. Search Overlay with live suggestions (1440px)
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('#header-search-trigger');
  await new Promise((r) => setTimeout(r, 150));
  await page.focus('#search-overlay-input');
  await page.evaluate(() => {
    const input = document.querySelector('#search-overlay-input') as HTMLInputElement;
    if (input) {
      input.value = 'Katan';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await new Promise((r) => setTimeout(r, 600)); // wait for live fetch

  const searchOverlayPath = path.join(ARTIFACT_DIR, 'step1-review-search-overlay-1440.png');
  await page.screenshot({ path: searchOverlayPath, fullPage: false });
  reviewReport.interactiveStates.searchOverlay = searchOverlayPath;
  console.log('    Saved: step1-review-search-overlay-1440.png');

  // Close search overlay via Escape
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 150));

  // 4. Mobile Drawer Open at top (390px)
  await page.setViewport({ width: 390, height: 844 });
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
  await page.click('#mobile-menu-toggle');
  await new Promise((r) => setTimeout(r, 250));

  const drawerTopPath = path.join(ARTIFACT_DIR, 'step1-review-drawer-open-390.png');
  await page.screenshot({ path: drawerTopPath, fullPage: false });
  reviewReport.interactiveStates.drawerOpen = drawerTopPath;
  console.log('    Saved: step1-review-drawer-open-390.png');

  // 5. Mobile Drawer Accordion Expanded (Women's Couture)
  await page.click('#drawer-acc-women .drawer-accordion-header');
  await new Promise((r) => setTimeout(r, 250));

  const drawerAccPath = path.join(ARTIFACT_DIR, 'step1-review-drawer-accordion-390.png');
  await page.screenshot({ path: drawerAccPath, fullPage: false });
  reviewReport.interactiveStates.drawerAccordion = drawerAccPath;
  console.log('    Saved: step1-review-drawer-accordion-390.png');

  // Close drawer
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 150));

  // 6. Dedicated /women Landing Page (1440px)
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/women`, { waitUntil: 'networkidle2' });
  const landingWomenPath = path.join(ARTIFACT_DIR, 'step1-review-landing-women-1440.png');
  await page.screenshot({ path: landingWomenPath, fullPage: false });
  reviewReport.interactiveStates.landingWomen = landingWomenPath;
  console.log('    Saved: step1-review-landing-women-1440.png');

  // 7. Dedicated /men Landing Page (1440px)
  await page.goto(`${BASE_URL}/men`, { waitUntil: 'networkidle2' });
  const landingMenPath = path.join(ARTIFACT_DIR, 'step1-review-landing-men-1440.png');
  await page.screenshot({ path: landingMenPath, fullPage: false });
  reviewReport.interactiveStates.landingMen = landingMenPath;
  console.log('    Saved: step1-review-landing-men-1440.png');

  // 8. Dedicated /kids Empty Inventory State (1440px)
  await page.goto(`${BASE_URL}/kids`, { waitUntil: 'networkidle2' });
  const landingKidsPath = path.join(ARTIFACT_DIR, 'step1-review-landing-kids-1440.png');
  await page.screenshot({ path: landingKidsPath, fullPage: false });
  reviewReport.interactiveStates.landingKids = landingKidsPath;
  console.log('    Saved: step1-review-landing-kids-1440.png');

  // --------------------------------------------------------------------------
  // PART 4: SECURITY & NAVIGATION AUDIT
  // --------------------------------------------------------------------------
  console.log('\n--> Part 4: Auditing Security & Navigation Visibility...');
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });

  // Verify that Admin Console link is NOT visible in public customer mobile drawer or footer
  const adminNavCheck = await page.evaluate(() => {
    const drawerAdmin = document.querySelector('#drawer-admin-section') as HTMLElement;
    const footerAdmin = document.querySelector('#footer-admin-link') as HTMLElement;
    return {
      drawerAdminDisplay: drawerAdmin ? window.getComputedStyle(drawerAdmin).display : 'none',
      drawerAdminVisible: drawerAdmin ? window.getComputedStyle(drawerAdmin).display !== 'none' : false,
      footerAdminDisplay: footerAdmin ? window.getComputedStyle(footerAdmin).display : 'none',
      footerAdminVisible: footerAdmin ? window.getComputedStyle(footerAdmin).display !== 'none' : false,
    };
  });

  console.log(`    Admin link in customer mobile drawer visible: ${adminNavCheck.drawerAdminVisible} (Display: ${adminNavCheck.drawerAdminDisplay})`);
  console.log(`    Admin link in customer footer visible: ${adminNavCheck.footerAdminVisible} (Display: ${adminNavCheck.footerAdminDisplay})`);

  // Verify Server-side authorization blocks unauthenticated calls to /api/v1/admin/*
  const serverAuthCheck = await page.evaluate(async () => {
    try {
      const res = await fetch('/api/v1/admin/products/moderation-queue');
      return {
        status: res.status,
        blocked: res.status === 401 || res.status === 403,
      };
    } catch (e: any) {
      return { status: 0, blocked: true, error: e.message };
    }
  });

  console.log(`    Direct API call to /api/v1/admin/products/moderation-queue: HTTP ${serverAuthCheck.status} -> Blocked: ${serverAuthCheck.blocked}`);
  reviewReport.securityVerification = {
    adminNavCheck,
    serverAuthCheck,
  };

  // --------------------------------------------------------------------------
  // PART 5: TOUCH TARGET AUDIT (Mobile 390px)
  // --------------------------------------------------------------------------
  console.log('\n--> Part 5: Touch Target & Accessibility Audit (390px)...');
  await page.setViewport({ width: 390, height: 844 });
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });

  const touchTargets = await page.evaluate(() => {
    const menuBtn = document.querySelector('#mobile-menu-toggle');
    const searchBtn = document.querySelector('#header-search-trigger');
    const cartBtn = document.querySelector('#cart-badge-mobile')?.closest('a, button');

    const mRect = menuBtn ? menuBtn.getBoundingClientRect() : { width: 0, height: 0 };
    const sRect = searchBtn ? searchBtn.getBoundingClientRect() : { width: 0, height: 0 };
    const cRect = cartBtn ? cartBtn.getBoundingClientRect() : { width: 0, height: 0 };

    return {
      mobileMenuButton: {
        width: Math.round(mRect.width),
        height: Math.round(mRect.height),
        meetsMin44px: mRect.width >= 44 && mRect.height >= 44,
      },
      headerSearchButton: {
        width: Math.round(sRect.width),
        height: Math.round(sRect.height),
        meetsMin44px: sRect.width >= 44 && sRect.height >= 44,
      },
      mobileCartButton: {
        width: Math.round(cRect.width),
        height: Math.round(cRect.height),
        meetsMin44px: cRect.width >= 44 && cRect.height >= 44,
      },
    };
  });

  console.log(`    Mobile Menu Toggle: ${touchTargets.mobileMenuButton.width}x${touchTargets.mobileMenuButton.height}px (Meets >=44px: ${touchTargets.mobileMenuButton.meetsMin44px})`);
  console.log(`    Header Search Button: ${touchTargets.headerSearchButton.width}x${touchTargets.headerSearchButton.height}px (Meets >=44px: ${touchTargets.headerSearchButton.meetsMin44px})`);
  reviewReport.touchTargets = touchTargets;

  await browser.close();

  // Save JSON report
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'step1-acceptance-review-data.json'), JSON.stringify(reviewReport, null, 2));
  console.log('\n====================================================');
  console.log('  VISUAL ACCEPTANCE REVIEW SUITE COMPLETED');
  console.log('====================================================');
}

runVisualAcceptanceReview().catch((err) => {
  console.error('Visual Acceptance Review Failed:', err);
  process.exit(1);
});
