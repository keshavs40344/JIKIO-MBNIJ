const fs = require('fs');

let html = fs.readFileSync('public/index.html', 'utf8');

// 1. Redesign Section 4 in public/index.html
const oldSec4Regex = /<!-- ========================================================================\s*SECTION 4: CURATED MASTERPIECES[\s\S]*?<\/section>/;

const newSec4 = `<!-- ========================================================================
         SECTION 4: PRODUCT DISCOVERY (Discover Your Style)
         ======================================================================== -->
    <section class="section-wrapper product-discovery-section reveal-on-scroll" id="marketplace-trending-section">
      <div class="section-header-row discovery-header-row">
        <div class="discovery-header-text">
          <span class="section-badge">Curated For You</span>
          <h2 class="section-title">Discover Your Style</h2>
          <p class="section-subtitle">Explore handcrafted sarees, bespoke menswear, and royal occasionwear curated from independent master artisans.</p>
        </div>
        <a href="/shop" class="btn-link-gold desktop-only" id="browse-full-catalog-link">Explore All Products →</a>
      </div>

      <!-- Refined Shopping Category Navigation Toolbar -->
      <div class="discovery-nav-toolbar" role="region" aria-label="Product categories navigation">
        <div class="discovery-tabs-scroll" role="tablist" id="homepage-category-tabs-strip">
          <button class="discovery-tab active" role="tab" aria-selected="true" tabindex="0" onclick="filterHomepageCatalog('all', this)">All Products</button>
        </div>
      </div>

      <!-- Live Product Grid with Real Multi-Seller Cards -->
      <div class="product-cards-grid product-grid featured-product-grid" id="homepage-new-arrivals-grid">
        <!-- Rendered dynamically via JS from /api/v1/products -->
      </div>

      <div class="text-center mobile-only discovery-mobile-cta" style="margin-top: 24px;">
        <a href="/shop" class="btn btn-outline-gold w-100" id="mobile-view-all-link">Explore All Products →</a>
      </div>
    </section>`;

if (oldSec4Regex.test(html)) {
  html = html.replace(oldSec4Regex, newSec4);
  console.log('Successfully updated Section 4 HTML!');
} else {
  console.warn('Could not match oldSec4Regex');
}

// 2. Update Section 8 in public/index.html to remove unverified 500+ claim
html = html.replace(
  'Connecting patrons directly with over 500 approved master weaver guilds, royal ateliers, and generational craft hubs across India.',
  'Connecting patrons directly with independent master weaver collectives, heritage silk clusters, and generational craft societies across India.'
);
html = html.replace(
  '<a href="/brands" class="btn-link-gold desktop-only" id="explore-all-guilds-link">Explore All 500+ Ateliers →</a>',
  '<a href="/brands" class="btn-link-gold desktop-only" id="explore-all-guilds-link">Explore All Artisan Ateliers →</a>'
);
html = html.replace(
  '<a href="/brands" class="btn btn-outline-gold w-100">Explore All 500+ Ateliers →</a>',
  '<a href="/brands" class="btn btn-outline-gold w-100">Explore All Artisan Ateliers →</a>'
);

fs.writeFileSync('public/index.html', html, 'utf8');
console.log('public/index.html written.');
