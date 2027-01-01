const fs = require('fs');

let js = fs.readFileSync('public/app.js', 'utf8');

// 1. Replace renderHomepageNewArrivals and filterHomepageCatalog
const oldArrivalsBlockRegex = /async function renderHomepageNewArrivals\(\) \{[\s\S]*?function filterHomepageCatalog\(category, btnEl\) \{[\s\S]*?container\.innerHTML = filtered\.map\(\(item\) => renderProductCardHtml\(item\)\)\.join\(''\);\s*\}/;

const newArrivalsBlock = `async function renderHomepageNewArrivals() {
  const container = document.getElementById('homepage-new-arrivals-grid');
  if (!container) return;

  try {
    if (!state.products || state.products.length === 0) {
      await loadAllProducts();
    }
    const arrivals = state.products || [];

    // Secondary action links point cleanly to /shop
    const desktopLink = document.getElementById('browse-full-catalog-link');
    if (desktopLink) desktopLink.textContent = 'Explore All Products →';
    const mobileLink = document.getElementById('mobile-view-all-link');
    if (mobileLink) mobileLink.textContent = 'Explore All Products →';

    // Customer-friendly category labels
    const friendlyCategoryNames = {
      'cat_ethnic': 'Sarees & Handlooms',
      'cat_wedding': 'Wedding & Occasionwear',
      'cat_women': "Women's Wear",
      'cat_men': "Men's Wear",
      'cat_footwear': 'Footwear',
      'cat_accessories': 'Accessories'
    };

    // Render filter tabs dynamically based on real active categories with products > 0
    const tabsContainer = document.getElementById('homepage-category-tabs-strip');
    if (tabsContainer) {
      // Hide categories with zero products (e.g. cat_kids)
      const activeCategories = (state.categories || []).filter(
        (c) => c.isActive !== false && c.productCount !== undefined && c.productCount > 0
      );
      const currentTab = state.homepageFilter || 'all';

      let tabsHtml = \`<button class="discovery-tab \${currentTab === 'all' ? 'active' : ''}" role="tab" aria-selected="\${currentTab === 'all' ? 'true' : 'false'}" tabindex="0" onclick="filterHomepageCatalog('all', this)">All Products</button>\`;

      for (const cat of activeCategories) {
        const label = friendlyCategoryNames[cat.id] || cat.name;
        const isSelected = currentTab === cat.id;
        tabsHtml += \`<button class="discovery-tab \${isSelected ? 'active' : ''}" role="tab" aria-selected="\${isSelected ? 'true' : 'false'}" tabindex="0" onclick="filterHomepageCatalog('\${cat.id}', this)">\${label}</button>\`;
      }
      tabsContainer.innerHTML = tabsHtml;
    }

    // Filter products if a tab is selected
    let displayed = arrivals;
    if (state.homepageFilter && state.homepageFilter !== 'all') {
      displayed = arrivals.filter((p) => p.product.categoryId === state.homepageFilter);
    }

    if (!displayed.length) {
      container.innerHTML = '<p class="text-center" style="grid-column: 1/-1; padding: 32px; color: var(--color-ink-muted);">No creations currently available in this curation.</p>';
      return;
    }
    container.innerHTML = displayed.map((item) => renderProductCardHtml(item)).join('');
  } catch (err) {
    console.error('Error rendering homepage product discovery:', err);
  }
}

function filterHomepageCatalog(category, btnEl) {
  state.homepageFilter = category;
  const tabs = document.querySelectorAll('.discovery-tab, .mp-tab');
  tabs.forEach((t) => {
    t.classList.remove('active');
    t.setAttribute('aria-selected', 'false');
  });
  if (btnEl) {
    btnEl.classList.add('active');
    btnEl.setAttribute('aria-selected', 'true');
  }

  const container = document.getElementById('homepage-new-arrivals-grid');
  if (!container) return;

  const allProducts = state.products || [];
  let filtered = allProducts;
  if (category !== 'all') {
    filtered = allProducts.filter((item) => item.product.categoryId === category);
  }

  if (!filtered.length) {
    container.innerHTML = \`<p class="text-center" style="grid-column: 1/-1; padding: 36px; color: var(--color-ink-muted);">No creations currently available in this curation.</p>\`;
    return;
  }

  container.innerHTML = filtered.map((item) => renderProductCardHtml(item)).join('');
}`;

if (oldArrivalsBlockRegex.test(js)) {
  js = js.replace(oldArrivalsBlockRegex, newArrivalsBlock);
  console.log('Successfully updated renderHomepageNewArrivals and filterHomepageCatalog in public/app.js!');
} else {
  console.warn('Could not match oldArrivalsBlockRegex');
}

// 2. Enhance seller link in renderProductCardHtml
const oldSellerSpan = '<span class="product-card-seller">by ${item.sellerStoreName}</span>';
const newSellerLink = `<span class="product-card-seller">\${prod.sellerId && item.sellerStoreName ? \`<a href="/seller/\${prod.sellerId}" class="card-seller-link" title="Visit \${item.sellerStoreName}">by \${item.sellerStoreName}</a>\` : (item.sellerStoreName ? \`by \${item.sellerStoreName}\` : '')}</span>`;

if (js.includes(oldSellerSpan)) {
  js = js.replace(oldSellerSpan, newSellerLink);
  console.log('Successfully updated seller link in product cards!');
}

// 3. Enhance verification check in renderHomepageGuilds
const oldGuildCardRegex = /const meta = guildMetadata\[seller\.id\][\s\S]*?<span class="guild-status-tag">Curated Guild<\/span>/;
const newGuildCard = `const meta = guildMetadata[seller.id] || {
            location: 'India Heritage Cluster',
            specialty: 'Artisanal Handloom Craft',
            artisanFocus: 'Master Artisan Collective',
            productsCount: 2,
            image: '/assets/campaigns/campaign-craft-storytelling.jpg',
          };
          const isVerified = seller.verificationStatus === 'APPROVED';
          const verificationTag = isVerified
            ? '<span class="guild-status-tag verified-guild-tag">✓ Verified Atelier</span>'
            : '<span class="guild-status-tag">Curated Guild</span>';`;

const oldGuildRenderRegex = /<span class="guild-status-tag">Curated Guild<\/span>/g;
if (js.includes('<span class="guild-status-tag">Curated Guild</span>')) {
  js = js.replace(
    'const meta = guildMetadata[seller.id] || {',
    `const isVerified = seller.verificationStatus === 'APPROVED';
          const verificationTag = isVerified
            ? '<span class="guild-status-tag verified-guild-tag">✓ Verified Atelier</span>'
            : '<span class="guild-status-tag">Curated Guild</span>';
          const meta = guildMetadata[seller.id] || {`
  );
  js = js.replace(
    '<span class="guild-status-tag">Curated Guild</span>',
    '${verificationTag}'
  );
  console.log('Successfully linked guild verification to authoritative seller.verificationStatus!');
}

fs.writeFileSync('public/app.js', js, 'utf8');
console.log('public/app.js written.');
