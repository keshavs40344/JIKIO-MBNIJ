const fs = require('fs');

let js = fs.readFileSync('public/app.js', 'utf8');

const qvHelpers = `
let currentQuickViewVariantId = null;

function selectQuickViewVariant(variantId, price, mrp, btnEl) {
  currentQuickViewVariantId = variantId;
  document.querySelectorAll('.qv-size-pill').forEach((b) => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  const priceEl = document.querySelector('.quick-view-price');
  if (priceEl) priceEl.textContent = formatPrice(price);
  const mrpEl = document.querySelector('.quick-view-mrp');
  if (mrpEl) {
    if (mrp && mrp > price) {
      mrpEl.textContent = formatPrice(mrp);
      mrpEl.style.display = 'inline';
    } else {
      mrpEl.style.display = 'none';
    }
  }
  const discountEl = document.querySelector('.quick-view-discount');
  if (discountEl) {
    if (mrp && mrp > price) {
      const pct = Math.round(((mrp - price) / mrp) * 100);
      discountEl.textContent = \`\${pct}% OFF\`;
      discountEl.style.display = 'inline';
    } else {
      discountEl.style.display = 'none';
    }
  }
  const addBtn = document.getElementById('qv-btn-add-bag');
  if (addBtn) addBtn.textContent = \`Quick Add to Bag (\${formatPrice(price)})\`;
}

async function quickAddSelectedQuickViewVariant() {
  if (!currentQuickViewVariantId) return;
  await quickAddProductToCart(currentQuickViewVariantId);
}
`;

if (!js.includes('function selectQuickViewVariant(')) {
  js = qvHelpers + '\n' + js;
  console.log('Added qvHelpers');
}

// In openQuickView, add the variant selector markup and wire currentQuickViewVariantId
const oldQvAnchor = `<ul class="quick-view-craft-notes">
          <li><strong>Fabric:</strong> \${prod.fabricMaterial || 'Pure Silk Handloom'}</li>
          <li><strong>Craft Tradition:</strong> \${prod.brandClaim || 'Authentic Regional Weaver Guild'}</li>
          <li><strong>Occasion & Fit:</strong> \${prod.occasion || 'Festive'} • \${prod.fit || 'Tailored'}</li>
        </ul>`;

const newQvAnchor = `<ul class="quick-view-craft-notes">
          <li><strong>Fabric:</strong> \${prod.fabricMaterial || 'Pure Silk Handloom'}</li>
          <li><strong>Craft Tradition:</strong> \${prod.brandClaim || 'Authentic Regional Weaver Guild'}</li>
          <li><strong>Occasion & Fit:</strong> \${prod.occasion || 'Festive'} • \${prod.fit || 'Tailored'}</li>
        </ul>
        \${(item.variants && item.variants.length > 1) ? \`
          <div class="quick-view-variant-selector">
            <span class="quick-view-variant-label">Select Available Size / Cut:</span>
            <div class="quick-view-pills-row">
              \${item.variants.map((v, vIdx) => \`
                <button type="button" class="qv-size-pill \${vIdx === 0 ? 'active' : ''}" data-variant-id="\${v.id}" onclick="selectQuickViewVariant('\${v.id}', \${v.price}, \${v.mrp || 0}, this)">
                  \${v.sizeName || v.size}
                </button>
              \`).join('')}
            </div>
          </div>
        \` : ''}`;

if (js.includes(oldQvAnchor)) {
  js = js.replace(oldQvAnchor, newQvAnchor);
  console.log('Added variant selector to openQuickView');
}

// Replace the action button in openQuickView
const oldQvButton = `<button type="button" class="btn btn-outline-dark btn-block" onclick="quickAddProductToCart('\${primaryVariant.id}'); closeQuickView();">
            Quick Add to Bag (\${formatPrice(primaryVariant.price)})
          </button>`;

const newQvButton = `<button type="button" class="btn btn-outline-dark btn-block" id="qv-btn-add-bag" onclick="quickAddSelectedQuickViewVariant(); closeQuickView();">
            Quick Add to Bag (\${formatPrice(primaryVariant.price)})
          </button>`;

if (js.includes(oldQvButton)) {
  js = js.replace(oldQvButton, newQvButton);
  console.log('Replaced qv-btn-add-bag in openQuickView');
}

// Set currentQuickViewVariantId = primaryVariant.id inside openQuickView
const trackAnchor = 'trackRecentlyViewed(productId);';
const setVarAnchor = `trackRecentlyViewed(productId);
  currentQuickViewVariantId = (item.variants && item.variants[0]) ? item.variants[0].id : null;`;

if (js.includes(trackAnchor) && !js.includes('currentQuickViewVariantId =')) {
  js = js.replace(trackAnchor, setVarAnchor);
  console.log('Set currentQuickViewVariantId in openQuickView');
}

fs.writeFileSync('public/app.js', js, 'utf8');
console.log('Enhanced Quick View in public/app.js');
