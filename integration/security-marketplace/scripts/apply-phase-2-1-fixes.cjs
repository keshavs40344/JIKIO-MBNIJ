const fs = require('fs');
const path = require('path');

// 1. Update public/index.html with verified trust claims
const htmlPath = path.resolve('public', 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');

// Replace trust claims in hero-trust-bar
html = html.replace(
  '<div class="hero-trust-item"><span class="hero-trust-icon">✦</span> 100% Certified Handspun Silks</div>',
  '<div class="hero-trust-item"><span class="hero-trust-icon">✦</span> Authentic Handspun Pure Silks</div>'
);
html = html.replace(
  '<div class="hero-trust-item"><span class="hero-trust-icon">✦</span> Archival Muslin Packaging</div>',
  '<div class="hero-trust-item"><span class="hero-trust-icon">✦</span> Carefully Packaged for Dispatch</div>'
);
html = html.replace(
  '<div class="hero-trust-item"><span class="hero-trust-icon">✦</span> Transparent Artisan Attribution</div>',
  '<div class="hero-trust-item"><span class="hero-trust-icon">✦</span> Direct Artisan Guild Attribution</div>'
);

// Replace atelier badge
html = html.replace(
  '<span class="atelier-provenance-seal">✓ Heritage GI Region</span>',
  '<span class="atelier-provenance-seal">Mithila Craft Tradition</span>'
);

// Replace trust strip claims
html = html.replace(
  '<p class="trust-desc">Breathable muslin packaging, dedicated courier tracking across India, and 7-day exchange on all standard creations.</p>',
  '<p class="trust-desc">Carefully packaged dispatch, dedicated courier tracking across India, and 7-day exchange on all standard creations.</p>'
);
html = html.replace(
  '<p id="pdp-spec-care">Professional dry clean only. Store in unbleached archival muslin wrap.</p>',
  '<p id="pdp-spec-care">Professional dry clean only. Store wrapped in protective cloth.</p>'
);
html = html.replace(
  'Your commission has been logged with our master artisan guilds. An archival muslin packaging parcel is being prepared.',
  'Your commission has been logged with our master artisan guilds. Your parcel is being prepared for dispatch.'
);
html = html.replace(
  '<li><strong>Intact Security Ribbon:</strong> Security tags and archival muslin wrapping must be present.</li>',
  '<li><strong>Intact Security Ribbon:</strong> Security tags and original packaging must be present.</li>'
);

fs.writeFileSync(htmlPath, html, 'utf8');
console.log('Successfully updated public/index.html with verified trust claims.');

// 2. Update public/app.css for arrow clearance and mobile controls clearance
const cssPath = path.resolve('public', 'app.css');
let css = fs.readFileSync(cssPath, 'utf8');

const phase21CssFixes = `

/* ==========================================================================
   PHASE 2.1 — VISUAL QA, HERO CLEARANCE & TRUST-CLAIM FIXES
   ========================================================================== */

/* 1. Desktop & Laptop Hero Carousel Gutter Clearance */
.campaign-slide__container {
  padding: 0 96px !important; /* Ensures at least 32px clear gutter from arrow right edge (64px) to content (96px) */
}

.campaign-carousel__arrow {
  width: 44px !important;
  height: 44px !important;
}

.campaign-carousel__prev {
  left: 20px !important; /* Left arrow right edge is at 20px + 44px = 64px */
}

.campaign-carousel__next {
  right: 20px !important;
}

@media (max-width: 1280px) {
  .campaign-slide__container {
    padding: 0 90px !important; /* 26px clear gutter at 1280px */
  }
  .campaign-carousel__prev {
    left: 18px !important;
  }
  .campaign-carousel__next {
    right: 18px !important;
  }
}

@media (max-width: 1024px) {
  .campaign-slide__container {
    padding: 0 80px !important; /* 24px clear gutter at 1024px */
  }
  .campaign-carousel__prev {
    left: 16px !important;
  }
  .campaign-carousel__next {
    right: 16px !important;
  }
}

/* 2. Mobile Hero Controls Clearance (Zero Collision with Indicators & Controls) */
@media (max-width: 768px) {
  .campaign-slide__container {
    padding: 0 24px 56px !important;
  }
  .campaign-carousel__arrow {
    display: none !important;
  }
}

@media (max-width: 640px) {
  /* Hide slide metadata badges on mobile screens to ensure generous spacing above indicators */
  .campaign-slide__meta {
    display: none !important;
  }
  .campaign-slide__container {
    padding: 0 18px 54px !important;
  }
  .carousel-controls-cluster {
    bottom: 12px !important;
    padding: 4px 10px !important;
    gap: 8px !important;
  }
}

@media (max-width: 480px) {
  .campaign-slide__container {
    padding: 0 16px 52px !important;
  }
  .campaign-slide__title {
    font-size: 1.55rem !important;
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
    margin-bottom: 0 !important;
    gap: 8px !important;
  }
  .campaign-slide__actions .btn {
    min-height: 44px !important;
    padding: 8px 12px !important;
    font-size: 0.72rem !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
  }
  /* Trust Bar mobile items */
  .hero-trust-bar {
    padding: 8px 12px !important;
    font-size: 0.72rem !important;
  }
  .hero-trust-container {
    gap: 6px 14px !important;
  }
}
`;

if (!css.includes('PHASE 2.1 — VISUAL QA')) {
  css += phase21CssFixes;
  fs.writeFileSync(cssPath, css, 'utf8');
  console.log('Appended Phase 2.1 fixes to public/app.css');
} else {
  console.log('Phase 2.1 fixes already present in public/app.css');
}
