const fs = require('fs');

let html = fs.readFileSync('public/index.html', 'utf8');

const newHomeContent = `  <main id="view-home" class="page-view active">

    <!-- ========================================================================
         SECTION 1: CAMPAIGN HERO CAROUSEL (AD-HERO-01 Lead Campaign)
         ======================================================================== -->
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
                  <span class="ad-placement-tag desktop-only" id="ad-hero-tag" style="display: none;">Curated Partner</span>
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

      <!-- Dots & Play/Pause Controls Cluster -->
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
    </section>

    <!-- ========================================================================
         SECTION 2: COMPACT LUXURY TRUST BAR
         ======================================================================== -->
    <div class="hero-trust-bar" id="hero-trust-bar">
      <div class="hero-trust-container">
        <div class="hero-trust-item"><span class="hero-trust-icon">✦</span> Authentic Handspun Pure Silks</div>
        <div class="hero-trust-sep">•</div>
        <div class="hero-trust-item"><span class="hero-trust-icon">✦</span> Direct Master Weaver Looms</div>
        <div class="hero-trust-sep">•</div>
        <div class="hero-trust-item"><span class="hero-trust-icon">✦</span> Carefully Packaged for Dispatch</div>
        <div class="hero-trust-sep">•</div>
        <div class="hero-trust-item"><span class="hero-trust-icon">✦</span> Direct Artisan Guild Attribution</div>
      </div>
    </div>

    <!-- ========================================================================
         SECTION 3: SHOP BY DEPARTMENT (Horizontal Interactive Discovery)
         ======================================================================== -->
    <section class="section-wrapper department-discovery-section reveal-on-scroll" id="shop-by-department-section">
      <div class="section-header-compact">
        <span class="section-badge">Marketplace Departments</span>
        <h2 class="section-title-sm">Shop by Department</h2>
      </div>
      <div class="department-pills-strip" id="homepage-department-strip">
        <!-- Rendered dynamically or enriched via JS -->
        <a href="/women" class="dept-pill-card">
          <div class="dept-pill-media"><img src="/assets/campaigns/campaign-womens-couture.jpg" alt="Women's Couture" loading="lazy"></div>
          <span class="dept-pill-label">Women</span>
        </a>
        <a href="/men" class="dept-pill-card">
          <div class="dept-pill-media"><img src="/assets/campaigns/campaign-menswear.jpg" alt="Men's Bespoke" loading="lazy"></div>
          <span class="dept-pill-label">Men</span>
        </a>
        <a href="/occasion/wedding" class="dept-pill-card">
          <div class="dept-pill-media"><img src="/assets/campaigns/campaign-bridal.jpg" alt="Bridal & Festive" loading="lazy"></div>
          <span class="dept-pill-label">Bridal &amp; Festive</span>
        </a>
        <a href="/category/cat_ethnic" class="dept-pill-card">
          <div class="dept-pill-media"><img src="/assets/campaigns/campaign-sarees.jpg" alt="Sarees & Handlooms" loading="lazy"></div>
          <span class="dept-pill-label">Sarees &amp; Handlooms</span>
        </a>
        <a href="/category/cat_footwear" class="dept-pill-card">
          <div class="dept-pill-media"><img src="/assets/campaigns/campaign-accessories.jpg" alt="Footwear & Mojaris" loading="lazy"></div>
          <span class="dept-pill-label">Footwear</span>
        </a>
        <a href="/category/cat_accessories" class="dept-pill-card">
          <div class="dept-pill-media"><img src="/assets/campaigns/campaign-craft-storytelling.jpg" alt="Accessories & Stoles" loading="lazy"></div>
          <span class="dept-pill-label">Accessories</span>
        </a>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 4: CURATED MASTERPIECES (P0 Product Grid with Live Categories)
         ======================================================================== -->
    <section class="section-wrapper reveal-on-scroll" id="marketplace-trending-section">
      <div class="section-header-row">
        <div>
          <span class="section-badge">Masterpiece Handlooms</span>
          <h2 class="section-title">Curated Masterpieces</h2>
          <p class="section-subtitle">Authentic handspun silks, bespoke royal tailoring, and handcrafted heirlooms direct from master artisan looms.</p>
        </div>
        <a href="/shop" class="btn-link-gold desktop-only" id="browse-full-catalog-link">View All Collections (7) →</a>
      </div>

      <!-- Real-time Category Filter Tabs -->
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
    </section>

    <!-- ========================================================================
         SECTION 5: MAIN EDITORIAL BILLBOARD (AD-BILLBOARD-02 Placement)
         ======================================================================== -->
    <section class="editorial-billboard-section reveal-on-scroll" id="editorial-billboard-section">
      <div class="editorial-billboard-wrap">
        <div class="billboard-media-backdrop">
          <img src="/assets/campaigns/campaign-hero.jpg" alt="The Art of the Indian Heirloom" class="billboard-img" loading="lazy">
          <div class="billboard-gradient-overlay"></div>
        </div>
        <div class="billboard-content-container">
          <div class="billboard-text-block">
            <span class="billboard-eyebrow">
              <span>✦</span> CRAFT HERITAGE EDITORIAL
              <span class="ad-placement-tag desktop-only" id="ad-billboard-tag" style="display: none;">Marketplace Feature</span>
            </span>
            <h2 class="billboard-title">The Art of the Indian Heirloom</h2>
            <p class="billboard-description">
              Preserving generational pit-loom weaves, pure wild Tussar silks, and sacred Mithila iconography. Directly supporting approved master weaver collectives and royal ateliers across India.
            </p>
            <div class="billboard-actions">
              <a href="/category/cat_ethnic" class="btn btn-gold">Explore All Handloom Heirlooms →</a>
              <a href="/brands" class="btn btn-outline-white">Meet the Master Guilds</a>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 6: SHOP BY OCCASION (Visual Merchandising Cards)
         ======================================================================== -->
    <section class="section-wrapper occasion-merchandising-section reveal-on-scroll" id="shop-by-occasion-section">
      <div class="section-header text-center">
        <span class="section-badge">Curated Occasions</span>
        <h2 class="section-title">Shop by Celebration</h2>
        <p class="section-subtitle">Regal attire crafted for grand weddings, intimate cultural festivities, and timeless celebrations.</p>
      </div>
      <div class="occasion-cards-grid" id="homepage-occasions-grid">
        <a href="/occasion/wedding" class="occasion-card">
          <div class="occasion-media"><img src="/assets/campaigns/campaign-bridal.jpg" alt="Grand Wedding" loading="lazy"></div>
          <div class="occasion-content">
            <span class="occasion-tag">Ceremonial</span>
            <h3 class="occasion-name">Grand Wedding</h3>
            <span class="occasion-cta">Shop Bridal &amp; Festive →</span>
          </div>
        </a>
        <a href="/occasion/wedding" class="occasion-card">
          <div class="occasion-media"><img src="/assets/campaigns/campaign-sarees.jpg" alt="Festive Celebrations" loading="lazy"></div>
          <div class="occasion-content">
            <span class="occasion-tag">Tradition</span>
            <h3 class="occasion-name">Festive Celebrations</h3>
            <span class="occasion-cta">Explore Handlooms →</span>
          </div>
        </a>
        <a href="/category/cat_men" class="occasion-card">
          <div class="occasion-media"><img src="/assets/campaigns/campaign-menswear.jpg" alt="Formal & Bespoke" loading="lazy"></div>
          <div class="occasion-content">
            <span class="occasion-tag">Royal Menswear</span>
            <h3 class="occasion-name">Formal &amp; Bespoke</h3>
            <span class="occasion-cta">Discover Bandhgalas →</span>
          </div>
        </a>
        <a href="/category/cat_women" class="occasion-card">
          <div class="occasion-media"><img src="/assets/campaigns/campaign-womens-couture.jpg" alt="Contemporary Elegance" loading="lazy"></div>
          <div class="occasion-content">
            <span class="occasion-tag">Women's Couture</span>
            <h3 class="occasion-name">Contemporary Elegance</h3>
            <span class="occasion-cta">View Angrakhas →</span>
          </div>
        </a>
        <a href="/category/cat_accessories" class="occasion-card">
          <div class="occasion-media"><img src="/assets/campaigns/campaign-accessories.jpg" alt="Heirloom Gifting" loading="lazy"></div>
          <div class="occasion-content">
            <span class="occasion-tag">Handcrafted Gifts</span>
            <h3 class="occasion-name">Heirloom Gifting</h3>
            <span class="occasion-cta">Shop Stoles &amp; Mojaris →</span>
          </div>
        </a>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 7: CURATED COLLECTIONS & FASHION EDITS (Marketplace Depth)
         ======================================================================== -->
    <section class="section-wrapper curated-collections-section reveal-on-scroll" id="fashion-edits-section">
      <div class="section-header text-center">
        <span class="section-badge">Marketplace Directory</span>
        <h2 class="section-title">Curated Collections &amp; Edits</h2>
        <p class="section-subtitle">Explore authentic handloom weaves, bespoke royal tailoring, and handcrafted accessories from verified artisan societies.</p>
      </div>

      <div class="category-editorial-grid" id="curated-collections-grid">
        <!-- Rendered dynamically via JS from real category definitions -->
      </div>
    </section>

    <!-- ========================================================================
         SECTION 8: FEATURED SELLERS & 500-ARTISAN ATELIERS (AD-SELLER-SPOTLIGHT-04)
         ======================================================================== -->
    <section class="section-wrapper guild-spotlight-section reveal-on-scroll" id="featured-sellers-section">
      <div class="section-header-row">
        <div>
          <span class="section-badge">Independent Verified Collectives</span>
          <h2 class="section-title">Shop by Curated Artisan Guild</h2>
          <p class="section-subtitle">Connecting patrons directly with over 500 approved master weaver guilds, royal ateliers, and generational craft hubs across India.</p>
        </div>
        <a href="/brands" class="btn-link-gold desktop-only" id="explore-all-guilds-link">Explore All 500+ Ateliers →</a>
      </div>

      <!-- Seller Guild Cards Grid -->
      <div class="guild-grid" id="homepage-guilds-grid">
        <!-- Rendered dynamically from /api/v1/sellers -->
      </div>

      <div class="text-center mobile-only" style="margin-top: 24px;">
        <a href="/brands" class="btn btn-outline-gold w-100">Explore All 500+ Ateliers →</a>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 9: REGIONAL CRAFT & COLLECTION BANNER (AD-CAT-SPONSOR-03)
         ======================================================================== -->
    <section class="section-wrapper regional-craft-section reveal-on-scroll" id="regional-craft-banner-section">
      <div class="regional-craft-split-card">
        <div class="regional-craft-media">
          <img src="/assets/campaigns/campaign-womens-couture.jpg" alt="Bhagalpuri Wild Tussar Silks" loading="lazy">
          <span class="regional-craft-origin-pill">📍 Bhagalpur &amp; Mithila Weave Cluster</span>
        </div>
        <div class="regional-craft-copy">
          <span class="section-badge">Regional Handloom Heritage</span>
          <h3 class="regional-craft-title">Bhagalpuri Wild Tussar &amp; Ahimsa Silks</h3>
          <p class="regional-craft-desc">
            Hand-harvested wild forest cocoons spun into deeply textured, breathable luxury textiles. Every sari, angrakha, and stole is crafted on authentic village pit-looms without powerloom intervention.
          </p>
          <div class="regional-craft-badges">
            <span class="craft-spec-badge">✦ Natural Earth Tones</span>
            <span class="craft-spec-badge">✦ Handspun Texture</span>
            <span class="craft-spec-badge">✦ 100% Pure Silk</span>
          </div>
          <div class="regional-craft-action">
            <a href="/category/cat_ethnic" class="btn btn-gold">Discover Tussar Collection →</a>
          </div>
        </div>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 10: ROYAL WEDDING & FESTIVE EDIT
         ======================================================================== -->
    <section class="section-wrapper wedding-festive-section reveal-on-scroll" id="wedding-festive-section">
      <div class="section-header-row">
        <div>
          <span class="section-badge">Occasion Curation</span>
          <h2 class="section-title">The Royal Wedding &amp; Festive Edit</h2>
          <p class="section-subtitle">Opulent bridal lehengas, pure Katan silk sarees, and imperial accessories curated for grand celebrations.</p>
        </div>
        <a href="/occasion/wedding" class="btn-link-gold desktop-only">Explore Full Wedding Curation →</a>
      </div>

      <div class="product-cards-grid product-grid" id="homepage-wedding-grid">
        <!-- Rendered dynamically by renderHomepageWeddingEdit() -->
      </div>

      <div class="text-center mobile-only" style="margin-top: 24px;">
        <a href="/occasion/wedding" class="btn btn-outline-gold w-100">Explore Full Wedding Curation →</a>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 11: SEASONAL CAMPAIGN TILES (AD-SEASONAL-06 Placement)
         ======================================================================== -->
    <section class="section-wrapper seasonal-campaign-section reveal-on-scroll" id="seasonal-campaign-section">
      <div class="section-header text-center">
        <span class="section-badge">Curated Seasonal Wardrobe</span>
        <h2 class="section-title">Seasonal Editions &amp; Heirloom Curations</h2>
        <p class="section-subtitle">Thoughtfully tailored edits for heirloom gifting, bespoke celebrations, and ancestral handloom discovery.</p>
      </div>

      <div class="seasonal-tiles-grid" id="homepage-seasonal-tiles-grid">
        <div class="seasonal-tile-card">
          <div class="seasonal-tile-media">
            <img src="/assets/campaigns/campaign-accessories.jpg" alt="Heirloom Gifting" loading="lazy">
            <span class="seasonal-tile-badge">Heirloom Curation</span>
          </div>
          <div class="seasonal-tile-body">
            <h3 class="seasonal-tile-title">Sacred Gifting Heirlooms</h3>
            <p class="seasonal-tile-desc">Handpainted pure silk stoles and zardozi mojaris presented in protective muslin packaging for weddings and milestones.</p>
            <a href="/category/cat_accessories" class="seasonal-tile-link">Explore Gifting Archive →</a>
          </div>
        </div>

        <div class="seasonal-tile-card">
          <div class="seasonal-tile-media">
            <img src="/assets/campaigns/campaign-sarees.jpg" alt="The Art of Handloom" loading="lazy">
            <span class="seasonal-tile-badge">Weaver Spotlight</span>
          </div>
          <div class="seasonal-tile-body">
            <h3 class="seasonal-tile-title">Pure Katan Silk Weaves</h3>
            <p class="seasonal-tile-desc">Varanasi pit-loom sarees featuring authentic kadhwa zari motifs that take up to 28 days of hand-thrown shuttle weaving.</p>
            <a href="/category/cat_ethnic" class="seasonal-tile-link">Explore Katan Silks →</a>
          </div>
        </div>

        <div class="seasonal-tile-card">
          <div class="seasonal-tile-media">
            <img src="/assets/campaigns/campaign-menswear.jpg" alt="Royal Tailoring" loading="lazy">
            <span class="seasonal-tile-badge">Imperial Menswear</span>
          </div>
          <div class="seasonal-tile-body">
            <h3 class="seasonal-tile-title">Bespoke Royal Bandhgalas</h3>
            <p class="seasonal-tile-desc">Tailored Tussar silk jackets with bullion collars, sovereign silhouettes, and traditional craftsmanship.</p>
            <a href="/category/cat_men" class="seasonal-tile-link">Explore Royal Menswear →</a>
          </div>
        </div>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 12: THE VIRTUAL MITHILA ATELIER (Craft Heritage & GI Origins)
         ======================================================================== -->
    <section class="section-wrapper virtual-atelier-section reveal-on-scroll" id="virtual-atelier">
      <div class="atelier-inner-container">
        <div class="section-header text-center">
          <span class="section-badge">Living Heritage &amp; Craft Origins</span>
          <h2 class="section-title">The Virtual Mithila Atelier</h2>
          <p class="section-subtitle">
            Explore the ancestral craft techniques and GI handloom traditions behind our verified master weaving studios.
          </p>
        </div>

        <div class="atelier-editorial-layout">
          <!-- Left Column: Controlled 4:3 Media Frame -->
          <div class="atelier-media-frame">
            <img src="/assets/campaigns/campaign-craft-storytelling.jpg" alt="Artisan Weaving Studio" id="atelier-scene-img" class="atelier-scene-image" loading="lazy">
            <div class="atelier-media-caption">
              <span class="atelier-caption-tag" id="atelier-caption-tag">Master Atelier Documentation</span>
              <span class="atelier-caption-title" id="atelier-caption-title">Madhubani, Mithila Heritage Cluster</span>
            </div>
          </div>

          <!-- Right Column: Accessible Custom Tabs & Craft Narratives -->
          <div class="atelier-content-panel">
            <!-- Region Tab Controls -->
            <div class="atelier-tab-controls" role="tablist" aria-label="Select Artisan Studio">
              <button type="button" class="atelier-tab-btn active" id="atelier-tab-mithila" role="tab" aria-selected="true" onclick="switchAtelierScene('mithila')">
                <span>Mithila Silk</span>
              </button>
              <button type="button" class="atelier-tab-btn" id="atelier-tab-varanasi" role="tab" aria-selected="false" onclick="switchAtelierScene('varanasi')">
                <span>Varanasi Kadhwa</span>
              </button>
              <button type="button" class="atelier-tab-btn" id="atelier-tab-jaipur" role="tab" aria-selected="false" onclick="switchAtelierScene('jaipur')">
                <span>Jaipur Bespoke</span>
              </button>
            </div>

            <!-- Narrative Card -->
            <div class="atelier-narrative-card">
              <div class="atelier-card-badge-row">
                <span class="badge-pill-gold" id="drawer-region-badge">Mithila Master Guild</span>
                <span class="atelier-provenance-seal">Mithila Craft Tradition</span>
              </div>
              <h3 class="atelier-feature-title" id="drawer-feature-title">Bamboo Quill Nib Technique</h3>
              <p class="atelier-feature-desc" id="drawer-feature-desc">
                Artisans slice seasoned bamboo stems into microscopic nibs wrapped in raw cotton slivers. This capillary reservoir allows continuous organic linework without mechanical drafting.
              </p>

              <!-- Provenance Specs Grid -->
              <div class="atelier-specs-grid">
                <div class="atelier-spec-item">
                  <span class="spec-label">Technique Origin</span>
                  <span class="spec-value" id="drawer-meta-origin">Jitwarpur, Madhubani (GI Origin)</span>
                </div>
                <div class="atelier-spec-item">
                  <span class="spec-label">Production Time</span>
                  <span class="spec-value" id="drawer-meta-time">24–36 Days per Saree</span>
                </div>
                <div class="atelier-spec-item">
                  <span class="spec-label">Purity Standard</span>
                  <span class="spec-value" id="drawer-meta-purity">Pure Hand-Drawn Natural Silk</span>
                </div>
              </div>

              <div class="atelier-action-row">
                <a href="/atelier" class="btn btn-gold btn-sm">Explore Full Atelier →</a>
                <a href="/category/cat_ethnic" class="btn btn-outline-gold btn-sm">Shop Artisan Heirlooms</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 13: RECENTLY VIEWED HEIRLOOMS (Dynamic Personalization)
         ======================================================================== -->
    <section class="section-wrapper recently-viewed-section reveal-on-scroll" id="recently-viewed-section" style="display: none;">
      <div class="section-header-row">
        <div>
          <span class="section-badge">Personal Curation</span>
          <h2 class="section-title">Recently Viewed Heirlooms</h2>
          <p class="section-subtitle">Creations you explored during your current browsing session.</p>
        </div>
        <button type="button" class="btn-link-gold desktop-only" onclick="clearRecentlyViewed()" style="background: none; border: none; cursor: pointer;">Clear History</button>
      </div>
      <div class="product-cards-grid product-grid" id="recently-viewed-grid"></div>
    </section>

    <!-- ========================================================================
         SECTION 14: TRUST STRIP & FOOTER PROMOTION (AD-FOOTER-PROMO-07)
         ======================================================================== -->
    <section class="trust-strip reveal-on-scroll" id="trust-strip-footer">
      <div class="trust-container">
        <div class="trust-item">
          <div class="trust-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
          </div>
          <div>
            <h4 class="trust-title">Handcrafted Purity</h4>
            <p class="trust-desc">Handwoven wild Tussar, Varanasi Katan, and gossamer Chanderi silks with genuine metal zari on traditional pit-looms.</p>
          </div>
        </div>

        <div class="trust-item">
          <div class="trust-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
          </div>
          <div>
            <h4 class="trust-title">Handloom Quality Review</h4>
            <p class="trust-desc">Artisan collectives and individual catalog pieces are vetted separately before publication to ensure quality standards.</p>
          </div>
        </div>

        <div class="trust-item">
          <div class="trust-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
          </div>
          <div>
            <h4 class="trust-title">Direct Seller Settlements</h4>
            <p class="trust-desc">Proceeds are disbursed directly to approved artisan collectives and sellers via a transparent platform repository ledger.</p>
          </div>
        </div>

        <div class="trust-item">
          <div class="trust-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
          </div>
          <div>
            <h4 class="trust-title">Careful Packaging &amp; Dispatch</h4>
            <p class="trust-desc">Carefully packaged dispatch, dedicated courier tracking across India, and 7-day exchange on all standard creations.</p>
          </div>
        </div>
      </div>
    </section>

  </main>`;

const homeStartMarker = '  <main id="view-home" class="page-view active">';
const shopStartMarker = '  <!-- ========================================================================\r\n       PAGE VIEW 2: SHOP / CATALOG (/shop, /category/:slug, /occasion/:slug)\r\n       ======================================================================== -->\r\n  <main id="view-shop" class="page-view">';
const shopStartMarkerLF = '  <!-- ========================================================================\n       PAGE VIEW 2: SHOP / CATALOG (/shop, /category/:slug, /occasion/:slug)\n       ======================================================================== -->\n  <main id="view-shop" class="page-view">';

let targetMarker = shopStartMarker;
if (!html.includes(shopStartMarker)) {
  targetMarker = shopStartMarkerLF;
}

const startIndex = html.indexOf(homeStartMarker);
const endIndex = html.indexOf(targetMarker);

if (startIndex !== -1 && endIndex !== -1) {
  html = html.slice(0, startIndex) + newHomeContent + '\r\n\r\n' + html.slice(endIndex);
  fs.writeFileSync('public/index.html', html, 'utf8');
  console.log('Successfully updated public/index.html with the 14-section modular homepage!');
} else {
  console.error('Failed to locate homepage start or end markers in index.html');
  process.exit(1);
}
