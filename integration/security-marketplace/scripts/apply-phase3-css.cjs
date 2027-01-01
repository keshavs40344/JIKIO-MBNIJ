const fs = require('fs');

let css = fs.readFileSync('public/app.css', 'utf8');

const phase3Styles = `
/* ==============================================================================
   PHASE 3: PREMIUM PRODUCT LISTING & PRODUCT DETAIL STYLING
   ============================================================================== */

/* Mobile Filter Bar & Drawer */
.mobile-filter-bar {
  display: none;
}

@media (max-width: 768px) {
  .mobile-filter-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 16px;
    padding: 10px 14px;
    background: var(--color-surface, #FFFFFF);
    border: 1px solid var(--color-border, #E8E2D9);
    border-radius: var(--radius-sm, 4px);
    box-shadow: var(--shadow-sm);
  }

  .btn-mobile-filter-toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    background: var(--color-canvas, #FAF8F5);
    border: 1px solid var(--color-border, #E8E2D9);
    border-radius: var(--radius-xs, 3px);
    padding: 8px 14px;
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--color-ink-primary, #141312);
    cursor: pointer;
    min-height: 44px;
    min-width: 44px;
    transition: all 0.2s ease;
  }

  .btn-mobile-filter-toggle:hover,
  .btn-mobile-filter-toggle.active {
    background: var(--color-surface-warm, #F4EFEA);
    border-color: var(--color-madder-red, #8B2522);
    color: var(--color-madder-red, #8B2522);
  }

  .active-filter-badge-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--color-madder-red, #8B2522);
    color: #FFFFFF;
    font-size: 0.72rem;
    font-weight: 700;
    border-radius: 999px;
    padding: 2px 7px;
    min-width: 18px;
    line-height: 1;
  }

  .mobile-active-sort-label {
    font-size: 0.78rem;
    color: var(--color-ink-secondary, #4A4843);
    font-weight: 500;
    text-align: right;
  }

  .catalog-toolbar {
    display: none !important;
  }

  .catalog-toolbar.mobile-open {
    display: flex !important;
    animation: fadeInCatalogToolbar 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  }

  @keyframes fadeInCatalogToolbar {
    from {
      opacity: 0;
      transform: translateY(-8px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
}

/* Product Card Sizing Button Accent */
.btn-card-quick-add.btn-card-select-size {
  background: var(--color-surface, #FFFFFF);
  color: var(--color-ink-primary, #141312);
  border: 1px solid var(--color-border, #D5CCC0);
}

.btn-card-quick-add.btn-card-select-size:hover {
  background: var(--color-surface-warm, #F4EFEA);
  border-color: var(--color-zari-gold, #A67C37);
  color: var(--color-madder-red, #8B2522);
}

/* Touch Targets & Accessibility Enhancements (Min 44x44px) */
.size-pill-btn {
  min-height: 44px;
  min-width: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 10px 18px;
}

.size-guide-btn {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  padding: 6px 10px;
}

.color-swatch-btn {
  min-width: 38px;
  min-height: 38px;
}

.btn-wishlist-pdp {
  min-width: 48px;
  min-height: 48px;
}

/* Size Guide Modal Styling */
.size-guide-modal-container {
  max-width: 720px;
  width: 94%;
  background: var(--color-surface, #FFFFFF);
  border-radius: var(--radius-sm, 4px);
  overflow: hidden;
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.28);
  border: 1px solid var(--color-border, #E8E2D9);
}

.size-guide-tabs-nav {
  display: flex;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--color-border, #E8E2D9);
  background: var(--color-canvas, #FAF8F5);
}

.size-guide-tab-btn {
  flex: 1 1 auto;
  min-height: 44px;
  padding: 10px 16px;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--color-ink-muted, #7A776F);
  cursor: pointer;
  transition: all 0.2s ease;
  text-align: center;
}

.size-guide-tab-btn.active {
  color: var(--color-madder-red, #8B2522);
  border-bottom-color: var(--color-madder-red, #8B2522);
  background: var(--color-surface, #FFFFFF);
}

.size-guide-table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 10px;
  font-size: 0.85rem;
}

.size-guide-table th,
.size-guide-table td {
  padding: 10px 12px;
  border: 1px solid var(--color-border, #E8E2D9);
  text-align: left;
}

.size-guide-table th {
  background: var(--color-surface-warm, #F4EFEA);
  font-weight: 600;
  color: var(--color-ink-primary, #141312);
}

.size-note {
  margin-top: 12px;
  font-size: 0.8rem;
  color: var(--color-ink-secondary, #4A4843);
  font-style: italic;
}

.drape-dimensions-box {
  padding: 16px;
  background: var(--color-canvas, #FAF8F5);
  border-radius: var(--radius-xs, 3px);
  border: 1px solid var(--color-border, #E8E2D9);
  font-size: 0.85rem;
  line-height: 1.6;
}

.drape-dimensions-box h4 {
  font-family: var(--font-serif-display);
  margin-bottom: 6px;
  color: var(--color-ink-primary, #141312);
}

/* Quick View Variant Selector */
.quick-view-variant-selector {
  margin: 14px 0;
  padding: 12px 0;
  border-top: 1px solid var(--color-border, #E8E2D9);
  border-bottom: 1px solid var(--color-border, #E8E2D9);
}

.quick-view-variant-label {
  display: block;
  font-size: 0.78rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--color-ink-muted, #7A776F);
  margin-bottom: 8px;
}

.quick-view-pills-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.qv-size-pill {
  padding: 8px 14px;
  min-height: 38px;
  min-width: 44px;
  border: 1px solid var(--color-border, #E8E2D9);
  border-radius: var(--radius-xs, 3px);
  background: var(--color-surface, #FFFFFF);
  color: var(--color-ink-primary, #141312);
  font-size: 0.82rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.qv-size-pill:hover {
  border-color: var(--color-zari-gold, #A67C37);
}

.qv-size-pill.active {
  background: var(--color-ink-primary, #141312);
  border-color: var(--color-ink-primary, #141312);
  color: #FFFFFF;
  font-weight: 600;
}
`;

if (!css.includes('PHASE 3: PREMIUM PRODUCT LISTING & PRODUCT DETAIL STYLING')) {
  css += '\n' + phase3Styles;
  fs.writeFileSync('public/app.css', css, 'utf8');
  console.log('Appended Phase 3 styles to public/app.css');
} else {
  console.log('Phase 3 styles already present in public/app.css');
}
