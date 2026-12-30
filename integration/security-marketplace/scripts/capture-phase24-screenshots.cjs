const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

const screenshotDir = path.join(__dirname, '..', 'public', 'screenshots', 'phase-2-4');
if (!fs.existsSync(screenshotDir)) {
  fs.mkdirSync(screenshotDir, { recursive: true });
}

const artifactDir = 'C:\\\\Users\\\\HP\\\\.gemini\\\\antigravity\\\\brain\\\\7f683954-1724-40c8-9e58-1db0ee3ac6ee\\\\phase2_4_screenshots';
if (!fs.existsSync(artifactDir)) {
  fs.mkdirSync(artifactDir, { recursive: true });
}

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });

  // 1. Desktop 1440px
  {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 600));

    // Full page & above-the-fold
    const abovePath = path.join(screenshotDir, 'phase2_4-desktop-1440-above.png');
    const fullPath = path.join(screenshotDir, 'phase2_4-desktop-1440-full.png');
    await page.screenshot({ path: abovePath, fullPage: false });
    await page.screenshot({ path: fullPath, fullPage: true });

    // Dedicated Product Discovery Section screenshot
    const discoverySection = await page.$('#marketplace-trending-section');
    if (discoverySection) {
      const discoveryPath = path.join(screenshotDir, 'phase2_4-desktop-1440-discovery.png');
      await discoverySection.screenshot({ path: discoveryPath });
      fs.copyFileSync(discoveryPath, path.join(artifactDir, 'phase2_4-desktop-1440-discovery.png'));
    }

    fs.copyFileSync(abovePath, path.join(artifactDir, 'phase2_4-desktop-1440-above.png'));
    fs.copyFileSync(fullPath, path.join(artifactDir, 'phase2_4-desktop-1440-full.png'));
    console.log('Captured 1440px desktop screenshots.');
    await page.close();
  }

  // 2. Mobile 390px
  {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844 });
    await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 600));

    const abovePath = path.join(screenshotDir, 'phase2_4-mobile-390-above.png');
    const fullPath = path.join(screenshotDir, 'phase2_4-mobile-390-full.png');
    await page.screenshot({ path: abovePath, fullPage: false });
    await page.screenshot({ path: fullPath, fullPage: true });

    // Dedicated Mobile Discovery Section screenshot
    const discoverySection = await page.$('#marketplace-trending-section');
    if (discoverySection) {
      const discoveryPath = path.join(screenshotDir, 'phase2_4-mobile-390-discovery.png');
      await discoverySection.screenshot({ path: discoveryPath });
      fs.copyFileSync(discoveryPath, path.join(artifactDir, 'phase2_4-mobile-390-discovery.png'));
    }

    fs.copyFileSync(abovePath, path.join(artifactDir, 'phase2_4-mobile-390-above.png'));
    fs.copyFileSync(fullPath, path.join(artifactDir, 'phase2_4-mobile-390-full.png'));
    console.log('Captured 390px mobile screenshots.');
    await page.close();
  }

  await browser.close();
  console.log('All Phase 2.4 screenshots captured and saved to brain artifact directory!');
})();
