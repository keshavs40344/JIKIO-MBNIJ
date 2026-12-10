const fs = require('fs');

let js = fs.readFileSync('public/app.js', 'utf8');

// 1. Mobile Filter Toggle Function and Size Guide Functions
const helperFunctions = `
// ==========================================================================
// PHASE 3: CATALOG & PDP ENHANCEMENTS (Filters, Sizing & Modals)
// ==========================================================================
function toggleCatalogFilters() {
  const toolbar = document.getElementById('catalog-toolbar');
  const btn = document.getElementById('btn-toggle-filters');
  if (!toolbar) return;
  const isOpen = toolbar.classList.toggle('mobile-open');
  if (btn) {
    btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    btn.classList.toggle('active', isOpen);
  }
}

function openSizeGuideModal(tab) {
  const modal = document.getElementById('modal-size-guide');
  if (!modal) return;
  modal.style.display = 'flex';
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');

  // Auto-select tab matching current product category
  let targetTab = tab;
  if (!targetTab && state.activePdpProduct) {
    const catId = state.activePdpProduct.categoryId;
    if (catId === 'cat_footwear') targetTab = 'footwear';
    else if (catId === 'cat_men') targetTab = 'menswear';
    else if (catId === 'cat_ethnic' || catId === 'cat_accessories') targetTab = 'sarees';
    else targetTab = 'womenswear';
  }
  switchSizeGuideTab(targetTab || 'womenswear');
}

function closeSizeGuideModal() {
  const modal = document.getElementById('modal-size-guide');
  if (!modal) return;
  modal.style.display = 'none';
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
}

function switchSizeGuideTab(tabName) {
  document.querySelectorAll('.size-guide-tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
  });
  document.querySelectorAll('.size-guide-tab-content').forEach((pane) => {
    pane.style.display = pane.id === \`size-tab-\${tabName}\` ? 'block' : 'none';
  });
}
`;

// Insert helperFunctions if not present
if (!js.includes('function toggleCatalogFilters()')) {
  js = helperFunctions + '\n' + js;
  console.log('Added helperFunctions');
}

// 2. Update renderProductCardHtml(item)
const oldCardHtmlStart = 'function renderProductCardHtml(item) {';
const newCardHtml = `function renderProductCardHtml(item) {
  const prod = item.product;
  const primaryVariant = item.variants[0] || {};
  const isWishlisted = state.wishlist.includes(prod.id);
  const discountPct =
    primaryVariant.mrp && primaryVariant.price && primaryVariant.mrp > primaryVariant.price
      ? Math.round(((primaryVariant.mrp - primaryVariant.price) / primaryVariant.mrp) * 100)
      : 0;
  const mainImage = (prod.images && prod.images[0]) || '/assets/campaigns/campaign-sarees.jpg';
  const secondaryImage = (prod.images && prod.images[1]) || null;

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
          <span class="product-card-seller">by \${item.sellerStoreName}</span>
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

// Replace renderProductCardHtml in file
const regexCard = /function renderProductCardHtml\(item\) \{[\s\S]*?\n\}/;
if (regexCard.test(js)) {
  js = js.replace(regexCard, newCardHtml);
  console.log('Replaced renderProductCardHtml');
} else {
  console.log('Warning: could not find renderProductCardHtml');
}

// 3. Update renderPdpVariants() to handle color section visibility and Free Size label
const oldPdpVariants = `function renderPdpVariants() {
  const variants = state.activePdpVariants;
  const current = state.selectedVariant;
  if (!variants.length || !current) return;

  // Colors
  const colorsContainer = document.getElementById('pdp-color-swatches');
  const selectedColorLabel = document.getElementById('pdp-selected-color');
  if (selectedColorLabel) selectedColorLabel.textContent = current.colorName;

  // Unique colors
  const uniqueColors = Array.from(new Set(variants.map((v) => v.colorHex))).map((hex) => {
    return variants.find((v) => v.colorHex === hex);
  });

  if (colorsContainer) {
    colorsContainer.innerHTML = uniqueColors
      .map(
        (v) => \`
      <button class="color-swatch-btn \${v.colorHex === current.colorHex ? 'active' : ''}" 
        style="background: \${v.colorHex};" 
        title="\${v.colorName}"
        onclick="selectPdpColor('\${v.colorHex}')">
      </button>
    \`
      )
      .join('');
  }

  // Sizes for current color
  const sizesContainer = document.getElementById('pdp-size-pills');
  const selectedSizeLabel = document.getElementById('pdp-selected-size');
  if (selectedSizeLabel) selectedSizeLabel.textContent = current.sizeName;

  const colorVariants = variants.filter((v) => v.colorHex === current.colorHex);
  if (sizesContainer) {
    sizesContainer.innerHTML = colorVariants
      .map((v) => {
        const isSelected = v.id === current.id;
        const isOutOfStock = v.availableStock <= 0;
        return \`
        <button class="size-pill-btn \${isSelected ? 'active' : ''} \${isOutOfStock ? 'disabled' : ''}"
          \${isOutOfStock ? 'disabled' : ''}
          onclick="selectPdpVariant('\${v.id}')">
          \${v.sizeName}
        </button>
      \`;
      })
      .join('');
  }`;

const newPdpVariants = `function renderPdpVariants() {
  const variants = state.activePdpVariants;
  const current = state.selectedVariant;
  if (!variants.length || !current) return;

  // Colors
  const colorsSection = document.getElementById('pdp-colors-section');
  const colorsContainer = document.getElementById('pdp-color-swatches');
  const selectedColorLabel = document.getElementById('pdp-selected-color');
  if (selectedColorLabel) selectedColorLabel.textContent = current.colorName;

  // Unique colors
  const uniqueColors = Array.from(new Set(variants.map((v) => v.colorHex))).map((hex) => {
    return variants.find((v) => v.colorHex === hex);
  });

  if (colorsSection) {
    colorsSection.style.display = uniqueColors.length > 1 ? 'block' : 'none';
  }

  if (colorsContainer) {
    colorsContainer.innerHTML = uniqueColors
      .map(
        (v) => \`
      <button class="color-swatch-btn \${v.colorHex === current.colorHex ? 'active' : ''}" 
        style="background: \${v.colorHex};" 
        title="\${v.colorName}"
        aria-label="\${v.colorName}"
        onclick="selectPdpColor('\${v.colorHex}')">
      </button>
    \`
      )
      .join('');
  }

  // Sizes for current color
  const sizesContainer = document.getElementById('pdp-size-pills');
  const selectedSizeLabel = document.getElementById('pdp-selected-size');
  if (selectedSizeLabel) selectedSizeLabel.textContent = current.sizeName;

  const colorVariants = variants.filter((v) => v.colorHex === current.colorHex);
  const isFreeSize = colorVariants.length === 1 && (colorVariants[0].sizeName === 'Free Size' || colorVariants[0].size === 'Free Size');
  const sizeGuideBtn = document.getElementById('pdp-size-guide-btn');
  if (sizeGuideBtn) {
    sizeGuideBtn.textContent = isFreeSize ? 'Drape Specs' : 'Size Guide';
  }

  if (sizesContainer) {
    sizesContainer.innerHTML = colorVariants
      .map((v) => {
        const isSelected = v.id === current.id;
        const isOutOfStock = v.availableStock <= 0;
        return \`
        <button type="button" class="size-pill-btn \${isSelected ? 'active' : ''} \${isOutOfStock ? 'disabled' : ''}"
          \${isOutOfStock ? 'disabled' : ''}
          aria-label="\${v.sizeName} \${isOutOfStock ? '(Out of stock)' : ''}"
          onclick="selectPdpVariant('\${v.id}')">
          \${v.sizeName}
        </button>
      \`;
      })
      .join('');
  }`;

if (js.includes('const selectedColorLabel = document.getElementById(\'pdp-selected-color\');')) {
  // Let's use regex or safe replacement
  const regexVariants = /function renderPdpVariants\(\) \{[\s\S]*?if \(sizesContainer\) \{[\s\S]*?\.join\(''\);\s*\}/;
  if (regexVariants.test(js)) {
    js = js.replace(regexVariants, newPdpVariants);
    console.log('Updated renderPdpVariants');
  } else {
    console.log('Warning: could not match regexVariants');
  }
}

// 4. Double-click protection on handlePdpAddToBag, handlePdpBuyNow, quickAddProductToCart
const oldAddToCartSection = `async function handlePdpAddToBag() {
  if (!state.selectedVariant) return;
  await addVariantToCart(state.selectedVariant.id, state.pdpQuantity);
  showToast(\`Added \${state.activePdpProduct?.title} (\${state.selectedVariant.sizeName}) to your shopping bag.\`);
}

async function handlePdpBuyNow() {
  if (!state.selectedVariant) return;
  await addVariantToCart(state.selectedVariant.id, state.pdpQuantity);
  navigateTo('/checkout');
}`;

const newAddToCartSection = `let isPdpAddingToBag = false;

async function handlePdpAddToBag() {
  if (isPdpAddingToBag || !state.selectedVariant) return;
  const btn = document.getElementById('pdp-btn-add-bag');
  try {
    isPdpAddingToBag = true;
    if (btn) {
      btn.disabled = true;
      btn.style.opacity = '0.7';
    }
    await addVariantToCart(state.selectedVariant.id, state.pdpQuantity);
    showToast(\`Added \${state.activePdpProduct?.title} (\${state.selectedVariant.sizeName}) to your shopping bag.\`);
  } catch (err) {
    console.error('Error adding to bag:', err);
    showToast('Unable to add item to bag. Please try again.');
  } finally {
    isPdpAddingToBag = false;
    if (btn) {
      btn.disabled = false;
      btn.style.opacity = '1';
    }
  }
}

async function handlePdpBuyNow() {
  if (isPdpAddingToBag || !state.selectedVariant) return;
  const btn = document.getElementById('pdp-btn-buy-now');
  try {
    isPdpAddingToBag = true;
    if (btn) {
      btn.disabled = true;
      btn.style.opacity = '0.7';
    }
    await addVariantToCart(state.selectedVariant.id, state.pdpQuantity);
    navigateTo('/checkout');
  } catch (err) {
    console.error('Error in buy now:', err);
    showToast('Unable to proceed to checkout.');
  } finally {
    isPdpAddingToBag = false;
    if (btn) {
      btn.disabled = false;
      btn.style.opacity = '1';
    }
  }
}`;

if (js.includes('async function handlePdpAddToBag()')) {
  const regexPdpAdd = /async function handlePdpAddToBag\(\) \{[\s\S]*?async function handlePdpBuyNow\(\) \{[\s\S]*?navigateTo\('\/checkout'\);\s*\}/;
  if (regexPdpAdd.test(js)) {
    js = js.replace(regexPdpAdd, newAddToCartSection);
    console.log('Updated handlePdpAddToBag & handlePdpBuyNow');
  } else {
    console.log('Warning: could not match regexPdpAdd');
  }
}

// 5. Update quickAddProductToCart
const oldQuickAdd = `async function quickAddProductToCart(variantId) {
  await addVariantToCart(variantId, 1);
  showToast('Garment added to your curated shopping bag');
}`;

const newQuickAdd = `let isQuickAddingToBag = false;
async function quickAddProductToCart(variantId) {
  if (isQuickAddingToBag) return;
  try {
    isQuickAddingToBag = true;
    await addVariantToCart(variantId, 1);
    showToast('Garment added to your curated shopping bag');
  } catch (err) {
    console.error('Error in quick add:', err);
    showToast('Unable to add item to bag.');
  } finally {
    isQuickAddingToBag = false;
  }
}`;

if (js.includes(oldQuickAdd)) {
  js = js.replace(oldQuickAdd, newQuickAdd);
  console.log('Updated quickAddProductToCart');
}

// 6. Update renderActiveFilterChips to update #mobile-filter-count
const chipUpdateAnchor = "if (chips.length === 0) {";
const chipUpdateReplacement = `
  const mobileCountEl = document.getElementById('mobile-filter-count');
  if (mobileCountEl) {
    if (chips.length > 0) {
      mobileCountEl.textContent = chips.length;
      mobileCountEl.style.display = 'inline-flex';
    } else {
      mobileCountEl.style.display = 'none';
    }
  }

  if (chips.length === 0) {`;

if (js.includes(chipUpdateAnchor) && !js.includes('mobile-filter-count')) {
  js = js.replace(chipUpdateAnchor, chipUpdateReplacement);
  console.log('Updated renderActiveFilterChips with mobile-filter-count');
}

// 7. Update renderCatalogPage to update #mobile-sort-label
const sortUpdateAnchor = "if (countBadge) countBadge.textContent =";
const sortUpdateReplacement = `
    const sortLabels = {
      '': 'Featured Heirlooms',
      'price_asc': 'Price: Low to High',
      'price_desc': 'Price: High to Low',
      'newest': 'Newest Creations'
    };
    const mobileSortEl = document.getElementById('mobile-sort-label');
    if (mobileSortEl) {
      mobileSortEl.textContent = sortLabels[state.activeSort || ''] || 'Featured Heirlooms';
    }

    if (countBadge) countBadge.textContent =`;

if (js.includes(sortUpdateAnchor) && !js.includes('mobile-sort-label')) {
  js = js.replace(sortUpdateAnchor, sortUpdateReplacement);
  console.log('Updated renderCatalogPage with mobile-sort-label');
}

// 8. Update renderPdpRelatedProducts
const oldRelated = `async function renderPdpRelatedProducts(categoryId, currentId) {
  const container = document.getElementById('pdp-related-grid');
  if (!container) return;

  const matches = state.products.filter((p) => p.product.categoryId === categoryId && p.product.id !== currentId).slice(0, 3);
  if (matches.length === 0) {
    document.getElementById('pdp-related-section').style.display = 'none';
  } else {
    document.getElementById('pdp-related-section').style.display = 'block';
    container.innerHTML = matches.map((item) => renderProductCardHtml(item)).join('');
  }
}`;

const newRelated = `async function renderPdpRelatedProducts(categoryId, currentId) {
  const container = document.getElementById('pdp-related-grid');
  const section = document.getElementById('pdp-related-section');
  if (!container) return;

  const currentProd = state.activePdpProduct;
  let matches = state.products.filter((p) => p.product.categoryId === categoryId && p.product.id !== currentId);
  if (matches.length < 3 && currentProd && currentProd.fabricMaterial) {
    const fallback = state.products.filter((p) =>
      p.product.id !== currentId &&
      p.product.categoryId !== categoryId &&
      p.product.fabricMaterial === currentProd.fabricMaterial &&
      !matches.some((m) => m.product.id === p.product.id)
    );
    matches = matches.concat(fallback);
  }
  matches = matches.slice(0, 3);

  if (matches.length === 0) {
    if (section) section.style.display = 'none';
    container.innerHTML = '';
  } else {
    if (section) section.style.display = 'block';
    container.innerHTML = matches.map((item) => renderProductCardHtml(item)).join('');
  }
}`;

if (js.includes('async function renderPdpRelatedProducts')) {
  const regexRelated = /async function renderPdpRelatedProducts\(categoryId, currentId\) \{[\s\S]*?container\.innerHTML = matches\.map\(\(item\) => renderProductCardHtml\(item\)\)\.join\(''\);\s*\}\s*\}/;
  if (regexRelated.test(js)) {
    js = js.replace(regexRelated, newRelated);
    console.log('Updated renderPdpRelatedProducts');
  } else {
    console.log('Warning: could not match regexRelated');
  }
}

fs.writeFileSync('public/app.js', js, 'utf8');
console.log('public/app.js updated successfully.');
