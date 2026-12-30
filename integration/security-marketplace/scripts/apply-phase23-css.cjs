const fs = require('fs');

let css = fs.readFileSync('public/app.css', 'utf8');

// 1. Update .primary-nav, .nav-menu-list, .nav-item, .nav-link to prevent text wrapping on 1280px
const oldNavSectionRegex = /\/\* Primary Desktop Navigation & Mega-Menus \*\/[\s\S]*?\.nav-link\s*\{[\s\S]*?transition:\s*all\s*var\(--transition-quick\);?\s*\}/;

const newNavSection = `/* Primary Desktop Navigation & Mega-Menus */
.primary-nav {
  flex: 1 1 auto;
  display: flex;
  justify-content: center;
  margin: 0 clamp(4px, 0.8vw, 14px);
  min-width: 0;
}

.nav-menu-list {
  display: flex;
  align-items: center;
  gap: clamp(6px, 1.0vw, 16px);
  list-style: none;
  margin: 0;
  padding: 0;
  flex-wrap: nowrap;
}

.nav-item {
  position: relative;
  height: 64px;
  display: flex;
  align-items: center;
  flex-shrink: 0;
  transition: height 0.24s cubic-bezier(0.25, 1, 0.5, 1);
}

/* Invisible pointer bridge between nav link and megamenu dropdown */
.has-megamenu::after {
  content: '';
  position: absolute;
  top: 100%;
  left: 0;
  width: 100%;
  height: 26px;
  z-index: 1002;
  pointer-events: auto;
}

.site-header.scrolled .nav-item {
  height: 56px;
}

.nav-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-family: var(--font-sans);
  font-size: clamp(0.68rem, 0.74vw, 0.75rem);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #171513;
  text-decoration: none;
  padding: 8px 1px;
  white-space: nowrap !important;
  border-bottom: 2px solid transparent;
  transition: all var(--transition-quick);
}`;

if (oldNavSectionRegex.test(css)) {
  css = css.replace(oldNavSectionRegex, newNavSection);
  console.log('Successfully updated primary navigation CSS rules for 1280px/1440px desktop!');
} else {
  console.warn('Could not match oldNavSectionRegex exactly, checking alternatives...');
}

// 2. Refine hero height to clamp(400px, 32vw, 470px) so Section 3 and products are hinted above the fold
css = css.replace(/clamp\(460px,\s*38vw,\s*540px\)\s*!important/g, 'clamp(400px, 32vw, 470px) !important');

// 3. Append Phase 2.3 Modular Marketplace Styles if not already present
if (!css.includes('/* Phase 2.3 Modular Marketplace Styles */')) {
  const marketplaceStyles = `
/* ============================================================================
   Phase 2.3 Modular Marketplace Styles
   ============================================================================ */

/* Ad Placement Tags (Truthful Sponsor Attribution & Fallbacks) */
.ad-placement-tag {
  display: inline-flex;
  align-items: center;
  font-family: var(--font-sans);
  font-size: 0.62rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #852229;
  background: rgba(133, 34, 41, 0.08);
  border: 1px solid rgba(133, 34, 41, 0.25);
  padding: 2px 7px;
  border-radius: 2px;
  margin-left: 8px;
  vertical-align: middle;
}

/* SECTION 3: Shop by Department (Horizontal Interactive Discovery) */
.department-discovery-section {
  padding: clamp(20px, 2.8vw, 32px) 0 clamp(16px, 2vw, 24px) 0;
  border-bottom: 1px solid rgba(197, 160, 89, 0.18);
  background: #FCFBF9;
}
.section-header-compact {
  margin-bottom: clamp(12px, 1.6vw, 18px);
  text-align: center;
}
.section-title-sm {
  font-family: var(--font-serif);
  font-size: clamp(1.2rem, 1.7vw, 1.55rem);
  font-weight: 500;
  color: #171513;
  margin: 4px 0 0 0;
  letter-spacing: 0.02em;
}
.department-pills-strip {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: clamp(10px, 1.4vw, 18px);
  max-width: 1280px;
  margin: 0 auto;
  padding: 0 var(--spacing-container);
}
.dept-pill-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-decoration: none;
  background: #FFFFFF;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  padding: clamp(10px, 1.2vw, 14px) clamp(6px, 0.8vw, 10px);
  transition: all 0.25s ease;
}
.dept-pill-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 8px 20px rgba(23, 21, 19, 0.08);
  border-color: #C5A059;
}
.dept-pill-media {
  width: clamp(52px, 5.2vw, 68px);
  height: clamp(52px, 5.2vw, 68px);
  border-radius: 50%;
  overflow: hidden;
  border: 2px solid rgba(197, 160, 89, 0.35);
  margin-bottom: 8px;
  flex-shrink: 0;
  background: #F4EFEB;
}
.dept-pill-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.3s ease;
}
.dept-pill-card:hover .dept-pill-media img {
  transform: scale(1.08);
}
.dept-pill-label {
  font-family: var(--font-sans);
  font-size: clamp(0.70rem, 0.80vw, 0.80rem);
  font-weight: 600;
  color: #171513;
  letter-spacing: 0.04em;
  text-align: center;
  white-space: nowrap;
}

@media (max-width: 768px) {
  .department-pills-strip {
    display: flex;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    gap: 12px;
    padding: 4px var(--spacing-container) 12px;
    -webkit-overflow-scrolling: touch;
  }
  .dept-pill-card {
    flex: 0 0 calc(28% - 8px);
    min-width: 90px;
    scroll-snap-align: start;
  }
  .dept-pill-label {
    font-size: 0.70rem;
    white-space: normal;
    line-height: 1.2;
  }
}
@media (max-width: 480px) {
  .dept-pill-card {
    flex: 0 0 calc(32% - 8px);
    min-width: 86px;
  }
}

/* SECTION 4: Category Tabs Bar */
.marketplace-tabs-strip {
  display: flex;
  align-items: center;
  gap: 8px;
  overflow-x: auto;
  padding: 4px 0 16px 0;
  margin-bottom: 8px;
  -webkit-overflow-scrolling: touch;
}
.mp-tab {
  font-family: var(--font-sans);
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 8px 16px;
  border: 1px solid var(--color-border);
  background: #FFFFFF;
  color: #171513;
  border-radius: 20px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s ease;
  flex-shrink: 0;
}
.mp-tab:hover {
  border-color: #852229;
  color: #852229;
}
.mp-tab.active {
  background: #852229;
  color: #FFFFFF;
  border-color: #852229;
}

/* SECTION 5: Main Editorial Billboard (AD-BILLBOARD-02) */
.editorial-billboard-section {
  padding: clamp(28px, 3.5vw, 48px) 0;
  max-width: 1360px;
  margin: 0 auto;
  padding-left: var(--spacing-container);
  padding-right: var(--spacing-container);
}
.editorial-billboard-wrap {
  position: relative;
  border-radius: 8px;
  overflow: hidden;
  min-height: clamp(340px, 32vw, 440px);
  display: flex;
  align-items: center;
  background: #171513;
  box-shadow: 0 12px 32px rgba(23, 21, 19, 0.12);
}
.billboard-media-backdrop {
  position: absolute;
  inset: 0;
  z-index: 1;
}
.billboard-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
}
.billboard-gradient-overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgba(23, 21, 19, 0.88) 0%, rgba(23, 21, 19, 0.72) 48%, rgba(23, 21, 19, 0.25) 100%);
}
.billboard-content-container {
  position: relative;
  z-index: 2;
  padding: clamp(28px, 4vw, 56px);
  max-width: 620px;
}
.billboard-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: var(--font-sans);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #C5A059;
  margin-bottom: 12px;
}
.billboard-title {
  font-family: var(--font-serif);
  font-size: clamp(1.8rem, 2.8vw, 2.6rem);
  line-height: 1.15;
  color: #FFFFFF;
  margin: 0 0 14px 0;
  font-weight: 500;
}
.billboard-description {
  font-family: var(--font-sans);
  font-size: clamp(0.85rem, 1vw, 0.95rem);
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.85);
  margin: 0 0 24px 0;
}
.billboard-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

@media (max-width: 768px) {
  .billboard-gradient-overlay {
    background: linear-gradient(180deg, rgba(23, 21, 19, 0.45) 0%, rgba(23, 21, 19, 0.90) 100%);
  }
  .editorial-billboard-wrap {
    min-height: 380px;
    align-items: flex-end;
  }
  .billboard-content-container {
    padding: 24px 20px;
  }
}

/* SECTION 6: Shop by Occasion (Visual Merchandising Cards) */
.occasion-cards-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: clamp(12px, 1.5vw, 20px);
  margin-top: clamp(20px, 2.5vw, 32px);
}
.occasion-card {
  position: relative;
  border-radius: 6px;
  overflow: hidden;
  text-decoration: none;
  display: block;
  background: #171513;
  aspect-ratio: 3 / 4;
  box-shadow: 0 6px 16px rgba(23, 21, 19, 0.08);
  transition: transform 0.3s ease, box-shadow 0.3s ease;
}
.occasion-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 28px rgba(23, 21, 19, 0.16);
}
.occasion-media {
  width: 100%;
  height: 100%;
  position: absolute;
  inset: 0;
}
.occasion-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.5s ease;
}
.occasion-card:hover .occasion-media img {
  transform: scale(1.06);
}
.occasion-content {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(23, 21, 19, 0.08) 0%, rgba(23, 21, 19, 0.38) 45%, rgba(23, 21, 19, 0.90) 100%);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  padding: clamp(14px, 1.8vw, 20px);
}
.occasion-tag {
  font-family: var(--font-sans);
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #C5A059;
  margin-bottom: 4px;
}
.occasion-name {
  font-family: var(--font-serif);
  font-size: clamp(1.05rem, 1.4vw, 1.3rem);
  color: #FFFFFF;
  margin: 0 0 6px 0;
  font-weight: 500;
  line-height: 1.2;
}
.occasion-cta {
  font-family: var(--font-sans);
  font-size: 0.72rem;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.85);
  letter-spacing: 0.04em;
  display: flex;
  align-items: center;
  gap: 4px;
  transition: color 0.2s ease;
}
.occasion-card:hover .occasion-cta {
  color: #C5A059;
}

@media (max-width: 900px) {
  .occasion-cards-grid {
    grid-template-columns: repeat(3, 1fr);
  }
}
@media (max-width: 600px) {
  .occasion-cards-grid {
    display: flex;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    gap: 12px;
    padding-bottom: 8px;
    -webkit-overflow-scrolling: touch;
  }
  .occasion-card {
    flex: 0 0 65%;
    min-width: 220px;
    aspect-ratio: 3 / 4;
    scroll-snap-align: start;
  }
}

/* SECTION 9: Regional Craft Split Banner (AD-CAT-SPONSOR-03) */
.regional-craft-split-card {
  display: grid;
  grid-template-columns: 1fr 1fr;
  background: #FAF7F2;
  border: 1px solid rgba(197, 160, 89, 0.25);
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 8px 24px rgba(23, 21, 19, 0.06);
}
.regional-craft-media {
  position: relative;
  min-height: 320px;
}
.regional-craft-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.regional-craft-origin-pill {
  position: absolute;
  bottom: 16px;
  left: 16px;
  background: rgba(23, 21, 19, 0.85);
  color: #FFFFFF;
  font-family: var(--font-sans);
  font-size: 0.70rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  padding: 5px 12px;
  border-radius: 14px;
  backdrop-filter: blur(4px);
}
.regional-craft-copy {
  padding: clamp(28px, 4vw, 44px);
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.regional-craft-title {
  font-family: var(--font-serif);
  font-size: clamp(1.4rem, 2vw, 1.85rem);
  color: #171513;
  margin: 8px 0 12px 0;
  font-weight: 500;
  line-height: 1.25;
}
.regional-craft-desc {
  font-family: var(--font-sans);
  font-size: 0.88rem;
  line-height: 1.6;
  color: var(--color-ink-muted);
  margin: 0 0 18px 0;
}
.regional-craft-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 24px;
}
.craft-spec-badge {
  font-family: var(--font-sans);
  font-size: 0.72rem;
  font-weight: 600;
  color: #852229;
  background: rgba(133, 34, 41, 0.06);
  padding: 4px 10px;
  border-radius: 4px;
  border: 1px solid rgba(133, 34, 41, 0.15);
}

@media (max-width: 768px) {
  .regional-craft-split-card {
    grid-template-columns: 1fr;
  }
  .regional-craft-media {
    min-height: 220px;
  }
  .regional-craft-copy {
    padding: 24px 20px;
  }
}

/* SECTION 11: Seasonal Tiles (AD-SEASONAL-06) */
.seasonal-tiles-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: clamp(14px, 2vw, 24px);
  margin-top: clamp(20px, 2.5vw, 32px);
}
.seasonal-tile-card {
  background: #FFFFFF;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 6px 16px rgba(23, 21, 19, 0.05);
  display: flex;
  flex-direction: column;
  transition: transform 0.3s ease, box-shadow 0.3s ease;
}
.seasonal-tile-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 28px rgba(23, 21, 19, 0.1);
}
.seasonal-tile-media {
  position: relative;
  aspect-ratio: 16 / 10;
  overflow: hidden;
}
.seasonal-tile-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.4s ease;
}
.seasonal-tile-card:hover .seasonal-tile-media img {
  transform: scale(1.05);
}
.seasonal-tile-badge {
  position: absolute;
  top: 12px;
  left: 12px;
  background: #852229;
  color: #FFFFFF;
  font-family: var(--font-sans);
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 3px 8px;
  border-radius: 2px;
}
.seasonal-tile-content {
  padding: clamp(16px, 2vw, 22px);
  display: flex;
  flex-direction: column;
  flex: 1;
}
.seasonal-tile-title {
  font-family: var(--font-serif);
  font-size: clamp(1.15rem, 1.4vw, 1.35rem);
  color: #171513;
  margin: 0 0 8px 0;
  font-weight: 500;
}
.seasonal-tile-desc {
  font-family: var(--font-sans);
  font-size: 0.82rem;
  line-height: 1.55;
  color: var(--color-ink-muted);
  margin: 0 0 16px 0;
  flex: 1;
}
.seasonal-tile-cta {
  font-family: var(--font-sans);
  font-size: 0.76rem;
  font-weight: 600;
  color: #852229;
  text-decoration: none;
  letter-spacing: 0.04em;
  transition: color 0.2s ease;
}
.seasonal-tile-cta:hover {
  color: #C5A059;
}

@media (max-width: 768px) {
  .seasonal-tiles-grid {
    grid-template-columns: 1fr;
    gap: 16px;
  }
}
`;
  css += marketplaceStyles;
  console.log('Successfully appended Phase 2.3 Modular Marketplace Styles!');
}

fs.writeFileSync('public/app.css', css, 'utf8');
console.log('public/app.css updated.');
