const fs = require('fs');

let css = fs.readFileSync('public/app.css', 'utf8');

// 1. Refine .section-wrapper vertical padding to eliminate excessive gap between sections
css = css.replace(
  /\.section-wrapper\s*\{\s*max-width:\s*1440px;\s*margin:\s*0 auto;\s*padding:\s*64px 24px;\s*\}/,
  `.section-wrapper {
  max-width: 1440px;
  margin: 0 auto;
  padding: clamp(30px, 3.8vw, 46px) 24px;
}`
);

// 2. Append Phase 2.4 Product Discovery Toolbar & Merchandising Styles
if (!css.includes('/* Phase 2.4 Product Discovery Toolbar & Merchandising */')) {
  const p24Styles = `
/* ============================================================================
   Phase 2.4 Product Discovery Toolbar & Merchandising
   ============================================================================ */

/* Section 4: Discovery Header & Visual Balance */
.product-discovery-section {
  background: #FCFBF9;
  border-bottom: 1px solid rgba(197, 160, 89, 0.15);
}
.discovery-header-row {
  margin-bottom: clamp(16px, 2vw, 24px);
}
.discovery-header-text .section-title {
  margin-bottom: 6px;
}
.discovery-header-text .section-subtitle {
  max-width: 640px;
}

/* Category Navigation Toolbar */
.discovery-nav-toolbar {
  display: flex;
  justify-content: center;
  align-items: center;
  margin: 0 auto clamp(20px, 2.5vw, 32px) auto;
  max-width: 1100px;
  position: relative;
}

.discovery-tabs-scroll {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: clamp(4px, 0.8vw, 10px);
  padding: 5px;
  background: #F4EFEB;
  border: 1px solid rgba(197, 160, 89, 0.28);
  border-radius: 32px;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none; /* Firefox */
  -ms-overflow-style: none; /* IE/Edge */
}

.discovery-tabs-scroll::-webkit-scrollbar {
  display: none; /* Chrome, Safari, Opera */
}

.discovery-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-sans);
  font-size: clamp(0.72rem, 0.82vw, 0.80rem);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  padding: 8px clamp(12px, 1.4vw, 20px);
  border: none;
  background: transparent;
  color: #55504A;
  border-radius: 26px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.22s cubic-bezier(0.25, 1, 0.5, 1);
  flex-shrink: 0;
  min-height: 38px;
  outline: none;
}

.discovery-tab:hover {
  color: #852229;
  background: rgba(133, 34, 41, 0.06);
}

.discovery-tab:focus-visible {
  outline: 2px solid #852229;
  outline-offset: 2px;
}

.discovery-tab.active,
.discovery-tab[aria-selected="true"] {
  background: #852229;
  color: #FFFFFF;
  box-shadow: 0 2px 8px rgba(133, 34, 41, 0.25);
}

@media (max-width: 768px) {
  .discovery-nav-toolbar {
    justify-content: flex-start;
    padding: 0 var(--spacing-container);
    margin-bottom: 20px;
  }
  .discovery-tabs-scroll {
    justify-content: flex-start;
    padding: 4px 6px;
    border-radius: 24px;
    width: 100%;
    -webkit-overflow-scrolling: touch;
  }
  .discovery-tab {
    padding: 7px 14px;
    font-size: 0.72rem;
    min-height: 34px;
  }
}

/* Seller Link on Product Cards */
.card-seller-link {
  color: var(--color-ink-muted);
  text-decoration: none;
  transition: color 0.2s ease;
}
.card-seller-link:hover {
  color: #852229;
  text-decoration: underline;
}

/* Authoritative Verified Guild Badge */
.verified-guild-tag {
  background: rgba(46, 125, 50, 0.10) !important;
  color: #2E7D32 !important;
  border: 1px solid rgba(46, 125, 50, 0.25) !important;
}
`;
  css += p24Styles;
  console.log('Successfully appended Phase 2.4 styles to public/app.css!');
}

fs.writeFileSync('public/app.css', css, 'utf8');
console.log('public/app.css written.');
