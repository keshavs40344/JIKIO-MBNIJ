const fs = require('fs');
const path = require('path');

const htmlPath = path.resolve('public', 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');

// 1. Add meta description
if (!html.includes('<meta name="description"')) {
  html = html.replace(
    '<title>ICM Madhubani',
    '<meta name="description" content="ICM Madhubani — Authentic handspun Bhagalpuri silks, master Mithila handpainted sarees, bridal lehengas, and royal bespoke menswear direct from artisanal looms.">\n  <title>ICM Madhubani'
  );
}

// 2. Update Search Curated Pills in search overlay
const oldSearchPillsRegex = /<div class="search-curated-pills">[\s\S]*?<\/div>/;
const newSearchPills = `<div class="search-curated-pills">
            <button type="button" class="curated-pill" onclick="selectCuratedSearch('Tussar Silk')">Tussar Silk</button>
            <button type="button" class="curated-pill" onclick="selectCuratedSearch('Katan Silk')">Katan Silk</button>
            <button type="button" class="curated-pill" onclick="selectCuratedSearch('Bridal Lehenga')">Bridal Lehenga</button>
            <button type="button" class="curated-pill" onclick="selectCuratedSearch('Bandhgala')">Royal Bandhgala</button>
            <button type="button" class="curated-pill" onclick="selectCuratedSearch('Zardozi')">Zardozi Mojaris</button>
            <button type="button" class="curated-pill" onclick="selectCuratedSearch('Silk Stole')">Mithila Stoles</button>
            <button type="button" class="curated-pill" onclick="selectCuratedSearch('Chanderi')">Chanderi Angrakhas</button>
          </div>`;
html = html.replace(oldSearchPillsRegex, newSearchPills);

// 3. Extract sections from current index.html to assemble the new sequence:
// Section 1: Hero Carousel (Streamlined to 3 slides)
const newHeroCarousel = `    <!-- Large Fashion Campaign Hero Carousel (Phase 2 Curated 3-Slide Hero) -->
    <section class="campaign-carousel" id="hero-campaign-carousel" aria-label="Featured Fashion Campaigns" role="region">
      <div class="campaign-carousel__viewport">
        <div class="campaign-carousel__track" id="campaign-carousel-track">

          <!-- Slide 1: Signature Handloom Collection -->
          <div class="campaign-slide active" data-slide-index="0" role="group" aria-roledescription="slide" aria-label="1 of 3: Signature Handloom Collection">
            <div class="campaign-slide__backdrop">
              <img src="/assets/campaigns/campaign-main-hero.jpg" alt="Signature Handloom Silks and Mithila Artistry" class="campaign-slide__img" loading="eager" fetchpriority="high" width="1920" height="960">
              <div class="campaign-slide__overlay"></div>
            </div>
            <div class="campaign-slide__container">
              <div class="campaign-slide__content">
                <span class="campaign-slide__eyebrow">
                  <span class="eyebrow-pulsing-dot"></span>THE SIGNATURE HANDLOOM COLLECTION
                </span>
                <h1 class="campaign-slide__title">
                  Pure Handspun Silks.<br>
                  <span class="gold-accent-text">Authentic Mithila Artistry.</span>
                </h1>
                <p class="campaign-slide__description">
                  Intricate Kadhwa weaves, pure Tussar silks, and master artisan craftsmanship direct from Madhubani.
                </p>
                <div class="campaign-slide__actions">
                  <a href="/category/cat_ethnic" class="btn btn-campaign-primary">Explore Handlooms</a>
                  <a href="/shop" class="btn btn-campaign-secondary">All Collections</a>
                </div>
                <div class="campaign-slide__meta">
                  <span class="slide-meta-badge">Curated Artisan Ateliers</span>
                  <span class="slide-meta-badge">Pure Handspun Silks</span>
                  <span class="slide-meta-badge">Direct Master Guild Looms</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Slide 2: Bridal & Occasionwear -->
          <div class="campaign-slide" data-slide-index="1" role="group" aria-roledescription="slide" aria-label="2 of 3: Bridal & Festive Heirlooms">
            <div class="campaign-slide__backdrop">
              <img src="/assets/campaigns/campaign-bridal.jpg" alt="Bridal & Occasionwear Mulberry Silk Lehengas" class="campaign-slide__img" loading="lazy" width="1920" height="960">
              <div class="campaign-slide__overlay"></div>
            </div>
            <div class="campaign-slide__container">
              <div class="campaign-slide__content">
                <span class="campaign-slide__eyebrow">
                  <span class="eyebrow-pulsing-dot"></span>BRIDAL &amp; OCCASIONWEAR 2026
                </span>
                <h2 class="campaign-slide__title">
                  Opulent Heritage.<br>
                  <span class="gold-accent-text">Timeless Grandeur.</span>
                </h2>
                <p class="campaign-slide__description">
                  Exquisite Mulberry silks, antique silver marodi embroidery, and heirloom bridal ensembles for momentous celebrations.
                </p>
                <div class="campaign-slide__actions">
                  <a href="/occasion/wedding" class="btn btn-campaign-primary">Shop Bridal &amp; Festive</a>
                  <a href="/shop" class="btn btn-campaign-secondary">Wedding Atelier</a>
                </div>
                <div class="campaign-slide__meta">
                  <span class="slide-meta-badge">✓ Sixteen-Kali Cuts</span>
                  <span class="slide-meta-badge">✓ Pure Mulberry Silk</span>
                  <span class="slide-meta-badge">✓ Heirloom Marodi Embroidery</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Slide 3: Royal Heritage Menswear -->
          <div class="campaign-slide" data-slide-index="2" role="group" aria-roledescription="slide" aria-label="3 of 3: Royal Heritage Menswear">
            <div class="campaign-slide__backdrop">
              <img src="/assets/campaigns/campaign-menswear.jpg" alt="Royal Heritage Menswear Tailored Tussar Silk Bandhgala" class="campaign-slide__img" loading="lazy" width="1920" height="960">
              <div class="campaign-slide__overlay"></div>
            </div>
            <div class="campaign-slide__container">
              <div class="campaign-slide__content">
                <span class="campaign-slide__eyebrow">
                  <span class="eyebrow-pulsing-dot"></span>ROYAL HERITAGE MENSWEAR
                </span>
                <h2 class="campaign-slide__title">
                  Bespoke Bandhgalas.<br>
                  <span class="gold-accent-text">Sovereign Distinction.</span>
                </h2>
                <p class="campaign-slide__description">
                  Architectural silhouettes in pure raw Tussar silk, antique bullion collars, and understated aristocratic tailoring.
                </p>
                <div class="campaign-slide__actions">
                  <a href="/category/cat_men" class="btn btn-campaign-primary">Explore Menswear</a>
                  <a href="/shop" class="btn btn-campaign-secondary">Bespoke Tailoring</a>
                </div>
                <div class="campaign-slide__meta">
                  <span class="slide-meta-badge">✓ Handcrafted Jodhpur Cuts</span>
                  <span class="slide-meta-badge">✓ Pure Tussar Raw Silk</span>
                  <span class="slide-meta-badge">✓ Bullion Collar Detail</span>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>

      <!-- Arrow Controls -->
      <button class="campaign-carousel__arrow campaign-carousel__prev" id="carousel-prev-btn" aria-label="Previous Slide" type="button">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
      </button>
      <button class="campaign-carousel__arrow campaign-carousel__next" id="carousel-next-btn" aria-label="Next Slide" type="button">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
      </button>

      <!-- Dots & Play/Pause Controls Cluster (3 Curated Slides) -->
      <div class="carousel-controls-cluster">
        <div class="campaign-carousel__pagination" id="carousel-indicators" role="tablist" aria-label="Campaign Slide Indicators">
          <button class="carousel-dot active" data-slide-to="0" role="tab" aria-selected="true" aria-label="Slide 1: Signature Handlooms"></button>
          <button class="carousel-dot" data-slide-to="1" role="tab" aria-selected="false" aria-label="Slide 2: Bridal &amp; Festive"></button>
          <button class="carousel-dot" data-slide-to="2" role="tab" aria-selected="false" aria-label="Slide 3: Royal Menswear"></button>
        </div>
        <button class="carousel-play-pause-btn" id="carousel-play-pause-btn" type="button" onclick="toggleCarouselPause()" aria-label="Pause automatic slide rotation" title="Pause automatic rotation">
          <svg class="icon-pause" width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>
          <svg class="icon-play" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style="display: none;"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
        </button>
      </div>

      <!-- Slide Timing Progress Indicator Bar -->
      <div class="campaign-carousel__progress">
        <div class="campaign-carousel__progress-bar" id="carousel-progress-bar"></div>
      </div>
    </section>`;

// Section 2: Compact Trust Bar
const newTrustBar = `    <!-- Section 2: Compact Luxury Trust Bar -->
    <div class="hero-trust-bar" id="hero-trust-bar">
      <div class="hero-trust-container">
        <div class="hero-trust-item"><span class="hero-trust-icon">✦</span> 100% Certified Handspun Silks</div>
        <div class="hero-trust-sep">•</div>
        <div class="hero-trust-item"><span class="hero-trust-icon">✦</span> Direct Master Weaver Looms</div>
        <div class="hero-trust-sep">•</div>
        <div class="hero-trust-item"><span class="hero-trust-icon">✦</span> Archival Muslin Packaging</div>
        <div class="hero-trust-sep">•</div>
        <div class="hero-trust-item"><span class="hero-trust-icon">✦</span> Transparent Artisan Attribution</div>
      </div>
    </div>`;

// Section 3: Featured Products (P0 - Discoverable Immediately)
const newFeaturedProducts = `    <!-- Section 3: Featured Products — Curated Masterpieces (P0 Immediate Discovery) -->
    <section class="section-wrapper reveal-on-scroll" id="marketplace-trending-section">
      <div class="section-header-row">
        <div>
          <span class="section-badge">Masterpiece Handlooms</span>
          <h2 class="section-title">Curated Masterpieces</h2>
          <p class="section-subtitle">Authentic handspun silks, bespoke royal tailoring, and handcrafted heirlooms direct from master artisan looms.</p>
        </div>
        <a href="/shop" class="btn-link-gold desktop-only" id="browse-full-catalog-link">View All Collections (7) →</a>
      </div>

      <!-- Real-time Category Filter Tabs (Populated Dynamically from Taxonomy) -->
      <div class="marketplace-tabs-strip" id="homepage-category-tabs-strip">
        <button class="mp-tab active" onclick="filterHomepageCatalog('all', this)">All Collections (7)</button>
      </div>

      <!-- Live Product Grid with Real Multi-Seller Cards -->
      <div class="product-cards-grid product-grid featured-product-grid" id="homepage-new-arrivals-grid">
        <!-- Rendered dynamically via JS from /api/v1/products -->
      </div>

      <div class="text-center mobile-only" style="margin-top: 24px;">
        <a href="/shop" class="btn btn-outline-gold w-100" id="mobile-view-all-link">View All Collections (7) →</a>
      </div>
    </section>`;

// Section 4: Unified Curated Collections Directory
const newCuratedCollections = `    <!-- Section 4: Unified Curated Collections Directory (P0 Non-Redundant Navigation) -->
    <section class="section-wrapper curated-collections-section reveal-on-scroll" id="curated-collections-section">
      <div class="section-header text-center">
        <span class="section-badge">Marketplace Directory</span>
        <h2 class="section-title">Curated Collections</h2>
        <p class="section-subtitle">Explore authentic handloom weaves, bespoke royal tailoring, and handcrafted accessories from verified artisan societies.</p>
      </div>

      <div class="category-editorial-grid" id="curated-collections-grid">
        <!-- Rendered dynamically via JS from real category definitions -->
      </div>
    </section>`;

// Extract Section 5 (Heritage storytelling): .brand-story-section and #virtual-atelier
const brandStoryStart = html.indexOf('<section class="section-wrapper brand-story-section');
const virtualAtelierEnd = html.indexOf('</section>', html.indexOf('id="virtual-atelier"')) + 10;
const brandStoryBlock = html.slice(brandStoryStart, virtualAtelierEnd);

// Extract Section 6 (Wedding & Festive edit)
const weddingStart = html.indexOf('<section class="section-wrapper wedding-festive-section');
const weddingEnd = html.indexOf('</section>', weddingStart) + 10;
const weddingBlock = html.slice(weddingStart, weddingEnd);

// Extract Section 7 (Guilds section, with seller onboarding removed)
const guildsStart = html.indexOf('<section class="section-wrapper guild-spotlight-section');
const guildsEnd = html.indexOf('</section>', guildsStart) + 10;
let guildsBlock = html.slice(guildsStart, guildsEnd);

// Update guilds block: remove seller onboarding card and refine subtitle
guildsBlock = guildsBlock.replace(
  '<p class="section-subtitle">ICM Madhubani operates as a multi-vendor platform. Meet our verified master weaver collectives and explore their dedicated ateliers.</p>',
  '<p class="section-subtitle">Explore authentic handloom collections direct from independent master weaver societies and royal artisanal ateliers.</p>'
);
const sellerOnboardingRegex = /<!-- Seller Partner Onboarding Banner[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/;
guildsBlock = guildsBlock.replace(sellerOnboardingRegex, '');

// Extract Section 8 (Recently Viewed)
const recentlyViewedStart = html.indexOf('<section class="section-wrapper recently-viewed-section');
const recentlyViewedEnd = html.indexOf('</section>', recentlyViewedStart) + 10;
const recentlyViewedBlock = html.slice(recentlyViewedStart, recentlyViewedEnd);

// Extract Section 9 (Trust strip)
const trustStripStart = html.indexOf('<section class="trust-strip');
const trustStripEnd = html.indexOf('</section>', trustStripStart) + 10;
let trustStripBlock = html.slice(trustStripStart, trustStripEnd);
trustStripBlock = trustStripBlock.replace('Two-Tier Quality Review', 'Handloom Quality Review');

// Now, replace the entire main#view-home inner HTML with the exact 9-section sequence:
const mainHomeStart = html.indexOf('<main id="view-home" class="page-view active">');
const mainHomeContentStart = mainHomeStart + '<main id="view-home" class="page-view active">'.length;
const mainHomeEnd = html.indexOf('</main>', mainHomeContentStart);

const newMainHomeContent = `\n\n` + [
  newHeroCarousel,
  newTrustBar,
  newFeaturedProducts,
  newCuratedCollections,
  brandStoryBlock,
  weddingBlock,
  guildsBlock,
  recentlyViewedBlock,
  trustStripBlock
].join('\n\n') + `\n  `;

html = html.slice(0, mainHomeContentStart) + newMainHomeContent + html.slice(mainHomeEnd);

// Update Footer text and links:
html = html.replace('<li><a href="/brands">Two-Tier Quality Review</a></li>', '<li><a href="/brands">Handloom Quality Review</a></li>');
html = html.replace('<li><a href="mailto:desk@icm-madhubani.local">Public Grievance Desk</a></li>', '<li><a href="mailto:care@icmmadhubani.com">Customer Care & Support</a></li>');
html = html.replace('Platform owner personal data is protected by design.', 'Handcrafted luxury and living heritage fashion.');
html = html.replace(
  '<a href="/seller/orders" class="discrete-portal-link">Artisan & Seller Partner Portal</a>',
  '<a href="/seller/onboarding" class="discrete-portal-link">Artisan & Guild Partner Program</a>\n        <span style="color: #444;">•</span>\n        <a href="/seller/login" class="discrete-portal-link">Partner Atelier Login</a>'
);

fs.writeFileSync(htmlPath, html, 'utf8');
console.log('Successfully updated public/index.html with new 9-section sequence and refined microcopy.');
