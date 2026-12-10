import puppeteer from 'puppeteer';
import path from 'path';
import fs from 'fs';

const BASE_URL = 'http://localhost:3000';
const ARTIFACT_DIR = 'C:\\Users\\HP\\.gemini\\antigravity\\brain\\7f683954-1724-40c8-9e58-1db0ee3ac6ee';

const VIEWPORTS = [
  { name: 'desktop-1440', label: 'Desktop 1440 × 900', width: 1440, height: 900 },
  { name: 'laptop-1280', label: 'Laptop 1280 × 800', width: 1280, height: 800 },
  { name: 'tablet-landscape-1024', label: 'Tablet Landscape 1024 × 768', width: 1024, height: 768 },
  { name: 'tablet-portrait-768', label: 'Tablet Portrait 768 × 1024', width: 768, height: 1024 },
  { name: 'mobile-430', label: 'Mobile 430 × 932 (iPhone Pro Max)', width: 430, height: 932 },
  { name: 'mobile-390', label: 'Mobile 390 × 844 (iPhone standard)', width: 390, height: 844 },
  { name: 'mobile-360', label: 'Mobile 360 × 800 (Android compact)', width: 360, height: 800 },
];

async function verifyPhase2Hierarchy() {
  console.log('====================================================');
  console.log('  STARTING PHASE 2 SHOPPING HIERARCHY VERIFICATION');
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

  const results: any = {
    viewports: {},
    hierarchyOrder: [],
    atelierMetrics: {},
    overflows: {},
    passed: true,
  };

  // 1. First test 1440 desktop for hierarchy inspection & atelier metrics
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 600));

  const pageData = await page.evaluate(() => {
    // Check hierarchy sections in order
    const homeView = document.getElementById('view-home');
    const childSections = homeView ? Array.from(homeView.children).map((el: any) => ({
      tag: el.tagName.toLowerCase(),
      id: el.id || '',
      className: el.className || '',
    })) : [];

    // Check Kids in navigation
    const kidsNavLink = Array.from(document.querySelectorAll('.nav-link')).find((el: any) => el.textContent.trim().includes('KIDS'));

    // Check audience cards
    const audienceCards = Array.from(document.querySelectorAll('.audience-department-card')).map((el: any) => ({
      href: el.getAttribute('href'),
      title: el.querySelector('.audience-card-title')?.textContent?.trim(),
      badge: el.querySelector('.audience-badge')?.textContent?.trim(),
    }));

    // Check wedding grid items
    const weddingItems = document.querySelectorAll('#homepage-wedding-grid .product-card');

    // Check duplicate sections presence
    const duplicateContainer = document.getElementById('homepage-dynamic-category-sections');

    // Check atelier measurements
    const atelier = document.getElementById('virtual-atelier');
    const atelierHeight = atelier ? atelier.offsetHeight : 0;
    const atelierImg = document.getElementById('atelier-scene-img') as HTMLImageElement;
    const tabs = Array.from(document.querySelectorAll('.atelier-tab-btn')).map((t: any) => t.textContent.trim());

    return {
      childSections,
      hasKidsNav: !!kidsNavLink,
      kidsHref: kidsNavLink ? (kidsNavLink as any).getAttribute('href') : null,
      audienceCards,
      weddingItemCount: weddingItems.length,
      hasDuplicateSection: !!duplicateContainer,
      atelierHeight,
      atelierImgSrc: atelierImg ? atelierImg.src : null,
      atelierTabs: tabs,
      totalPageHeight: document.documentElement.scrollHeight,
    };
  });

  console.log('Hierarchy Inspection Results:');
  console.log('  Child sections in #view-home:');
  pageData.childSections.forEach((s: any, idx: number) => {
    console.log(`    ${idx + 1}. <${s.tag} id="${s.id}" class="${s.className.split(' ')[0]}">`);
  });

  console.log(`\n  Desktop Navigation KIDS link: ${pageData.hasKidsNav ? 'FOUND (' + pageData.kidsHref + ')' : 'MISSING'}`);
  console.log('  Audience Cards:');
  pageData.audienceCards.forEach((c: any) => {
    console.log(`    - ${c.title} -> ${c.href} (${c.badge})`);
  });
  console.log(`  Wedding Edit Product Cards: ${pageData.weddingItemCount}`);
  console.log(`  Duplicate Category Sections in DOM: ${pageData.hasDuplicateSection ? 'FOUND (FAIL)' : 'REMOVED (PASS)'}`);
  console.log(`  Virtual Atelier Height: ${pageData.atelierHeight}px (was previously 2,537px)`);
  console.log(`  Virtual Atelier Scene Image: ${pageData.atelierImgSrc}`);
  console.log(`  Virtual Atelier Tabs: ${pageData.atelierTabs.join(', ')}`);
  console.log(`  Total Homepage Height: ${pageData.totalPageHeight}px`);

  results.pageData = pageData;

  // 2. Test interactive tab switching on the Virtual Atelier
  console.log('\nTesting Virtual Atelier Tab Switching...');
  await page.click('#atelier-tab-varanasi');
  await new Promise((r) => setTimeout(r, 200));
  const varanasiState = await page.evaluate(() => {
    return {
      title: document.getElementById('drawer-feature-title')?.textContent?.trim(),
      origin: document.getElementById('drawer-meta-origin')?.textContent?.trim(),
      imgSrc: (document.getElementById('atelier-scene-img') as HTMLImageElement)?.src,
    };
  });
  console.log(`  Clicked Varanasi -> Title: "${varanasiState.title}", Origin: "${varanasiState.origin}"`);

  await page.click('#atelier-tab-jaipur');
  await new Promise((r) => setTimeout(r, 200));
  const jaipurState = await page.evaluate(() => {
    return {
      title: document.getElementById('drawer-feature-title')?.textContent?.trim(),
      origin: document.getElementById('drawer-meta-origin')?.textContent?.trim(),
      imgSrc: (document.getElementById('atelier-scene-img') as HTMLImageElement)?.src,
    };
  });
  console.log(`  Clicked Jaipur -> Title: "${jaipurState.title}", Origin: "${jaipurState.origin}"`);

  await page.click('#atelier-tab-mithila');
  await new Promise((r) => setTimeout(r, 200));

  // 3. Capture Screenshots and check overflow across all 7 viewports
  console.log('\nChecking all 7 Viewports for 0px Overflow and Capturing Screenshots...');
  for (const vp of VIEWPORTS) {
    await page.setViewport({ width: vp.width, height: vp.height });
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 400));

    // Capture Above The Fold
    const atfPath = path.join(ARTIFACT_DIR, `phase2-atf-${vp.name}.png`);
    await page.screenshot({ path: atfPath, fullPage: false });

    // Capture Full Page
    const fullPath = path.join(ARTIFACT_DIR, `phase2-full-${vp.name}.png`);
    await page.screenshot({ path: fullPath, fullPage: true });

    const overflowCheck = await page.evaluate(() => {
      const scrollW = document.documentElement.scrollWidth;
      const innerW = window.innerWidth;
      const badList: any[] = [];
      document.querySelectorAll('*').forEach((el: Element) => {
        const r = el.getBoundingClientRect();
        if (r.right > innerW + 1) {
          badList.push({
            tag: el.tagName,
            id: el.id,
            cls: typeof el.className === 'string' ? el.className.split(' ')[0] : '',
            right: Math.round(r.right),
            width: Math.round(r.width),
          });
        }
      });
      return {
        scrollW,
        innerW,
        overflowPx: Math.max(0, scrollW - innerW),
        hasOverflow: scrollW > innerW,
        badCount: badList.length,
        topBad: badList.slice(0, 5),
      };
    });

    results.viewports[vp.name] = {
      label: vp.label,
      width: vp.width,
      height: vp.height,
      scrollWidth: overflowCheck.scrollW,
      innerWidth: overflowCheck.innerW,
      overflowPx: overflowCheck.overflowPx,
      hasOverflow: overflowCheck.hasOverflow,
      atfFile: `phase2-atf-${vp.name}.png`,
      fullFile: `phase2-full-${vp.name}.png`,
    };

    console.log(`  [${vp.name}] ${vp.width}x${vp.height} -> scrollWidth: ${overflowCheck.scrollW}px, innerWidth: ${overflowCheck.innerW}px | Overflow: ${overflowCheck.overflowPx}px ${overflowCheck.hasOverflow ? 'FAIL ❌' : 'PASS ✅'}`);
    if (overflowCheck.hasOverflow) {
      console.log('    Bad elements:', overflowCheck.topBad);
      results.passed = false;
    }
  }

  // 4. Capture dedicated section screenshots for the artifact
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 400));

  const audienceElem = await page.$('#audience-entry-section');
  if (audienceElem) {
    await audienceElem.screenshot({ path: path.join(ARTIFACT_DIR, 'phase2-section-audience-1440.png') });
  }

  const weddingElem = await page.$('#wedding-festive-section');
  if (weddingElem) {
    await weddingElem.screenshot({ path: path.join(ARTIFACT_DIR, 'phase2-section-wedding-1440.png') });
  }

  const atelierElem = await page.$('#virtual-atelier');
  if (atelierElem) {
    await atelierElem.screenshot({ path: path.join(ARTIFACT_DIR, 'phase2-section-atelier-1440.png') });
  }

  // Save verification JSON
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase2-verification-data.json'), JSON.stringify(results, null, 2));

  await browser.close();
  console.log('\n====================================================');
  console.log(`  VERIFICATION COMPLETE: ${results.passed ? 'ALL PASSED ✅' : 'FAILURES DETECTED ❌'}`);
  console.log('====================================================');
}

verifyPhase2Hierarchy().catch(console.error);
