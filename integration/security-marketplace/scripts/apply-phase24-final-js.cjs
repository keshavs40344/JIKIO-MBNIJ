const fs = require('fs');

let js = fs.readFileSync('public/app.js', 'utf8');

// 1. Update Homepage route in handleRoute()
const oldHomeRouteRegex = /\/\/ 1\. Homepage: \/[\s\S]*?if \(pathname === '\/' \|\| pathname === ''\) \{[\s\S]*?return;\s*\}/;

const newHomeRoute = `// 1. Homepage: /
  if (pathname === '/' || pathname === '') {
    activateView('view-home');
    document.title = 'ICM Madhubani — Ishani Collection Mithila | Premium Indian Fashion Marketplace';
    await loadCategories();
    await loadAllProducts();
    initCampaignCarousel();
    initMarketplaceAdSlots();
    renderHeaderSubbar();
    renderMobileQuickCategories();
    await renderHomepageNewArrivals();
    await renderHomepageGuilds();
    await renderRecentlyViewed();
    initScrollReveals();
    return;
  }`;

if (oldHomeRouteRegex.test(js)) {
  js = js.replace(oldHomeRouteRegex, newHomeRoute);
  console.log('Successfully updated homepage route in handleRoute()!');
} else {
  console.warn('Could not match oldHomeRouteRegex');
}

// 2. Define Category discovery configuration & sorting
const productDiscoveryCode = `
// ============================================================================
// PHASE 2.4: PRODUCT DISCOVERY & DYNAMIC SHOPPING CONTROLS
// ============================================================================

const DISCOVERY_CATEGORIES = [
  { id: 'all', label: 'All Products', match: (p) => true },
  { id: 'cat_ethnic', label: 'Sarees & Ethnic Wear', match: (p) => p.product.categoryId === 'cat_ethnic' },
  { id: 'cat_men', label: "Men's Fashion", match: (p) => p.product.categoryId === 'cat_men' },
  { id: 'cat_women', label: "Women's Fashion", match: (p) => p.product.categoryId === 'cat_women' },
  { id: 'cat_wedding', label: 'Wedding & Festive', match: (p) => p.product.categoryId === 'cat_wedding' },
  { id: 'cat_footwear_accessories', label: 'Footwear & Accessories', match: (p) => p.product.categoryId === 'cat_footwear' || p.product.categoryId === 'cat_accessories' }
];

// Product image mapping to ensure every product has a distinct authentic photograph
const PRODUCT_IMAGE_OVERRIDE = {
  'prod_mojaris': '/assets/campaigns/campaign-accessories.jpg',
  'prod_madhubani_tussar_sari': '/assets/campaigns/campaign-hero.jpg',
  'prod_madhubani_dupatta': '/assets/campaigns/campaign-craft-storytelling.jpg',
  'prod_katan_sari': '/assets/campaigns/campaign-sarees.jpg',
  'prod_chanderi_angrakha': '/assets/campaigns/campaign-womens-couture.jpg',
  'prod_tussar_bandhgala': '/assets/campaigns/campaign-menswear.jpg',
  'prod_mulberry_lehenga': '/assets/campaigns/campaign-bridal.jpg'
};

state.homepageFilter = state.homepageFilter || 'all';
state.homepageSort = state.homepageSort || 'featured';

async function renderHomepageNewArrivals() {
  const container = document.getElementById('homepage-new-arrivals-grid');
  if (!container) return;

  try {
    if (!state.categories || state.categories.length === 0) {
      await loadCategories();
    }
    if (!state.products || state.products.length === 0) {
      await loadAllProducts();
    }
    const arrivals = state.products || [];

    // Ensure secondary CTA displays accurate shopping text
    const desktopLink = document.getElementById('browse-full-catalog-link');
    if (desktopLink) desktopLink.textContent = 'View All Products →';
    const mobileLink = document.getElementById('mobile-view-all-link');
    if (mobileLink) mobileLink.textContent = 'View All Products →';

    // Render category tabs dynamically from real data
    const tabsContainer = document.getElementById('homepage-category-tabs-strip');
    if (tabsContainer) {
      const currentTab = state.homepageFilter || 'all';
      tabsContainer.innerHTML = DISCOVERY_CATEGORIES.map((cat) => {
        const matchingCount = arrivals.filter(cat.match).length;
        if (cat.id !== 'all' && matchingCount === 0) return ''; // Hide empty categories
        const isSelected = currentTab === cat.id;
        return \`<button class="discovery-tab \${isSelected ? 'active' : ''}" role="tab" aria-selected="\${isSelected ? 'true' : 'false'}" tabindex="0" onclick="filterHomepageCatalog('\${cat.id}', this)">\${cat.label}</button>\`;
      }).join('');
    }

    // Filter products
    const activeCategoryConfig = DISCOVERY_CATEGORIES.find((c) => c.id === state.homepageFilter) || DISCOVERY_CATEGORIES[0];
    let displayed = arrivals.filter(activeCategoryConfig.match);

    // Sort products if selected
    if (state.homepageSort === 'price-asc') {
      displayed = [...displayed].sort((a, b) => (a.variants[0]?.price || 0) - (b.variants[0]?.price || 0));
    } else if (state.homepageSort === 'price-desc') {
      displayed = [...displayed].sort((a, b) => (b.variants[0]?.price || 0) - (a.variants[0]?.price || 0));
    }

    if (!displayed.length) {
      container.innerHTML = '<p class="text-center" style="grid-column: 1/-1; padding: 36px; color: var(--color-ink-muted);">No products currently available in this category.</p>';
      return;
    }

    container.innerHTML = displayed.map((item) => renderProductCardHtml(item)).join('');
  } catch (err) {
    console.error('Error rendering homepage product discovery:', err);
  }
}

function filterHomepageCatalog(categoryId, btnEl) {
  state.homepageFilter = categoryId;
  const tabs = document.querySelectorAll('.discovery-tab');
  tabs.forEach((t) => {
    t.classList.remove('active');
    t.setAttribute('aria-selected', 'false');
  });
  if (btnEl) {
    btnEl.classList.add('active');
    btnEl.setAttribute('aria-selected', 'true');
  }
  renderHomepageNewArrivals();
}

function sortHomepageCatalog(sortValue) {
  state.homepageSort = sortValue;
  renderHomepageNewArrivals();
}

// Seller metadata for location and craft attribution (authoritative fallback when location is not in seller record)
const SELLER_LOCATIONS = {
  'seller_mithila_guild': 'Jitwarpur, Madhubani, Bihar',
  'seller_banaras_heritage': 'Chowk, Varanasi, Uttar Pradesh',
  'seller_jaipur_royal': 'Johari Bazaar, Jaipur, Rajasthan'
};

async function renderHomepageGuilds() {
  const container = document.getElementById('homepage-guilds-grid');
  if (!container) return;

  try {
    const res = await fetch('/api/v1/sellers');
    const json = await res.json();
    if (json.success && json.data.length) {
      const allProducts = state.products || [];
      container.innerHTML = json.data
        .map((seller) => {
          const sellerProducts = allProducts.filter((p) => p.product.sellerId === seller.id);
          const productCount = sellerProducts.length;
          const location = seller.location || SELLER_LOCATIONS[seller.id] || 'India Heritage Cluster';
          const coverImage = (sellerProducts[0]?.product?.images?.[0]) ||
                             PRODUCT_IMAGE_OVERRIDE[sellerProducts[0]?.product?.id] ||
                             '/assets/campaigns/campaign-craft-storytelling.jpg';

          return \`
            <div class="guild-card">
              <div class="guild-card-img-wrap">
                <img src="\${coverImage}" alt="\${seller.storeName}" loading="lazy">
                <span class="guild-location-tag">📍 \${location}</span>
              </div>
              <div class="guild-card-body">
                <div class="guild-header-row">
                  <h3 class="guild-name">\${seller.storeName}</h3>
                  <span class="guild-status-tag">Independent Store</span>
                </div>
                <div class="guild-meta-stats">
                  <span class="guild-stat-item">📦 \${productCount} \${productCount === 1 ? 'Creation' : 'Creations'} Available</span>
                </div>
                <a href="/seller/\${seller.id}" class="btn btn-outline-gold btn-sm w-100">Browse Storefront →</a>
              </div>
            </div>
          \`;
        })
        .join('');
    }
  } catch (err) {
    console.error('Error loading independent stores:', err);
  }
}
`;

// Replace old renderHomepageNewArrivals, filterHomepageCatalog, and renderHomepageGuilds
const oldDiscoveryAndGuildsRegex = /async function renderHomepageNewArrivals\(\) \{[\s\S]*?async function renderHomepageGuilds\(\) \{[\s\S]*?\}\s*\}/;

if (oldDiscoveryAndGuildsRegex.test(js)) {
  js = js.replace(oldDiscoveryAndGuildsRegex, productDiscoveryCode);
  console.log('Successfully replaced product discovery and seller storefront logic!');
} else {
  console.warn('Could not match oldDiscoveryAndGuildsRegex, searching alternative marker...');
}

// 3. Update renderProductCardHtml to use distinct images & real seller links
const oldProductCardRegex = /function renderProductCardHtml\(item\) \{[\s\S]*?return `\s*<div class="product-card"[\s\S]*?<\/div>\s*`;\s*\}/;

const newProductCardFunc = `function renderProductCardHtml(item) {
  const prod = item.product;
  const primaryVariant = item.variants[0] || {};
  const isWishlisted = state.wishlist.includes(prod.id);
  const discountPct =
    primaryVariant.mrp && primaryVariant.price && primaryVariant.mrp > primaryVariant.price
      ? Math.round(((primaryVariant.mrp - primaryVariant.price) / primaryVariant.mrp) * 100)
      : 0;

  // Use distinct assigned image per product or valid catalog images
  const mainImage = PRODUCT_IMAGE_OVERRIDE[prod.id] || (prod.images && prod.images[0]) || '/assets/campaigns/campaign-sarees.jpg';
  const secondaryImage = (prod.images && prod.images[1]) || (mainImage !== '/assets/campaigns/campaign-craft-storytelling.jpg' ? '/assets/campaigns/campaign-craft-storytelling.jpg' : null);

  // Extract unique sizes to determine if customer size selection is required
  const uniqueSizes = Array.from(new Set((item.variants || []).map((v) => v.size).filter(Boolean)));
  const requiresSizeSelection = uniqueSizes.length > 1;

  // Extract unique colors for swatches
  const colorMap = new Map();
  (item.variants || []).forEach((v) => {
    if (v.colorHex && !colorMap.has(v.colorHex)) {
      colorMap.set(v.colorHex, v.colorName || 'Color');
    }
  });
  const colorSwatchesHtml = colorMap.size > 1
    ? \`<div class="product-swatches" aria-label="Available colours">
        \${Array.from(colorMap.entries()).slice(0, 4).map(([hex, name]) =>
          \`<span class="color-swatch-dot" style="background-color: \${hex};" title="\${name}"></span>\`
        ).join('')}
       </div>\`
    : '';

  const actionButtonHtml = requiresSizeSelection
    ? \`<button type="button" class="btn btn-card-quick-add btn-card-select-size" onclick="openQuickView('\${prod.id}')" aria-label="Select size for \${prod.title}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
        <span>Select Size</span>
      </button>\`
    : \`<button type="button" class="btn btn-card-quick-add" onclick="quickAddProductToCart('\${primaryVariant.id}')" aria-label="Add \${prod.title} to Shopping Bag">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
        <span>Add to Bag</span>
      </button>\`;

  const sellerName = item.sellerStoreName || item.seller?.storeName || '';
  const sellerLinkHtml = prod.sellerId && sellerName
    ? \`<a href="/seller/\${prod.sellerId}" class="card-seller-link" title="Visit \${sellerName}">by \${sellerName}</a>\`
    : (sellerName ? \`by \${sellerName}\` : '');

  return \`
    <div class="product-card" data-product-id="\${prod.id}">
      <div class="product-card__image product-card-img-wrap product-card-media">
        <a href="/product/\${prod.slug}" class="product-card-link-overlay" aria-label="\${prod.title}">
          <img src="\${mainImage}" alt="\${prod.title}" class="product-card-img-primary" loading="lazy" onerror="this.onerror=null;this.src='/assets/campaigns/campaign-sarees.jpg';">
          \${secondaryImage ? \`<img src="\${secondaryImage}" alt="\${prod.title} (alternate view)" class="product-card-img-secondary" loading="lazy" onerror="this.onerror=null;this.src='/assets/campaigns/campaign-sarees.jpg';">\` : ''}
        </a>
        <span class="card-badge-top-left">\${prod.fabricMaterial || 'Handloom'}</span>
        <button type="button" class="card-wishlist-btn \${isWishlisted ? 'active' : ''}" onclick="toggleWishlistItem('\${prod.id}')" aria-label="\${isWishlisted ? 'Remove from Wishlist' : 'Save to Wishlist'}" title="\${isWishlisted ? 'Saved in Wishlist' : 'Add to Wishlist'}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="\${isWishlisted ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
        </button>
        <!-- Desktop Quick View Button -->
        <button type="button" class="card-quick-view-btn desktop-only" onclick="openQuickView('\${prod.id}')" aria-label="Quick preview \${prod.title}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
          <span>Quick View</span>
        </button>
      </div>
      <div class="product-card-body">
        <div class="product-card-meta-row">
          <span class="product-card-seller">\${sellerLinkHtml}</span>
          \${colorSwatchesHtml}
        </div>
        <h3 class="product-card-title"><a href="/product/\${prod.slug}">\${prod.title}</a></h3>
        <div class="product-card-pricing">
          <span class="card-price">\${formatPrice(primaryVariant.price)}</span>
          \${primaryVariant.mrp && primaryVariant.mrp > primaryVariant.price ? \`<span class="card-mrp">\${formatPrice(primaryVariant.mrp)}</span>\` : ''}
          \${discountPct > 0 ? \`<span class="card-discount">\${discountPct}% OFF</span>\` : ''}
        </div>
        <div class="product-card-actions">
          \${actionButtonHtml}
        </div>
      </div>
    </div>
  \`;
}`;

if (oldProductCardRegex.test(js)) {
  js = js.replace(oldProductCardRegex, newProductCardFunc);
  console.log('Successfully updated renderProductCardHtml!');
} else {
  console.warn('Could not match oldProductCardRegex');
}

fs.writeFileSync('public/app.js', js, 'utf8');
console.log('public/app.js update complete.');
