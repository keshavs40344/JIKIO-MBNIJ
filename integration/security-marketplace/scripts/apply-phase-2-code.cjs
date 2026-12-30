const fs = require('fs');
const path = require('path');

// 1. Update public/app.js
const appJsPath = path.resolve('public', 'app.js');
let appJs = fs.readFileSync(appJsPath, 'utf8');

// Update renderCategoryPillars to support #curated-collections-grid and filter to active 6 categories
const oldRenderCategoryPillars = `function renderCategoryPillars() {
  const container = document.getElementById('category-pillars-container');
  if (!container) return;

  const activeCategories = (state.categories || []).filter(
    (c) => c.isActive !== false && c.showOnHomepage !== false
  );

  container.innerHTML = activeCategories
    .map((cat) => {
      const img = cat.image || '/assets/campaigns/campaign-accessories.jpg';
      const subtitle = cat.subtitle || 'Artisanal Collection';
      const countNote = cat.productCount !== undefined ? \` • \${cat.productCount} Handcrafted Items\` : '';
      return \`
      <a href="/category/\${cat.id}" class="category-editorial-card">
        <div class="category-card-media">
          <img src="\${img}" alt="\${cat.name}" loading="lazy">
          <div class="category-card-overlay"></div>
        </div>
        <div class="category-card-content">
          <span class="category-card-kicker">\${subtitle}\${countNote}</span>
          <h3 class="category-card-title">\${cat.name}</h3>
          <span class="category-card-cta">
            Explore Collection
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
          </span>
        </div>
      </a>
    \`;
    })
    .join('');
}`;

const newRenderCategoryPillars = `function renderCategoryPillars() {
  const container = document.getElementById('curated-collections-grid') || document.getElementById('category-pillars-container');
  if (!container) return;

  // Curated collections: Show the 6 real categories with active items
  const activeCategories = (state.categories || []).filter(
    (c) => c.isActive !== false && c.id !== 'cat_kids'
  );

  container.innerHTML = activeCategories
    .map((cat) => {
      const img = cat.image || '/assets/campaigns/campaign-accessories.jpg';
      const subtitle = cat.subtitle || 'Artisanal Collection';
      const countNote = cat.productCount !== undefined && cat.productCount > 0 ? \` • \${cat.productCount} Handcrafted Pieces\` : '';
      const targetLink = cat.id === 'cat_wedding' ? '/occasion/wedding' : \`/category/\${cat.id}\`;
      return \`
      <a href="\${targetLink}" class="category-editorial-card" aria-label="\${cat.name} — \${subtitle}">
        <div class="category-card-media">
          <img src="\${img}" alt="\${cat.name}" loading="lazy" width="600" height="800">
          <div class="category-card-overlay"></div>
        </div>
        <div class="category-card-content">
          <span class="category-card-kicker">\${subtitle}\${countNote}</span>
          <h3 class="category-card-title">\${cat.name}</h3>
          <span class="category-card-cta">
            Explore Collection
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
          </span>
        </div>
      </a>
    \`;
    })
    .join('');
}`;

if (appJs.includes(oldRenderCategoryPillars)) {
  appJs = appJs.replace(oldRenderCategoryPillars, newRenderCategoryPillars);
  console.log('Updated renderCategoryPillars in public/app.js');
} else {
  console.warn('Could not find exact oldRenderCategoryPillars in app.js, checking with regex');
  appJs = appJs.replace(/function renderCategoryPillars\(\) \{[\s\S]*?\n\}/, newRenderCategoryPillars);
  console.log('Replaced renderCategoryPillars via regex in public/app.js');
}

// Make carousel manual-first by default (paused, respects reduced-motion)
appJs = appJs.replace('let carouselUserPaused = false;', 'let carouselUserPaused = true;');

// Update search overlay input handler with token fallback
const oldSearchHandler = `function handleSearchOverlayInput(e) {
  const val = e.target.value.trim();
  const resultsContainer = document.getElementById('search-live-results');
  if (!resultsContainer) return;

  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);

  if (!val || val.length < 2) {
    resultsContainer.style.display = 'none';
    resultsContainer.innerHTML = '';
    return;
  }

  searchDebounceTimer = setTimeout(async () => {
    try {
      const res = await fetch(\`/api/v1/products?q=\${encodeURIComponent(val)}\`);
      const json = await res.json();
      resultsContainer.style.display = 'block';
      if (!json.success || !json.data || json.data.length === 0) {
        resultsContainer.innerHTML = \`
          <div style="padding: 1.5rem; text-align: center; color: var(--color-charcoal-light); font-size: 0.88rem;">
            No handcrafted pieces matching "<strong>\${escapeHtml(val)}</strong>". Try searching "silk", "zari", "kurta", or "lehenga".
          </div>
        \`;
        return;
      }

      const items = json.data.slice(0, 5);
      resultsContainer.innerHTML = items
        .map(
          (item) => {
            const p = item.product || item;
            const img = Array.isArray(p.images) ? p.images[0] : (typeof p.images === 'string' ? p.images.split(' ')[0] : (p.media && p.media[0] ? p.media[0].url : '/images/placeholder.webp'));
            const price = item.variants && item.variants[0] ? item.variants[0].price : (p.variants && p.variants[0] ? p.variants[0].price : 0);
            return \`
        <a href="/product/\${p.id}" class="search-live-item" onclick="closeSearchOverlay()" style="display: flex; align-items: center; gap: 1rem; padding: 0.75rem 1rem; border-bottom: 1px solid var(--color-border, #eee); text-decoration: none; color: inherit; transition: background 0.15s ease;">
          <img src="\${img}" alt="\${escapeHtml(p.title)}" style="width: 44px; height: 56px; object-fit: cover; border-radius: 2px;" />
          <div style="flex: 1; min-width: 0;">
            <div style="font-family: var(--font-serif-display, serif); font-size: 0.92rem; font-weight: 500; color: #171513; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">\${escapeHtml(p.title)}</div>
            <div style="font-size: 0.76rem; color: #7E7B73;">\${escapeHtml(p.fabricMaterial || p.fabric || 'Pure Handloom')} • ₹\${price.toLocaleString('en-IN')}</div>
          </div>
        </a>
      \`;
          }
        )
        .join('');
    } catch (err) {
      console.error('Search suggestion error:', err);
    }
  }, 220);
}`;

const newSearchHandler = `function handleSearchOverlayInput(e) {
  const val = e.target.value.trim();
  const resultsContainer = document.getElementById('search-live-results');
  if (!resultsContainer) return;

  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);

  if (!val || val.length < 2) {
    resultsContainer.style.display = 'none';
    resultsContainer.innerHTML = '';
    return;
  }

  searchDebounceTimer = setTimeout(async () => {
    try {
      const res = await fetch(\`/api/v1/products?q=\${encodeURIComponent(val)}\`);
      const json = await res.json();
      let items = json.success && json.data ? json.data : [];

      // Token-matching fallback if backend substring search returned 0
      if (items.length === 0 && state.products && state.products.length > 0) {
        const tokens = val.toLowerCase().split(/\\s+/).filter(Boolean);
        items = state.products.filter(item => {
          const p = item.product || item;
          const searchCorpus = \`\${p.title} \${p.description} \${p.fabricMaterial} \${p.brandClaim || ''} \${item.sellerStoreName || ''}\`.toLowerCase();
          return tokens.some(tok => searchCorpus.includes(tok));
        });
      }

      resultsContainer.style.display = 'block';
      if (!items.length) {
        resultsContainer.innerHTML = \`
          <div style="padding: 1.5rem; text-align: center; color: var(--color-charcoal-light); font-size: 0.88rem;">
            No handcrafted pieces matching "<strong>\${escapeHtml(val)}</strong>".
            <div style="margin-top: 10px; display: flex; gap: 8px; justify-content: center; flex-wrap: wrap;">
              <a href="/category/cat_ethnic" onclick="closeSearchOverlay()" class="curated-pill">Sarees</a>
              <a href="/occasion/wedding" onclick="closeSearchOverlay()" class="curated-pill">Bridal</a>
              <a href="/category/cat_men" onclick="closeSearchOverlay()" class="curated-pill">Menswear</a>
              <a href="/shop" onclick="closeSearchOverlay()" class="curated-pill">View All Heirlooms</a>
            </div>
          </div>
        \`;
        return;
      }

      const displayItems = items.slice(0, 5);
      resultsContainer.innerHTML = displayItems
        .map(
          (item) => {
            const p = item.product || item;
            const img = Array.isArray(p.images) ? p.images[0] : (typeof p.images === 'string' ? p.images.split(' ')[0] : (p.media && p.media[0] ? p.media[0].url : '/images/placeholder.webp'));
            const price = item.variants && item.variants[0] ? item.variants[0].price : (p.variants && p.variants[0] ? p.variants[0].price : 0);
            return \`
        <a href="/product/\${p.slug || p.id}" class="search-live-item" onclick="closeSearchOverlay()" style="display: flex; align-items: center; gap: 1rem; padding: 0.75rem 1rem; border-bottom: 1px solid var(--color-border, #eee); text-decoration: none; color: inherit; transition: background 0.15s ease;">
          <img src="\${img}" alt="\${escapeHtml(p.title)}" style="width: 44px; height: 56px; object-fit: cover; border-radius: 2px;" />
          <div style="flex: 1; min-width: 0;">
            <div style="font-family: var(--font-serif-display, serif); font-size: 0.92rem; font-weight: 500; color: #171513; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">\${escapeHtml(p.title)}</div>
            <div style="font-size: 0.76rem; color: #7E7B73;">\${escapeHtml(p.fabricMaterial || p.fabric || 'Pure Handloom')} • ₹\${price.toLocaleString('en-IN')}</div>
          </div>
        </a>
      \`;
          }
        )
        .join('');
    } catch (err) {
      console.error('Search suggestion error:', err);
    }
  }, 220);
}`;

appJs = appJs.replace(oldSearchHandler, newSearchHandler);
console.log('Updated handleSearchOverlayInput in public/app.js');

fs.writeFileSync(appJsPath, appJs, 'utf8');

// 2. Update public/app.css
const appCssPath = path.resolve('public', 'app.css');
let appCss = fs.readFileSync(appCssPath, 'utf8');

// Append Phase 2 Merchandising & Responsive Polish Styles
const phase2Styles = `

/* ==========================================================================
   PHASE 2 — PREMIUM HOMEPAGE MERCHANDISING & SHOPPING FLOW STYLES
   ========================================================================== */

/* Hero Compactness Calibration */
.campaign-carousel {
  height: clamp(460px, 38vw, 540px) !important;
  min-height: 460px !important;
}

/* Featured Products: Dedicated 4-Column Grid on Desktop */
.featured-product-grid {
  display: grid !important;
  grid-template-columns: repeat(4, 1fr) !important;
  gap: 20px !important;
}

@media (max-width: 1100px) {
  .featured-product-grid {
    grid-template-columns: repeat(2, 1fr) !important;
    gap: 16px !important;
  }
}

@media (max-width: 480px) {
  .featured-product-grid {
    grid-template-columns: repeat(2, 1fr) !important;
    gap: 10px !important;
  }
}

/* Curated Collections Grid Polish */
.curated-collections-section {
  padding: 48px 0 36px;
}

#curated-collections-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 24px;
}

@media (max-width: 900px) {
  #curated-collections-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 16px;
  }
}

@media (max-width: 480px) {
  .curated-collections-section {
    padding: 32px 0 20px;
  }
  #curated-collections-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
  }
}

/* Mobile Hero Calibration (Compact Headings & Actions under 2 Lines) */
@media (max-width: 768px) {
  .campaign-carousel {
    height: 480px !important;
    min-height: 460px !important;
  }
}

@media (max-width: 480px) {
  .campaign-carousel {
    height: 440px !important;
    min-height: 420px !important;
  }
  .campaign-slide__title {
    font-size: 1.65rem !important;
    line-height: 1.2 !important;
    margin-bottom: 6px !important;
  }
  .campaign-slide__description {
    font-size: 0.8rem !important;
    line-height: 1.35 !important;
    margin-bottom: 12px !important;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .campaign-slide__actions {
    flex-direction: row !important;
    gap: 8px !important;
    width: 100% !important;
  }
  .campaign-slide__actions .btn {
    flex: 1 !important;
    padding: 9px 12px !important;
    font-size: 0.74rem !important;
    text-align: center !important;
    white-space: nowrap !important;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
}

/* Product Card Touch Targets & Visibility (No Hover Dependency) */
.card-wishlist-btn {
  min-width: 44px;
  min-height: 44px;
  touch-action: manipulation;
}

.btn-card-quick-add {
  min-height: 44px;
  touch-action: manipulation;
}
`;

if (!appCss.includes('PHASE 2 — PREMIUM HOMEPAGE MERCHANDISING')) {
  appCss += phase2Styles;
  fs.writeFileSync(appCssPath, appCss, 'utf8');
  console.log('Appended Phase 2 styles to public/app.css');
} else {
  console.log('Phase 2 styles already present in public/app.css');
}
