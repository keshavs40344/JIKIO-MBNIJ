const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');

const ARTIFACTS_DIR = 'C:/Users/HP/.gemini/antigravity/brain/7f683954-1724-40c8-9e58-1db0ee3ac6ee';

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'laptop-1280', width: 1280, height: 800 },
  { name: 'tablet-landscape-1024', width: 1024, height: 768 },
  { name: 'tablet-portrait-768', width: 768, height: 1024 },
  { name: 'mobile-large-430', width: 430, height: 932 },
  { name: 'mobile-standard-390', width: 390, height: 844 },
  { name: 'mobile-compact-360', width: 360, height: 800 },
];

async function runVerification() {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const results = {
    viewports: [],
    overflowAudit: [],
    features: {},
    screenshots: []
  };

  try {
    const page = await browser.newPage();

    // 1. Viewport & Overflow Audit + Screenshots
    for (const vp of VIEWPORTS) {
      await page.setViewport({ width: vp.width, height: vp.height });
      await page.goto('http://localhost:3000', { waitUntil: 'networkidle2' });
      await new Promise(r => setTimeout(r, 800));

      // Check overflow
      const overflowInfo = await page.evaluate(`(() => {
        const docW = document.documentElement.scrollWidth;
        const winW = window.innerWidth;
        const bodyW = document.body.scrollWidth;
        return {
          docScrollWidth: docW,
          bodyScrollWidth: bodyW,
          windowInnerWidth: winW,
          hasOverflow: docW > winW || bodyW > winW,
          overflowPx: Math.max(0, docW - winW, bodyW - winW)
        };
      })()`);

      results.overflowAudit.push({
        viewport: vp.name,
        width: vp.width,
        ...overflowInfo
      });

      // Above the fold screenshot
      const atfPath = path.join(ARTIFACTS_DIR, `redesign-atf-${vp.name}.png`);
      await page.screenshot({ path: atfPath, fullPage: false });
      results.screenshots.push(atfPath);

      // Scroll through page to trigger scroll reveals
      await page.evaluate(`(() => {
        window.scrollTo(0, document.body.scrollHeight / 2);
      })()`);
      await new Promise(r => setTimeout(r, 400));
      await page.evaluate(`(() => {
        window.scrollTo(0, document.body.scrollHeight);
      })()`);
      await new Promise(r => setTimeout(r, 500));

      // Full page screenshot
      const fullPath = path.join(ARTIFACTS_DIR, `redesign-full-${vp.name}.png`);
      await page.screenshot({ path: fullPath, fullPage: true });
      results.screenshots.push(fullPath);

      // Scroll back to top
      await page.evaluate(`(() => { window.scrollTo(0, 0); })()`);
      await new Promise(r => setTimeout(r, 200));
    }

    // 2. Interactive Feature: Hero Carousel Play / Pause
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto('http://localhost:3000', { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 500));

    const playPauseResult = await page.evaluate(`(() => {
      const btn = document.getElementById('carousel-play-pause-btn');
      if (!btn) return { exists: false };
      const initialLabel = btn.getAttribute('aria-label');
      btn.click();
      const pausedLabel = btn.getAttribute('aria-label');
      btn.click();
      const resumedLabel = btn.getAttribute('aria-label');
      return {
        exists: true,
        initialLabel,
        pausedLabel,
        resumedLabel
      };
    })()`);
    results.features.carouselPlayPause = playPauseResult;

    // 3. Interactive Feature: Quick View Modal
    const quickViewResult = await page.evaluate(`(() => {
      const quickBtns = document.querySelectorAll('.card-quick-view-btn');
      if (quickBtns.length === 0) return { exists: false, count: 0 };
      quickBtns[0].click();
      const modal = document.getElementById('quick-view-modal');
      const backdrop = document.getElementById('quick-view-backdrop');
      const title = document.getElementById('quick-view-title');
      const isVisible = modal && modal.style.display !== 'none';
      return {
        exists: true,
        count: quickBtns.length,
        modalVisible: isVisible,
        titleText: title ? title.textContent : null
      };
    })()`);
    results.features.quickView = quickViewResult;

    // Capture Quick View modal screenshot
    const qvScreenshotPath = path.join(ARTIFACTS_DIR, 'redesign-quick-view-modal.png');
    await page.screenshot({ path: qvScreenshotPath });
    results.screenshots.push(qvScreenshotPath);

    // Close Quick View
    await page.evaluate(`(() => {
      const closeBtn = document.querySelector('.quick-view-close-btn');
      if (closeBtn) closeBtn.click();
    })()`);
    await new Promise(r => setTimeout(r, 300));

    // 4. Interactive Feature: Back to Top Button
    const backToTopResult = await page.evaluate(`(() => {
      const btn = document.getElementById('back-to-top-btn');
      const initiallyHidden = btn ? !btn.classList.contains('visible') : false;
      window.scrollTo(0, 800);
      return new Promise(resolve => {
        setTimeout(() => {
          const visibleAfterScroll = btn ? btn.classList.contains('visible') : false;
          resolve({
            exists: !!btn,
            initiallyHidden,
            visibleAfterScroll
          });
        }, 200);
      });
    })()`);
    results.features.backToTop = backToTopResult;

    // Capture Back-to-Top visible screenshot
    const bttScreenshotPath = path.join(ARTIFACTS_DIR, 'redesign-back-to-top-visible.png');
    await page.screenshot({ path: bttScreenshotPath });
    results.screenshots.push(bttScreenshotPath);

    // 5. Interactive Feature: Recently Viewed
    // Visit product page, then go back to home, check recently viewed
    const recentlyViewedResult = await page.evaluate(`(async () => {
      // Check initial homepage state: recently viewed must be display: none
      const section = document.getElementById('recently-viewed-section');
      const initiallyHidden = section ? section.style.display === 'none' : true;

      // Track a product view
      trackRecentlyViewed('prod_mithila_saree_01');
      await renderRecentlyViewed();

      const visibleAfterTrack = section ? section.style.display === 'block' : false;
      const grid = document.getElementById('recently-viewed-grid');
      const cardCount = grid ? grid.querySelectorAll('.product-card').length : 0;

      return {
        initiallyHidden,
        visibleAfterTrack,
        cardCount
      };
    })()`);
    results.features.recentlyViewed = recentlyViewedResult;

    // Scroll to recently viewed section and screenshot
    await page.evaluate(`(() => {
      const section = document.getElementById('recently-viewed-section');
      if (section) section.scrollIntoView({ behavior: 'instant' });
    })()`);
    await new Promise(r => setTimeout(r, 400));

    const rvScreenshotPath = path.join(ARTIFACTS_DIR, 'redesign-recently-viewed-section.png');
    await page.screenshot({ path: rvScreenshotPath });
    results.screenshots.push(rvScreenshotPath);

    // 6. Interactive Feature: Wishlist Heart Animation
    const wishlistResult = await page.evaluate(`(() => {
      const firstCard = document.querySelector('.product-card');
      if (!firstCard) return { exists: false };
      const prodId = firstCard.getAttribute('data-product-id');
      const btn = firstCard.querySelector('.card-wishlist-btn');
      const wasActive = btn ? btn.classList.contains('active') : false;
      toggleWishlistItem(prodId);
      const nowActive = btn ? btn.classList.contains('active') : false;
      return {
        exists: true,
        prodId,
        wasActive,
        nowActive
      };
    })()`);
    results.features.wishlistAnimation = wishlistResult;

    console.log(JSON.stringify(results, null, 2));

  } catch (err) {
    console.error('Verification failed:', err);
  } finally {
    await browser.close();
  }
}

runVerification();
