const fs = require('fs');

let html = fs.readFileSync('public/index.html', 'utf8');

// 1. Mobile Filter Bar on #view-shop
const mobileFilterBarHtml = `      <!-- Mobile Filter Toggle Bar -->
      <div class="mobile-filter-bar mobile-only">
        <button type="button" class="btn-mobile-filter-toggle" id="btn-toggle-filters" onclick="toggleCatalogFilters()" aria-expanded="false" aria-controls="catalog-toolbar">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="21" x2="4" y2="14"></line><line x1="4" y1="10" x2="4" y2="3"></line><line x1="12" y1="21" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="3"></line><line x1="20" y1="21" x2="20" y2="16"></line><line x1="20" y1="12" x2="20" y2="3"></line><line x1="1" y1="14" x2="7" y2="14"></line><line x1="9" y1="8" x2="15" y2="8"></line><line x1="17" y1="16" x2="23" y2="16"></line></svg>
          <span>Filters &amp; Sort</span>
          <span class="active-filter-badge-count" id="mobile-filter-count" style="display: none;">0</span>
        </button>
        <span class="mobile-active-sort-label" id="mobile-sort-label">Featured Heirlooms</span>
      </div>

      <!-- Filters & Sorting Bar -->
      <div class="catalog-toolbar" id="catalog-toolbar">`;

if (html.includes('<!-- Filters & Sorting Bar -->\r\n      <div class="catalog-toolbar">')) {
  html = html.replace(
    '<!-- Filters & Sorting Bar -->\r\n      <div class="catalog-toolbar">',
    mobileFilterBarHtml
  );
  console.log('Applied 1. Mobile Filter Bar on #view-shop (CRLF)');
} else if (html.includes('<!-- Filters & Sorting Bar -->\n      <div class="catalog-toolbar">')) {
  html = html.replace(
    '<!-- Filters & Sorting Bar -->\n      <div class="catalog-toolbar">',
    mobileFilterBarHtml
  );
  console.log('Applied 1. Mobile Filter Bar on #view-shop (LF)');
} else {
  console.log('Warning: could not find catalog-toolbar marker');
}

// 2. Verified Delivery Copy on #view-product-detail
const unverifiedDelivery = 'Complimentary insured courier across India on orders over ₹2,999. Dispatched in archival wooden chest packaging within 24–48 business hours.';
const verifiedDelivery = 'Complimentary insured courier across India on orders over ₹2,999. Dispatched within 3 business days directly from the master weaver atelier.';

if (html.includes(unverifiedDelivery)) {
  html = html.replace(unverifiedDelivery, verifiedDelivery);
  console.log('Applied 2. Verified Delivery Copy');
} else {
  console.log('Warning: unverifiedDelivery not found');
}

// 3. Size Guide button id
if (html.includes('<button class="size-guide-btn" onclick="openSizeGuideModal()">Size Guide</button>')) {
  html = html.replace(
    '<button class="size-guide-btn" onclick="openSizeGuideModal()">Size Guide</button>',
    '<button type="button" class="size-guide-btn" id="pdp-size-guide-btn" onclick="openSizeGuideModal()">Size Guide</button>'
  );
  console.log('Applied 3. Size Guide button id');
}

// 4. Size Guide Modal
const sizeGuideModalHtml = `  <!-- Size Guide Modal -->
  <div class="modal-overlay" id="modal-size-guide" aria-hidden="true" role="dialog" style="display: none;">
    <div class="modal-container size-guide-modal-container">
      <div class="modal-header">
        <div>
          <span class="auth-pill-badge">Atelier Sizing</span>
          <h3 id="modal-size-guide-title" style="margin-top: 4px; font-family: var(--font-serif-display); font-size: 1.35rem;">Garment Sizing &amp; Measurement Guide</h3>
          <p style="font-size: 0.82rem; color: var(--color-ink-muted); margin: 4px 0 0 0;">All bespoke and handloom dimensions are measured in standard Indian garment metrics.</p>
        </div>
        <button type="button" class="modal-close-btn" onclick="closeSizeGuideModal()" aria-label="Close Size Guide">&times;</button>
      </div>

      <div class="size-guide-tabs-nav">
        <button type="button" class="size-guide-tab-btn active" data-tab="womenswear" onclick="switchSizeGuideTab('womenswear')">Women's Couture</button>
        <button type="button" class="size-guide-tab-btn" data-tab="menswear" onclick="switchSizeGuideTab('menswear')">Royal Menswear</button>
        <button type="button" class="size-guide-tab-btn" data-tab="footwear" onclick="switchSizeGuideTab('footwear')">Footwear (Mojaris)</button>
        <button type="button" class="size-guide-tab-btn" data-tab="sarees" onclick="switchSizeGuideTab('sarees')">Sarees &amp; Drapes</button>
      </div>

      <div class="size-guide-body modal-content-pad">
        <!-- Women's Couture Tab -->
        <div class="size-guide-tab-content" id="size-tab-womenswear">
          <table class="size-guide-table">
            <thead>
              <tr>
                <th>Size</th>
                <th>Bust (inches)</th>
                <th>Waist (inches)</th>
                <th>Hip (inches)</th>
                <th>Length (inches)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>S (Small)</strong></td>
                <td>34 – 36</td>
                <td>28 – 30</td>
                <td>36 – 38</td>
                <td>48</td>
              </tr>
              <tr>
                <td><strong>M (Medium)</strong></td>
                <td>36 – 38</td>
                <td>30 – 32</td>
                <td>38 – 40</td>
                <td>49</td>
              </tr>
              <tr>
                <td><strong>L (Large)</strong></td>
                <td>38 – 40</td>
                <td>32 – 34</td>
                <td>40 – 42</td>
                <td>50</td>
              </tr>
            </tbody>
          </table>
          <p class="size-note">Tailored with 2-inch side seam margins for effortless bespoke alterations.</p>
        </div>

        <!-- Royal Menswear Tab -->
        <div class="size-guide-tab-content" id="size-tab-menswear" style="display: none;">
          <table class="size-guide-table">
            <thead>
              <tr>
                <th>Size</th>
                <th>Chest (inches)</th>
                <th>Shoulder (inches)</th>
                <th>Sleeve (inches)</th>
                <th>Length (inches)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>38 (S)</strong></td>
                <td>38 – 40</td>
                <td>17.5</td>
                <td>24.5</td>
                <td>28.5</td>
              </tr>
              <tr>
                <td><strong>40 (M)</strong></td>
                <td>40 – 42</td>
                <td>18.5</td>
                <td>25.0</td>
                <td>29.5</td>
              </tr>
              <tr>
                <td><strong>42 (L)</strong></td>
                <td>42 – 44</td>
                <td>19.5</td>
                <td>25.5</td>
                <td>30.5</td>
              </tr>
            </tbody>
          </table>
          <p class="size-note">Bandhgalas feature structured royal chest padding and clean tailored shoulders.</p>
        </div>

        <!-- Footwear Tab -->
        <div class="size-guide-tab-content" id="size-tab-footwear" style="display: none;">
          <table class="size-guide-table">
            <thead>
              <tr>
                <th>Size (India / UK)</th>
                <th>EU Size</th>
                <th>US Size</th>
                <th>Foot Length (cm)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>UK 8</strong></td>
                <td>42</td>
                <td>9</td>
                <td>26.5 cm</td>
              </tr>
              <tr>
                <td><strong>UK 9</strong></td>
                <td>43</td>
                <td>10</td>
                <td>27.5 cm</td>
              </tr>
              <tr>
                <td><strong>UK 10</strong></td>
                <td>44</td>
                <td>11</td>
                <td>28.5 cm</td>
              </tr>
            </tbody>
          </table>
          <p class="size-note">Handcrafted pure leather mojaris naturally soften and mould to your foot shape after initial wear.</p>
        </div>

        <!-- Sarees & Drapes Tab -->
        <div class="size-guide-tab-content" id="size-tab-sarees" style="display: none;">
          <div class="drape-dimensions-box">
            <h4>Heirloom Handloom Saree Dimensions</h4>
            <p><strong>Standard Length:</strong> 5.50 metres (pure handloom silk body and elaborate pallu).</p>
            <p><strong>Blouse Fabric:</strong> 0.80 metres unstitched matching pure silk fabric included.</p>
            <p><strong>Width:</strong> 44 – 46 inches standard drape fall.</p>
            <hr style="margin: 12px 0; border: none; border-top: 1px solid var(--color-border);" />
            <h4>Mithila Silk Stole / Dupatta</h4>
            <p><strong>Dimensions:</strong> 2.20 metres length &times; 0.60 metres width.</p>
          </div>
        </div>
      </div>

      <div class="modal-footer" style="padding: 14px 24px; border-top: 1px solid var(--color-border); text-align: right;">
        <button type="button" class="btn btn-outline-dark" onclick="closeSizeGuideModal()">Close Guide</button>
      </div>
    </div>
  </div>\n\n`;

const targetModalAnchor = '  <!-- Product Quick View Modal Backdrop & Modal -->';
if (html.includes(targetModalAnchor) && !html.includes('id="modal-size-guide"')) {
  html = html.replace(targetModalAnchor, sizeGuideModalHtml + targetModalAnchor);
  console.log('Applied 4. Size Guide Modal');
} else {
  console.log('Warning: targetModalAnchor not found or already has modal-size-guide');
}

fs.writeFileSync('public/index.html', html, 'utf8');
console.log('public/index.html updated successfully.');
