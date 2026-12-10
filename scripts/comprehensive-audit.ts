import puppeteer from 'puppeteer';
import fs from 'fs';

const BASE_URL = 'http://localhost:3000';

async function runAudit() {
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });

  // 1. Audit all sections under #view-home
  const homeSections = await page.evaluate(() => {
    const main = document.querySelector('#view-home');
    if (!main) return [];
    const children = Array.from(main.children);
    return children.map((el, i) => {
      const id = el.id || '';
      const className = el.className || '';
      const tagName = el.tagName.toLowerCase();
      const heading = el.querySelector('h1, h2, h3, h4')?.textContent?.trim() || '';
      const textPreview = el.textContent?.trim().slice(0, 120) || '';
      const clientHeight = (el as HTMLElement).clientHeight;
      const childCount = el.children.length;
      return { index: i, id, className, tagName, heading, clientHeight, childCount, textPreview };
    });
  });

  // 2. Audit Header elements & computed heights on 1440 and 390
  const headerMetricsDesktop = await page.evaluate(() => {
    const announcement = document.querySelector('.announcement-strip') as HTMLElement;
    const header = document.querySelector('.site-header') as HTMLElement;
    const mainRow = document.querySelector('.header-main-row') as HTMLElement;
    const subbar = document.querySelector('.nav-subbar') as HTMLElement;
    const search = document.querySelector('.header-search-container') as HTMLElement;

    return {
      announcementHeight: announcement?.offsetHeight || 0,
      headerHeight: header?.offsetHeight || 0,
      mainRowHeight: mainRow?.offsetHeight || 0,
      subbarHeight: subbar?.offsetHeight || 0,
      searchWidth: search?.offsetWidth || 0,
      totalStickyHeight: (announcement?.offsetHeight || 0) + (header?.offsetHeight || 0),
    };
  });

  await page.setViewport({ width: 390, height: 844 });
  await page.reload({ waitUntil: 'networkidle2' });
  const headerMetricsMobile = await page.evaluate(() => {
    const announcement = document.querySelector('.announcement-strip') as HTMLElement;
    const header = document.querySelector('.site-header') as HTMLElement;
    const mainRow = document.querySelector('.header-main-row') as HTMLElement;
    const mobileSearch = document.querySelector('.header-mobile-search-row') as HTMLElement;
    const quickChips = document.querySelector('.mobile-quick-categories') as HTMLElement;

    return {
      announcementHeight: announcement?.offsetHeight || 0,
      headerHeight: header?.offsetHeight || 0,
      mainRowHeight: mainRow?.offsetHeight || 0,
      mobileSearchHeight: mobileSearch?.offsetHeight || 0,
      quickChipsHeight: quickChips?.offsetHeight || 0,
      totalTopStackHeight: (announcement?.offsetHeight || 0) + (header?.offsetHeight || 0) + (quickChips?.offsetHeight || 0),
    };
  });

  // 3. Test responsive overflows across all 7 requested viewports
  const viewports = [
    { name: 'mobile-360', width: 360, height: 800 },
    { name: 'mobile-390', width: 390, height: 844 },
    { name: 'mobile-430', width: 430, height: 932 },
    { name: 'tablet-768', width: 768, height: 1024 },
    { name: 'tablet-1024', width: 1024, height: 768 },
    { name: 'desktop-1280', width: 1280, height: 800 },
    { name: 'desktop-1440', width: 1440, height: 900 },
  ];

  const responsiveAudit = [];
  for (const vp of viewports) {
    await page.setViewport({ width: vp.width, height: vp.height });
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2' });
    const metrics = await page.evaluate(() => {
      const scrollW = document.documentElement.scrollWidth;
      const innerW = window.innerWidth;
      const overflow = scrollW > innerW ? scrollW - innerW : 0;
      return { scrollW, innerW, overflow };
    });
    responsiveAudit.push({ ...vp, ...metrics });
  }

  // 4. Inspect Mobile Drawer structure
  const drawerInfo = await page.evaluate(() => {
    const drawer = document.querySelector('#mobile-drawer');
    const links = Array.from(drawer?.querySelectorAll('a') || []).map((a) => ({
      text: a.textContent?.trim(),
      href: a.getAttribute('href'),
    }));
    return {
      exists: !!drawer,
      linkCount: links.length,
      links,
    };
  });

  // 5. Extract text claims & policies
  const textClaims = await page.evaluate(() => {
    const bodyText = document.body.innerText;
    const claims = [];
    if (bodyText.includes('Free Shipping')) claims.push('Free Shipping Above ₹2,999');
    if (bodyText.includes('7-Day') || bodyText.includes('Return')) claims.push('Returns policy mentioned');
    if (bodyText.includes('100% Certified') || bodyText.includes('Authentic')) claims.push('Authenticity claims mentioned');
    if (bodyText.includes('Reviews') || bodyText.includes('Rating')) claims.push('Reviews/Ratings mentioned');
    return { claims };
  });

  await browser.close();

  const result = {
    headerMetricsDesktop,
    headerMetricsMobile,
    homeSections,
    responsiveAudit,
    drawerInfo,
    textClaims,
  };

  fs.writeFileSync('audit-results.json', JSON.stringify(result, null, 2));
  console.log('AUDIT_DATA_DUMP_START');
  console.log(JSON.stringify(result, null, 2));
  console.log('AUDIT_DATA_DUMP_END');
}

runAudit().catch(err => {
  console.error('Audit failed:', err);
  process.exit(1);
});
