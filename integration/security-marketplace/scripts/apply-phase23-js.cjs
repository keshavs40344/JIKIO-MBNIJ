const fs = require('fs');

let js = fs.readFileSync('public/app.js', 'utf8');

// 1. Add initMarketplaceAdSlots to route '/'
const oldHomeRouteBlock = `  // 1. Homepage: /
  if (pathname === '/' || pathname === '') {
    activateView('view-home');
    document.title = 'ICM Madhubani — Ishani Collection Mithila | Handcrafted Luxury & Royal Bespoke Couture';
    await loadCategories();
    await loadAllProducts();
    initCampaignCarousel();`;

const newHomeRouteBlock = `  // 1. Homepage: /
  if (pathname === '/' || pathname === '') {
    activateView('view-home');
    document.title = 'ICM Madhubani — Ishani Collection Mithila | Handcrafted Luxury & Royal Bespoke Couture';
    await loadCategories();
    await loadAllProducts();
    initCampaignCarousel();
    initMarketplaceAdSlots();`;

if (js.includes(oldHomeRouteBlock)) {
  js = js.replace(oldHomeRouteBlock, newHomeRouteBlock);
  console.log('Added initMarketplaceAdSlots() to route / in public/app.js');
}

// 2. Add MARKETPLACE_AD_CONFIG and initMarketplaceAdSlots function
const adManagerCode = `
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

if (!js.includes('function initMarketplaceAdSlots()')) {
  const insertMarker = 'async function renderHomepageGuilds() {';
  const markerIdx = js.indexOf(insertMarker);
  if (markerIdx !== -1) {
    js = js.slice(0, markerIdx) + adManagerCode + '\n' + js.slice(markerIdx);
    console.log('Appended initMarketplaceAdSlots manager to public/app.js');
  }
}

fs.writeFileSync('public/app.js', js, 'utf8');
console.log('public/app.js update complete.');
