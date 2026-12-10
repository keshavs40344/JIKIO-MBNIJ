const fs = require('fs');

let html = fs.readFileSync('public/index.html', 'utf8');

const newHomeContent = `  <main id="view-home" class="page-view active">

    <!-- ========================================================================
         SECTION 1: HERO CAMPAIGN CAROUSEL (AD-HERO-01)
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
                  <span class="slide-meta-badge">✓ Wild Raw Tussar Silk</span>
                  <span class="slide-meta-badge">✓ Antique Bullion Collars</span>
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
        <div class="hero-trust-item"><span class="hero-trust-icon">✦</span> Direct Independent Store Settlements</div>
      </div>
    </div>

    <!-- ========================================================================
         SECTION 3: SHOP BY DEPARTMENT (Visual Avatar Grid)
         ======================================================================== -->
    <section class="section-wrapper department-discovery-section reveal-on-scroll" id="shop-by-department-section">
      <div class="section-header-compact">
        <span class="section-badge">Marketplace Departments</span>
        <h2 class="section-title-sm">Shop by Department</h2>
      </div>
      <div class="department-pills-strip" id="homepage-department-strip">
        <a href="/women" class="dept-pill-card">
          <div class="dept-pill-media"><img src="/assets/campaigns/campaign-womens-couture.jpg" alt="Women's Fashion" loading="lazy"></div>
          <span class="dept-pill-label">Women</span>
        </a>
        <a href="/men" class="dept-pill-card">
          <div class="dept-pill-media"><img src="/assets/campaigns/campaign-menswear.jpg" alt="Men's Fashion" loading="lazy"></div>
          <span class="dept-pill-label">Men</span>
        </a>
        <a href="/occasion/wedding" class="dept-pill-card">
          <div class="dept-pill-media"><img src="/assets/campaigns/campaign-bridal.jpg" alt="Wedding &amp; Festive" loading="lazy"></div>
          <span class="dept-pill-label">Wedding &amp; Festive</span>
        </a>
        <a href="/category/cat_ethnic" class="dept-pill-card">
          <div class="dept-pill-media"><img src="/assets/campaigns/campaign-sarees.jpg" alt="Sarees &amp; Ethnic Wear" loading="lazy"></div>
          <span class="dept-pill-label">Sarees &amp; Ethnic</span>
        </a>
        <a href="/category/cat_footwear" class="dept-pill-card">
          <div class="dept-pill-media"><img src="/assets/campaigns/campaign-accessories.jpg" alt="Footwear" loading="lazy"></div>
          <span class="dept-pill-label">Footwear</span>
        </a>
        <a href="/category/cat_accessories" class="dept-pill-card">
          <div class="dept-pill-media"><img src="/assets/campaigns/campaign-craft-storytelling.jpg" alt="Accessories" loading="lazy"></div>
          <span class="dept-pill-label">Accessories</span>
        </a>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 4: DISCOVER YOUR STYLE (P0 Product Discovery Hub)
         ======================================================================== -->
    <section class="section-wrapper product-discovery-section reveal-on-scroll" id="marketplace-trending-section">
      <div class="section-header-row discovery-header-row">
        <div class="discovery-header-text">
          <span class="section-badge">Curated For You</span>
          <h2 class="section-title">Discover Your Style</h2>
          <p class="section-subtitle">Explore distinctive styles across Indian fashion, everyday essentials and celebration wear.</p>
        </div>
        <a href="/shop" class="btn-link-gold desktop-only" id="browse-full-catalog-link">View All Products →</a>
      </div>

      <!-- Refined Shopping Category Navigation Toolbar + Practical Sort -->
      <div class="discovery-toolbar-container">
        <div class="discovery-tabs-scroll" role="tablist" id="homepage-category-tabs-strip">
          <button class="discovery-tab active" role="tab" aria-selected="true" tabindex="0" onclick="filterHomepageCatalog('all', this)">All Products</button>
        </div>
        <div class="discovery-sort-wrap desktop-only">
          <label for="homepage-sort-select" class="discovery-sort-label">Sort By:</label>
          <select id="homepage-sort-select" class="discovery-sort-select" onchange="sortHomepageCatalog(this.value)" aria-label="Sort products">
            <option value="featured">Featured Curations</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      <!-- Real Product Grid with Genuine Interactive Cards -->
      <div class="product-cards-grid product-grid featured-product-grid" id="homepage-new-arrivals-grid">
        <!-- Rendered dynamically via JS from /api/v1/products -->
      </div>

      <div class="text-center mobile-only discovery-mobile-cta" style="margin-top: 24px;">
        <a href="/shop" class="btn btn-outline-gold w-100" id="mobile-view-all-link">View All Products →</a>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 5: MADE FOR EVERY CELEBRATION (Occasion-Led Merchandising)
         ======================================================================== -->
    <section class="section-wrapper celebration-section reveal-on-scroll" id="shop-by-occasion-section">
      <div class="section-header text-center">
        <span class="section-badge">Occasion Curation</span>
        <h2 class="section-title">Made for Every Celebration</h2>
        <p class="section-subtitle">Curated styles for momentous weddings, festive gatherings, and timeless celebrations.</p>
      </div>
      <div class="occasion-cards-grid" id="homepage-occasions-grid">
        <a href="/occasion/wedding" class="occasion-card">
          <div class="occasion-media"><img src="/assets/campaigns/campaign-bridal.jpg" alt="Wedding &amp; Bridal" loading="lazy"></div>
          <div class="occasion-content">
            <span class="occasion-tag">Ceremonial</span>
            <h3 class="occasion-name">Wedding &amp; Bridal</h3>
            <span class="occasion-cta">Explore Bridal Ensembles →</span>
          </div>
        </a>
        <a href="/category/cat_ethnic" class="occasion-card">
          <div class="occasion-media"><img src="/assets/campaigns/campaign-sarees.jpg" alt="Festive Celebrations" loading="lazy"></div>
          <div class="occasion-content">
            <span class="occasion-tag">Tradition</span>
            <h3 class="occasion-name">Festive Celebrations</h3>
            <span class="occasion-cta">Shop Festive Sarees →</span>
          </div>
        </a>
        <a href="/category/cat_women" class="occasion-card">
          <div class="occasion-media"><img src="/assets/campaigns/campaign-womens-couture.jpg" alt="Family Occasions" loading="lazy"></div>
          <div class="occasion-content">
            <span class="occasion-tag">Couture</span>
            <h3 class="occasion-name">Family Occasions</h3>
            <span class="occasion-cta">View Royal Angrakhas →</span>
          </div>
        </a>
        <a href="/category/cat_men" class="occasion-card">
          <div class="occasion-media"><img src="/assets/campaigns/campaign-menswear.jpg" alt="Everyday Ethnic Wear" loading="lazy"></div>
          <div class="occasion-content">
            <span class="occasion-tag">Menswear</span>
            <h3 class="occasion-name">Everyday Ethnic Wear</h3>
            <span class="occasion-cta">Discover Bandhgalas →</span>
          </div>
        </a>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 6: DISCOVER INDEPENDENT STORES (Credible Seller Discovery)
         ======================================================================== -->
    <section class="section-wrapper independent-stores-section reveal-on-scroll" id="featured-sellers-section">
      <div class="section-header-row">
        <div>
          <span class="section-badge">Marketplace Sellers</span>
          <h2 class="section-title">Discover Independent Stores</h2>
          <p class="section-subtitle">Shop authentic handlooms, royal tailoring, and heritage craft directly from independent stores and weaving clusters.</p>
        </div>
        <a href="/brands" class="btn-link-gold desktop-only" id="explore-all-guilds-link">View All Stores →</a>
      </div>

      <!-- Seller Storefront Cards Grid (Hydrated dynamically from /api/v1/sellers) -->
      <div class="guild-grid" id="homepage-guilds-grid">
        <!-- Rendered dynamically from /api/v1/sellers -->
      </div>

      <div class="text-center mobile-only" style="margin-top: 24px;">
        <a href="/brands" class="btn btn-outline-gold w-100">View All Stores →</a>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 7: CRAFT HERITAGE EDITORIAL BILLBOARD (AD-BILLBOARD-02)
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
              Preserving generational pit-loom weaves, pure wild Tussar silks, and sacred Mithila iconography. Directly supporting independent master weaver collectives and royal ateliers across India.
            </p>
            <div class="billboard-actions">
              <a href="/category/cat_ethnic" class="btn btn-gold">Explore All Handloom Heirlooms →</a>
              <a href="/brands" class="btn btn-outline-white">Explore Independent Stores</a>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 8: REGIONAL CRAFT & COLLECTION BANNER (AD-CAT-SPONSOR-03)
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
         SECTION 9: VIRTUAL MITHILA ATELIER (Interactive Craft Storytelling)
         ======================================================================== -->
    <section class="section-wrapper virtual-atelier-section reveal-on-scroll" id="virtual-atelier">
      <div class="section-header text-center">
        <span class="section-badge">Generational Heritage</span>
        <h2 class="section-title">The Virtual Mithila Atelier</h2>
        <p class="section-subtitle">Discover the sacred symbology, natural mineral pigments, and ancestral pit-loom techniques that define our handcrafted creations.</p>
      </div>

      <div class="atelier-interactive-container">
        <!-- Interactive Navigation Tabs -->
        <div class="atelier-tabs-nav" role="tablist" aria-label="Atelier Craft Pillars">
          <button class="atelier-tab-btn active" role="tab" aria-selected="true" aria-controls="atelier-panel-1" id="tab-atelier-1" onclick="switchAtelierTab(0)">
            <span class="tab-number">01</span>
            <span class="tab-label">Sacred Symbology</span>
          </button>
          <button class="atelier-tab-btn" role="tab" aria-selected="false" aria-controls="atelier-panel-2" id="tab-atelier-2" onclick="switchAtelierTab(1)">
            <span class="tab-number">02</span>
            <span class="tab-label">Natural Mineral Inks</span>
          </button>
          <button class="atelier-tab-btn" role="tab" aria-selected="false" aria-controls="atelier-panel-3" id="tab-atelier-3" onclick="switchAtelierTab(2)">
            <span class="tab-number">03</span>
            <span class="tab-label">Generational Pit-Looms</span>
          </button>
        </div>

        <!-- Tab Panels Container -->
        <div class="atelier-panels-stage">
          <!-- Panel 1: Sacred Symbology -->
          <div class="atelier-panel active" id="atelier-panel-1" role="tabpanel" aria-labelledby="tab-atelier-1">
            <div class="atelier-panel-grid">
              <div class="atelier-panel-media">
                <img src="/assets/campaigns/campaign-hero.jpg" alt="Sacred Madhubani Motifs" loading="lazy">
                <div class="atelier-media-badge">Kohbar &amp; Kachni Tradition</div>
              </div>
              <div class="atelier-panel-copy">
                <span class="atelier-motif-tag">Iconography &amp; Meaning</span>
                <h3 class="atelier-motif-title">The Kohbar Ghar &amp; Cosmic Fertility</h3>
                <p class="atelier-motif-desc">
                  Originating in the ritual bridal chambers of Mithila, every motif carries ancestral blessing. The lotus represents divine purity; the concentric fish signify fertility and abundance; while the bamboo grove embodies unyielding lineage and resilience.
                </p>
                <div class="atelier-spec-list">
                  <div class="atelier-spec-item">
                    <span class="spec-bullet">✦</span>
                    <div><strong>Bharni:</strong> Solid vibrant fills depicting deities, royal courts, and celestial events.</div>
                  </div>
                  <div class="atelier-spec-item">
                    <span class="spec-bullet">✦</span>
                    <div><strong>Kachni:</strong> Delicate geometric linework and parallel hatchings created with nib quills.</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Panel 2: Natural Mineral Inks -->
          <div class="atelier-panel" id="atelier-panel-2" role="tabpanel" aria-labelledby="tab-atelier-2">
            <div class="atelier-panel-grid">
              <div class="atelier-panel-media">
                <img src="/assets/campaigns/campaign-craft-storytelling.jpg" alt="Natural Organic Inks and Bamboo Brushes" loading="lazy">
                <div class="atelier-media-badge">Organic Earth Extracts</div>
              </div>
              <div class="atelier-panel-copy">
                <span class="atelier-motif-tag">Earth Alchemy</span>
                <h3 class="atelier-motif-title">Pigments Foraged from Sacred Soil</h3>
                <p class="atelier-motif-desc">
                  Our artisans eschew synthetic chemical pigments in favor of earth extractions. Deep lampblack soot collected over earthen mustard-oil lamps; golden yellow pressed from fresh turmeric roots and palash blossoms; rich crimson boiled from sappanwood and madder roots.
                </p>
                <div class="atelier-spec-list">
                  <div class="atelier-spec-item">
                    <span class="spec-bullet">✦</span>
                    <div><strong>Aparajita Flower:</strong> Midnight indigo extracted through slow mortar-crushing.</div>
                  </div>
                  <div class="atelier-spec-item">
                    <span class="spec-bullet">✦</span>
                    <div><strong>Acacia Gum:</strong> Pure natural tree resin binder ensuring archival stability on silk.</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Panel 3: Generational Pit-Looms -->
          <div class="atelier-panel" id="atelier-panel-3" role="tabpanel" aria-labelledby="tab-atelier-3">
            <div class="atelier-panel-grid">
              <div class="atelier-panel-media">
                <img src="/assets/campaigns/campaign-sarees.jpg" alt="Master Weaver on Traditional Pit Loom" loading="lazy">
                <div class="atelier-media-badge">Pit-Loom Weaving</div>
              </div>
              <div class="atelier-panel-copy">
                <span class="atelier-motif-tag">Living Heritage</span>
                <h3 class="atelier-motif-title">The Rhythmic Dance of Warp &amp; Weft</h3>
                <p class="atelier-motif-desc">
                  Woven in subterranean earthen pit-looms where natural subterranean moisture preserves the elasticity of pure silk yarns. An intricate Katan or Tussar sari takes up to 45 days of unhurried manual shuttle manipulation by master weaver families.
                </p>
                <div class="atelier-spec-list">
                  <div class="atelier-spec-item">
                    <span class="spec-bullet">✦</span>
                    <div><strong>Zero Powerlooms:</strong> Authentic pit-looms powered solely by foot pedals and hand shuttles.</div>
                  </div>
                  <div class="atelier-spec-item">
                    <span class="spec-bullet">✦</span>
                    <div><strong>Real Metal Zari:</strong> Genuine electroplated silver and gold bullion weft threads.</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ========================================================================
         SECTION 10: RECENTLY VIEWED PRODUCTS
         ======================================================================== -->
    <section class="section-wrapper recently-viewed-section reveal-on-scroll" id="recently-viewed-section" style="display: none;">
      <div class="section-header-row">
        <div>
          <span class="section-badge">Your Browsing History</span>
          <h2 class="section-title">Recently Viewed</h2>
        </div>
        <button type="button" class="btn-link-gold desktop-only" onclick="clearRecentlyViewed()" style="background: none; border: none; cursor: pointer;">Clear History</button>
      </div>
      <div class="product-cards-grid product-grid" id="recently-viewed-grid"></div>
    </section>

    <!-- ========================================================================
         SECTION 11: PLATFORM TRUST STRIP & GUARANTEE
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
  console.log('Successfully applied streamlined Phase 2.4 homepage HTML!');
} else {
  console.error('Failed to locate homepage start or end markers in index.html');
  process.exit(1);
}
