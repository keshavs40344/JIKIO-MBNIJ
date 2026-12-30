const fs = require('fs');

let js = fs.readFileSync('public/app.js', 'utf8');

// 1. Clean up debug logs in handleRoute
js = js.replace(
  `    console.log('[DEBUG] About to call renderHomepageNewArrivals');
    await renderHomepageNewArrivals();
    console.log('[DEBUG] Done calling renderHomepageNewArrivals');`,
  `    await renderHomepageNewArrivals();`
);
js = js.replace(`  console.log('[DEBUG] handleRoute called! Pathname:', pathname);\r\n`, '');
js = js.replace(`  console.log('[DEBUG] handleRoute called! Pathname:', pathname);\n`, '');

js = js.replace(`  console.log('[DEBUG] loadCategories start');\r\n`, '');
js = js.replace(`  console.log('[DEBUG] loadCategories start');\n`, '');
js = js.replace(`      console.log('[DEBUG] loadCategories done');\r\n`, '');
js = js.replace(`      console.log('[DEBUG] loadCategories done');\n`, '');
js = js.replace(`  console.log('[DEBUG] loadAllProducts start');\r\n`, '');
js = js.replace(`  console.log('[DEBUG] loadAllProducts start');\n`, '');
js = js.replace(`      console.log('[DEBUG] loadAllProducts done, count:', json.data.length);\r\n`, '');
js = js.replace(`      console.log('[DEBUG] loadAllProducts done, count:', json.data.length);\n`, '');

// 2. Add MARKETPLACE_AD_CONFIG and initMarketplaceAdSlots if missing
if (!js.includes('function initMarketplaceAdSlots()')) {
  const adCode = `
// ============================================================================
// MARKETPLACE ADVERTISING & EDITORIAL CAMPAIGN SLOTS MANAGER (PHASE 2.3)
// ============================================================================
const MARKETPLACE_AD_CONFIG = {
  'AD-HERO-01': {
    isActive: false, // Default: editorial mode (collapses sponsor badge, shows authentic collection)
    tag: 'Curated Partner',
  },
  'AD-BILLBOARD-02': {
    isActive: false,
    tag: 'Marketplace Feature',
  },
  'AD-CAT-SPONSOR-03': {
    isActive: false,
    tag: 'Featured Heritage Cluster',
  },
  'AD-SELLER-SPOTLIGHT-04': {
    isActive: false,
    tag: 'Verified Guild Spotlight',
  },
  'AD-SPONSORED-PROD-05': {
    isActive: false,
    tag: 'Curated Selection',
  },
  'AD-SEASONAL-06': {
    isActive: false,
    tag: 'Seasonal Atelier',
  },
  'AD-FOOTER-PROMO-07': {
    isActive: false,
    tag: 'Platform Guarantee',
  },
};

function initMarketplaceAdSlots() {
  try {
    Object.keys(MARKETPLACE_AD_CONFIG).forEach((slotId) => {
      const config = MARKETPLACE_AD_CONFIG[slotId];
      const tagEl = document.getElementById(slotId.toLowerCase().replace(/-/g, '_') + '_tag') ||
                    document.querySelector(\`[data-ad-slot="\${slotId}"]\`) ||
                    document.getElementById(slotId === 'AD-HERO-01' ? 'ad-hero-tag' :
                                           slotId === 'AD-BILLBOARD-02' ? 'ad-billboard-tag' : null);
      if (tagEl) {
        if (config && config.isActive) {
          tagEl.style.display = 'inline-flex';
          tagEl.textContent = config.tag;
        } else {
          // Graceful fallback: collapse sponsor pill, retaining pure editorial presentation
          tagEl.style.display = 'none';
        }
      }
    });
  } catch (e) {
    console.error('Error initializing marketplace ad slots:', e);
  }
}
`;

  const marker = '// ============================================================================\n// PHASE 2.4: PRODUCT DISCOVERY';
  const markerCRLF = '// ============================================================================\r\n// PHASE 2.4: PRODUCT DISCOVERY';
  if (js.includes(markerCRLF)) {
    js = js.replace(markerCRLF, adCode + '\r\n' + markerCRLF);
  } else if (js.includes(marker)) {
    js = js.replace(marker, adCode + '\n' + marker);
  }
}

fs.writeFileSync('public/app.js', js, 'utf8');
console.log('Cleaned and restored app.js');
