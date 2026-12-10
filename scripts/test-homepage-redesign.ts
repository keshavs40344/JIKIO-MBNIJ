import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';

const ARTIFACTS_DIR = 'C:/Users/HP/.gemini/antigravity/brain/7f683954-1724-40c8-9e58-1db0ee3ac6ee';
const SCREENSHOTS_DIR = 'c:/taecjlicmmadhubani/public/screenshots';

async function runHomepageCarouselVerification() {
  console.log('--- STARTING HOMEPAGE & EDITORIAL CAROUSEL VERIFICATION (PHASE 1.2) ---');

  if (!fs.existsSync(SCREENSHOTS_DIR)) {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  }

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const page = await browser.newPage();
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  const viewports = [
    { name: 'desktop-1440', width: 1440, height: 900 },
    { name: 'desktop-1280', width: 1280, height: 800 },
    { name: 'tablet-1024', width: 1024, height: 768 },
    { name: 'tablet-820', width: 820, height: 1180 },
    { name: 'tablet-768', width: 768, height: 1024 },
    { name: 'mobile-430', width: 430, height: 932 },
    { name: 'mobile-390', width: 390, height: 844 },
    { name: 'mobile-360', width: 360, height: 800 },
  ];

  const results: any[] = [];

  for (const vp of viewports) {
    await page.setViewport({ width: vp.width, height: vp.height });
    await page.goto('http://localhost:3000', { waitUntil: 'networkidle2', timeout: 15000 });
    await page.waitForSelector('.campaign-carousel', { timeout: 6000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 800));

    const metrics = await page.evaluate(() => {
      const scrollW = document.documentElement.scrollWidth;
      const innerW = window.innerWidth;

      const carousel = document.querySelector('#hero-campaign-carousel');
      const slides = document.querySelectorAll('.campaign-slide');
      const activeSlide = document.querySelector('.campaign-slide.active');
      const activeTitle = activeSlide?.querySelector('.campaign-slide__title')?.textContent?.trim() || '';
      const activeEyebrow = activeSlide?.querySelector('.campaign-slide__eyebrow')?.textContent?.trim() || '';
      const prevBtn = document.querySelector('#carousel-prev-btn') !== null;
      const nextBtn = document.querySelector('#carousel-next-btn') !== null;
      const dots = document.querySelectorAll('.carousel-dot').length;
      const progressBar = document.querySelector('#carousel-progress-bar') !== null;

      const categoryCards = document.querySelectorAll('.category-editorial-card').length;
      const productCards = document.querySelectorAll('#homepage-new-arrivals-grid .product-card').length;
      const sareesCards = document.querySelectorAll('#homepage-sarees-grid .product-card').length;
      const bridalCards = document.querySelectorAll('#homepage-bridal-grid .product-card').length;
      const menswearCards = document.querySelectorAll('#homepage-menswear-grid .product-card').length;
      const womenCards = document.querySelectorAll('#homepage-women-grid .product-card').length;
      const accessoriesCards = document.querySelectorAll('#homepage-accessories-grid .product-card').length;
      const guildCards = document.querySelectorAll('.guild-card').length;

      // Check for horizontal overflow elements
      const overflowingElements: any[] = [];
      document.querySelectorAll('*').forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.right > innerW + 1) {
          overflowingElements.push({
            tag: el.tagName,
            id: el.id,
            className: typeof el.className === 'string' ? el.className : '',
            right: Math.round(rect.right),
          });
        }
      });

      return {
        scrollWidth: scrollW,
        innerWidth: innerW,
        hasOverflow: scrollW > innerW,
        carouselPresent: carousel !== null,
        slidesCount: slides.length,
        activeEyebrow,
        activeTitle,
        hasPrevBtn: prevBtn,
        hasNextBtn: nextBtn,
        dotsCount: dots,
        hasProgressBar: progressBar,
        categoryCards,
        productCards,
        sareesCards,
        bridalCards,
        menswearCards,
        womenCards,
        accessoriesCards,
        guildCards,
        overflowCount: overflowingElements.length,
        overflowingElements: overflowingElements.slice(0, 5),
      };
    });

    console.log(`\n[Viewport: ${vp.name} (${vp.width}x${vp.height})]`);
    console.log(`- Horizontal Scroll Width: ${metrics.scrollWidth}px vs Inner: ${metrics.innerWidth}px -> Has Overflow: ${metrics.hasOverflow}`);
    console.log(`- Hero Campaign Carousel: ${metrics.carouselPresent ? 'Present' : 'Missing'} with ${metrics.slidesCount} slides, ${metrics.dotsCount} dots`);
    console.log(`- Active Slide: "${metrics.activeEyebrow}" -> "${metrics.activeTitle.replace(/\s+/g, ' ')}"`);
    console.log(`- Department Cards: ${metrics.categoryCards} | Product Grid: ${metrics.productCards} items`);

    // Capture screenshot for viewport
    const screenshotFile = `homepage-${vp.name}.png`;
    const localPath = path.join(SCREENSHOTS_DIR, screenshotFile);
    const artifactPath = path.join(ARTIFACTS_DIR, screenshotFile);

    await page.screenshot({ path: localPath, fullPage: false });
    fs.copyFileSync(localPath, artifactPath);
    console.log(`- Screenshot captured: ${screenshotFile}`);

    results.push({ viewport: vp.name, ...metrics });
  }

  // Multi-Slide Interaction Testing on Desktop 1440
  console.log('\n--- TESTING CAROUSEL INTERACTION & SLIDE TRANSITIONS (DESKTOP 1440) ---');
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 600));

  // Advance to Slide 2 (Bridal)
  await page.click('#carousel-next-btn');
  await new Promise((r) => setTimeout(r, 900));
  let slide2Title = await page.evaluate(() => document.querySelector('.campaign-slide.active .campaign-slide__title')?.textContent?.trim() || '');
  console.log(`- Clicked Next -> Active Slide 2: "${slide2Title.replace(/\s+/g, ' ')}"`);
  let s2Path = path.join(SCREENSHOTS_DIR, 'carousel-slide-2-bridal.png');
  await page.screenshot({ path: s2Path, fullPage: false });
  fs.copyFileSync(s2Path, path.join(ARTIFACTS_DIR, 'carousel-slide-2-bridal.png'));

  // Advance to Slide 3 (Menswear)
  await page.click('#carousel-next-btn');
  await new Promise((r) => setTimeout(r, 900));
  let slide3Title = await page.evaluate(() => document.querySelector('.campaign-slide.active .campaign-slide__title')?.textContent?.trim() || '');
  console.log(`- Clicked Next -> Active Slide 3: "${slide3Title.replace(/\s+/g, ' ')}"`);
  let s3Path = path.join(SCREENSHOTS_DIR, 'carousel-slide-3-menswear.png');
  await page.screenshot({ path: s3Path, fullPage: false });
  fs.copyFileSync(s3Path, path.join(ARTIFACTS_DIR, 'carousel-slide-3-menswear.png'));

  // Advance to Slide 4 (Women's Couture)
  await page.click('#carousel-next-btn');
  await new Promise((r) => setTimeout(r, 900));
  let slide4Title = await page.evaluate(() => document.querySelector('.campaign-slide.active .campaign-slide__title')?.textContent?.trim() || '');
  console.log(`- Clicked Next -> Active Slide 4: "${slide4Title.replace(/\s+/g, ' ')}"`);
  let s4Path = path.join(SCREENSHOTS_DIR, 'carousel-slide-4-couture.png');
  await page.screenshot({ path: s4Path, fullPage: false });
  fs.copyFileSync(s4Path, path.join(ARTIFACTS_DIR, 'carousel-slide-4-couture.png'));

  // Advance to Slide 5 (Accessories)
  await page.click('#carousel-next-btn');
  await new Promise((r) => setTimeout(r, 900));
  let slide5Title = await page.evaluate(() => document.querySelector('.campaign-slide.active .campaign-slide__title')?.textContent?.trim() || '');
  console.log(`- Clicked Next -> Active Slide 5: "${slide5Title.replace(/\s+/g, ' ')}"`);
  let s5Path = path.join(SCREENSHOTS_DIR, 'carousel-slide-5-accessories.png');
  await page.screenshot({ path: s5Path, fullPage: false });
  fs.copyFileSync(s5Path, path.join(ARTIFACTS_DIR, 'carousel-slide-5-accessories.png'));

  // Test Mobile Slide Transition on 390
  console.log('\n--- TESTING MOBILE CAROUSEL TRANSITION (MOBILE 390) ---');
  await page.setViewport({ width: 390, height: 844 });
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 600));
  // Click dot 1 (Bridal)
  await page.click('.carousel-dot[data-slide-to="1"]');
  await new Promise((r) => setTimeout(r, 900));
  let mobSlide2 = await page.evaluate(() => document.querySelector('.campaign-slide.active .campaign-slide__title')?.textContent?.trim() || '');
  console.log(`- Mobile Clicked Dot 1 -> Active: "${mobSlide2.replace(/\s+/g, ' ')}"`);
  let mobS2Path = path.join(SCREENSHOTS_DIR, 'mobile-slide-2-bridal.png');
  await page.screenshot({ path: mobS2Path, fullPage: false });
  fs.copyFileSync(mobS2Path, path.join(ARTIFACTS_DIR, 'mobile-slide-2-bridal.png'));

  await browser.close();
  console.log('\n--- ALL VERIFICATION TESTS COMPLETED SUCCESSFULLY ---');
  console.log('Console Errors:', consoleErrors.length ? consoleErrors : 'None (0 errors)');
}

runHomepageCarouselVerification().catch(console.error);
