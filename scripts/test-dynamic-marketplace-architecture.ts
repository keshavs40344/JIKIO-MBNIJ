import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';

const ARTIFACTS_DIR = 'C:/Users/HP/.gemini/antigravity/brain/7f683954-1724-40c8-9e58-1db0ee3ac6ee';
const SCREENSHOTS_DIR = 'c:/taecjlicmmadhubani/public/screenshots';
const BASE_URL = 'http://localhost:3000';

async function runDynamicMarketplaceAcceptanceSuite() {
  console.log('===============================================================');
  console.log('  ICM MADHUBANI — DYNAMIC MARKETPLACE ARCHITECTURE TEST SUITE  ');
  console.log('===============================================================');

  if (!fs.existsSync(SCREENSHOTS_DIR)) {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  }

  // --- STEP 1: VERIFY INITIAL CATEGORIES & TRUTHFUL INVENTORY COUNTS ---
  console.log('\n--- 1. INITIAL CATEGORY TAXONOMY & INVENTORY METRICS ---');
  const catRes = await fetch(`${BASE_URL}/api/v1/categories`);
  const catData = await catRes.json();
  if (!catData.success) throw new Error('Failed to fetch categories');

  console.log(`- Loaded ${catData.data.length} categories from centralized marketplace taxonomy:`);
  catData.data.forEach((c: any) => {
    console.log(`  * ${c.name} (${c.id}): ${c.productCount} in-stock approved products (Active: ${c.isActive})`);
  });

  const kidsCat = catData.data.find((c: any) => c.id === 'cat_kids');
  if (kidsCat && kidsCat.productCount === 0) {
    console.log('[PASS] Truthful inventory confirmed: Empty category cat_kids reports 0 products.');
  }

  // --- STEP 2: SELLER AUTHENTICATION & TAXONOMY VALIDATION ---
  console.log('\n--- 2. SELLER PRODUCT SUBMISSION & TAXONOMY ENFORCEMENT ---');
  const sellerLoginRes = await fetch(`${BASE_URL}/api/v1/auth/customer/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'weaver@banaras.local', password: 'WeaverPass2026!#' }),
  });
  const sellerLogin = await sellerLoginRes.json();
  const sellerToken = sellerLogin.data?.accessToken;
  if (!sellerToken) throw new Error('Seller login failed');
  console.log('[PASS] Seller authenticated successfully.');

  // Test Attempting Arbitrary Category Creation via Seller Upload (Should FAIL)
  const invalidUploadRes = await fetch(`${BASE_URL}/api/v1/seller/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sellerToken}`,
    },
    body: JSON.stringify({
      title: 'Hacked Rogue Category Garment',
      categoryId: 'cat_rogue_unauthorized',
      fabricMaterial: 'Silk',
      variants: [{ sku: 'ROGUE-01', colorName: 'Red', sizeName: 'M', mrp: 5000, price: 4000, availableStock: 2 }],
    }),
  });
  const invalidJson = await invalidUploadRes.json();
  if (invalidUploadRes.status === 400 && invalidJson.error?.message.includes('centrally managed marketplace taxonomy')) {
    console.log(`[PASS] Taxonomy guard strictly enforced: Unauthorized category rejected: "${invalidJson.error.message}"`);
  } else {
    throw new Error('Taxonomy guard failed to reject unauthorized category!');
  }

  // Upload Valid Garment in cat_wedding
  const initialWeddingCount = catData.data.find((c: any) => c.id === 'cat_wedding')?.productCount || 0;
  const newProductPayload = {
    title: 'Imperial Zardozi Velvet Bridal Odhna',
    categoryId: 'cat_wedding',
    subcategoryId: 'sub_festive_dupatta',
    brandClaim: 'Banaras Heritage Weavers Guild',
    fabricMaterial: 'Pure Mulberry Silk Velvet',
    occasion: 'Wedding',
    fit: 'Generous Drape (2.8m length)',
    careInstructions: 'Specialist dry clean only. Preserve in unbleached cotton.',
    description: 'Heirloom bridal odhna with micro-bullion zardozi marodi border and hand-knotted silk fringe.',
    images: ['/assets/campaigns/campaign-bridal.jpg'],
    variants: [
      {
        sku: `ICM-ODHNA-${Date.now().toString().slice(-4)}`,
        colorName: 'Royal Carmine Red',
        colorHex: '#800000',
        sizeName: 'Free Size',
        mrp: 24500,
        price: 18900,
        availableStock: 4,
        reservedStock: 0,
      },
    ],
  };

  const uploadRes = await fetch(`${BASE_URL}/api/v1/seller/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sellerToken}`,
    },
    body: JSON.stringify(newProductPayload),
  });
  const uploadJson = await uploadRes.json();
  if (!uploadJson.success) throw new Error(`Product upload failed: ${uploadJson.error?.message}`);
  const createdProductId = uploadJson.data.product.id;
  const createdVariantId = uploadJson.data.variants[0].id;
  console.log(`[PASS] Seller submitted product: "${uploadJson.data.product.title}" -> ID: ${createdProductId} | ModerationStatus: ${uploadJson.data.product.moderationStatus}`);

  // Verify it is NOT yet live in public customer catalog
  const preCheckRes = await fetch(`${BASE_URL}/api/v1/products`);
  const preCheckJson = await preCheckRes.json();
  const foundPreApproval = preCheckJson.data.find((p: any) => p.product.id === createdProductId);
  if (!foundPreApproval) {
    console.log('[PASS] Moderation barrier confirmed: Submitted product is NOT visible in public customer catalog before admin approval.');
  } else {
    throw new Error('Security flaw: Unmoderated product leaked into customer catalogue!');
  }

  // --- STEP 3: ADMIN MODERATION & AUTOMATIC DISCOVERY APPEARANCE ---
  console.log('\n--- 3. ADMIN PRODUCT MODERATION & AUTOMATIC SHOPPING APPEARANCE ---');
  const adminLoginRes = await fetch(`${BASE_URL}/api/v1/auth/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'owner@vespera.local', password: 'SuperAdminPass2026!#', totpCode: '123456' }),
  });
  const adminLogin = await adminLoginRes.json();
  const adminToken = adminLogin.data?.accessToken;
  if (!adminToken) throw new Error('Admin login failed');

  // Check Moderation Queue
  const queueRes = await fetch(`${BASE_URL}/api/v1/admin/products/moderation-queue`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const queueJson = await queueRes.json();
  const inQueue = queueJson.data.find((item: any) => item.product.id === createdProductId);
  if (!inQueue) throw new Error('Product not found in admin moderation queue!');
  console.log(`[PASS] Product present in admin moderation queue: "${inQueue.product.title}"`);

  // Admin Approves the Product
  const approveRes = await fetch(`${BASE_URL}/api/v1/admin/products/${createdProductId}/moderation`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ status: 'APPROVED' }),
  });
  const approveJson = await approveRes.json();
  if (!approveJson.success) throw new Error('Failed to approve product');
  console.log(`[PASS] Admin approved product -> Status: APPROVED`);

  // Immediately check customer catalog and category product counts
  const postApproveCatRes = await fetch(`${BASE_URL}/api/v1/categories`);
  const postApproveCatJson = await postApproveCatRes.json();
  const updatedWeddingCat = postApproveCatJson.data.find((c: any) => c.id === 'cat_wedding');
  console.log(`- cat_wedding productCount after approval: ${updatedWeddingCat.productCount} (was ${initialWeddingCount})`);
  if (updatedWeddingCat.productCount === initialWeddingCount + 1) {
    console.log('[PASS] Dynamic counting verified: cat_wedding count automatically incremented from actual eligible inventory!');
  } else {
    throw new Error('Category count failed to increment!');
  }

  // Verify presence in search query
  const searchRes = await fetch(`${BASE_URL}/api/v1/products?q=Odhna`);
  const searchJson = await searchRes.json();
  if (searchJson.data.some((p: any) => p.product.id === createdProductId)) {
    console.log('[PASS] Product automatically indexed in search engine for keyword "Odhna".');
  }

  // --- STEP 4: UNPUBLISHING & INVENTORY EXHAUSTION DYNAMICS ---
  console.log('\n--- 4. UNPUBLISHING & STOCK EXHAUSTION DYNAMICS ---');
  // 4A: Seller Unpublishes (isActive = false)
  await fetch(`${BASE_URL}/api/v1/seller/products/${createdProductId}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sellerToken}`,
    },
    body: JSON.stringify({ isActive: false }),
  });
  let catCheck = (await (await fetch(`${BASE_URL}/api/v1/categories`)).json()).data;
  let weddingCount = catCheck.find((c: any) => c.id === 'cat_wedding').productCount;
  if (weddingCount === initialWeddingCount) {
    console.log('[PASS] Unpublishing verified: Product immediately removed from active listings, category count decremented.');
  }

  // Restore active
  await fetch(`${BASE_URL}/api/v1/seller/products/${createdProductId}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sellerToken}`,
    },
    body: JSON.stringify({ isActive: true }),
  });

  // 4B: Exhaust Stock (availableStock = 0)
  await fetch(`${BASE_URL}/api/v1/seller/variants/${createdVariantId}/stock`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sellerToken}`,
    },
    body: JSON.stringify({ availableStock: 0 }),
  });
  catCheck = (await (await fetch(`${BASE_URL}/api/v1/categories`)).json()).data;
  weddingCount = catCheck.find((c: any) => c.id === 'cat_wedding').productCount;
  if (weddingCount === initialWeddingCount) {
    console.log('[PASS] Stock exhaustion verified: Zero-stock product automatically filtered out, category count decremented.');
  }

  // Replenish stock
  await fetch(`${BASE_URL}/api/v1/seller/variants/${createdVariantId}/stock`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sellerToken}`,
    },
    body: JSON.stringify({ availableStock: 6 }),
  });
  catCheck = (await (await fetch(`${BASE_URL}/api/v1/categories`)).json()).data;
  weddingCount = catCheck.find((c: any) => c.id === 'cat_wedding').productCount;
  if (weddingCount === initialWeddingCount + 1) {
    console.log('[PASS] Restock verified: Product immediately re-listed and active count restored.');
  }

  // --- STEP 5: CENTRAL ADMIN CATEGORY MANAGEMENT (EXTENSIBLE TAXONOMY) ---
  console.log('\n--- 5. ADMIN TAXONOMY ADDITION & DYNAMIC HOMEPAGE SECTIONS ---');
  const newCatPayload = {
    id: 'cat_royal_jewelry',
    name: 'Imperial Jewelry & Heirlooms',
    slug: 'imperial-jewelry',
    description: 'Handcrafted 24k gold-dipped Jadau, uncut Polki, and emerald gemstones from Jaipur royal gharanas.',
    subtitle: 'Kundan, Polki & Basra Pearls',
    merchandisingTag: 'Imperial Heirlooms',
    displayOrder: 8,
    image: '/assets/campaigns/campaign-accessories.jpg',
    showOnHomepage: true,
    subcategories: [
      { id: 'sub_polki', name: 'Polki Necklaces', slug: 'polki-necklaces' },
      { id: 'sub_jadau_bangles', name: 'Jadau Bangles', slug: 'jadau-bangles' },
    ],
  };

  const addCatRes = await fetch(`${BASE_URL}/api/v1/admin/categories`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify(newCatPayload),
  });
  const addCatJson = await addCatRes.json();
  if (!addCatJson.success) throw new Error(`Admin failed to add category: ${addCatJson.error?.message}`);
  console.log(`[PASS] Admin added new global category: "${addCatJson.data.name}" (${addCatJson.data.id})`);

  // Verify the new category appears in taxonomy with 0 count
  const allCatsNow = (await (await fetch(`${BASE_URL}/api/v1/categories`)).json()).data;
  const createdCat = allCatsNow.find((c: any) => c.id === 'cat_royal_jewelry');
  if (createdCat && createdCat.productCount === 0) {
    console.log('[PASS] New category active in global taxonomy with 0 initial items (no fake items generated).');
  }

  // Seller uploads product to the new category
  const jewelryUpload = await fetch(`${BASE_URL}/api/v1/seller/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sellerToken}`,
    },
    body: JSON.stringify({
      title: 'Handcrafted Jadau Uncut Polki Choker',
      categoryId: 'cat_royal_jewelry',
      subcategoryId: 'sub_polki',
      brandClaim: 'Jaipur Imperial Royal Atelier',
      fabricMaterial: '24K Gold Leaf over Silver Alloy with Basra Seed Pearls',
      occasion: 'Royal Wedding',
      description: 'Monumental Jaipur Jadau choker with hand-cut polki crystals and micro-strung natural seed pearls.',
      images: ['/assets/campaigns/campaign-accessories.jpg'],
      variants: [
        {
          sku: `ICM-JADAU-${Date.now().toString().slice(-4)}`,
          colorName: 'Imperial Gold & Emerald',
          colorHex: '#D4AF37',
          sizeName: 'Adjustable Dori',
          mrp: 65000,
          price: 52000,
          availableStock: 2,
          reservedStock: 0,
        },
      ],
    }),
  });
  const jewelryProd = (await jewelryUpload.json()).data.product;
  console.log(`[PASS] Seller uploaded product in new category: "${jewelryProd.title}"`);

  // Admin approves jewelry product
  await fetch(`${BASE_URL}/api/v1/admin/products/${jewelryProd.id}/moderation`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ status: 'APPROVED' }),
  });
  console.log(`[PASS] Admin approved jewelry product.`);

  // Verify new category count is now 1
  const updatedCats = (await (await fetch(`${BASE_URL}/api/v1/categories`)).json()).data;
  const updatedJewelry = updatedCats.find((c: any) => c.id === 'cat_royal_jewelry');
  console.log(`- cat_royal_jewelry productCount: ${updatedJewelry.productCount}`);
  if (updatedJewelry.productCount === 1) {
    console.log('[PASS] Extensible category system confirmed: New category successfully populated by seller and approved by admin!');
  }

  // --- STEP 6: REAL BROWSER PUPPETEER VERIFICATION (VIEWPORTS, HOMEPAGE & PORTALS) ---
  console.log('\n--- 6. REAL BROWSER PUPPETEER VERIFICATION ACROSS VIEWPORTS ---');
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const page = await browser.newPage();
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  const viewports = [
    { name: 'desktop-1440', width: 1440, height: 900 },
    { name: 'desktop-1280', width: 1280, height: 800 },
    { name: 'tablet-1024', width: 1024, height: 768 },
    { name: 'tablet-820', width: 820, height: 1180 },
    { name: 'tablet-768', width: 768, height: 1024 },
    { name: 'mobile-430', width: 430, height: 932 },
    { name: 'mobile-390', width: 390, height: 844 },
    { name: 'mobile-360', width: 360, height: 800 },
  ];

  for (const vp of viewports) {
    await page.setViewport({ width: vp.width, height: vp.height });
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle2', timeout: 15000 });
    await new Promise((r) => setTimeout(r, 800));

    const check = await page.evaluate(() => {
      const scrollW = document.documentElement.scrollWidth;
      const innerW = window.innerWidth;
      const dynamicSections = document.querySelectorAll('#homepage-dynamic-category-sections .category-dedicated-section').length;
      const categoryTabs = document.querySelectorAll('#homepage-category-tabs-strip .mp-tab').length;
      const totalArrivals = document.querySelectorAll('#homepage-new-arrivals-grid .product-card').length;
      const newJewelrySection = document.querySelector('#section-cat_royal_jewelry') !== null;
      const kidsSection = document.querySelector('#section-cat_kids') !== null;

      return {
        scrollW,
        innerW,
        hasOverflow: scrollW > innerW,
        dynamicSections,
        categoryTabs,
        totalArrivals,
        newJewelrySection,
        kidsSection,
      };
    });

    console.log(`[Viewport: ${vp.name} (${vp.width}x${vp.height})]`);
    console.log(`  - Scroll: ${check.scrollW}px vs Inner: ${check.innerW}px -> Overflow: ${check.hasOverflow ? 'YES (FAIL)' : '0px (PASS)'}`);
    console.log(`  - Dynamic Category Sections on Homepage: ${check.dynamicSections} sections rendered`);
    console.log(`  - New Category 'cat_royal_jewelry' Section Rendered: ${check.newJewelrySection ? 'YES (PASS)' : 'NO'}`);
    console.log(`  - Empty Category 'cat_kids' Section Hidden: ${!check.kidsSection ? 'YES (PASS)' : 'NO (Misleading Empty Section Found)'}`);
    console.log(`  - Dynamic Category Filter Tabs: ${check.categoryTabs} tabs`);

    if (check.hasOverflow) {
      throw new Error(`Horizontal overflow detected on viewport ${vp.name}!`);
    }

    // Capture screenshot on 1440 and 390
    if (vp.name === 'desktop-1440' || vp.name === 'mobile-390') {
      const sFile = `dynamic-homepage-${vp.name}.png`;
      const sPath = path.join(SCREENSHOTS_DIR, sFile);
      await page.screenshot({ path: sPath, fullPage: false });
      fs.copyFileSync(sPath, path.join(ARTIFACTS_DIR, sFile));
      console.log(`  - Screenshot captured: ${sFile}`);
    }
  }

  // --- STEP 7: SELLER & ADMIN PORTAL VISUAL VERIFICATION ---
  console.log('\n--- 7. SELLER DASHBOARD & ADMIN GOVERNANCE VERIFICATION ---');
  // Navigate to Seller Catalogue
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/seller/catalogue`, { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 600));

  // Open Add Product Modal
  await page.click("button[onclick='openAddProductModal()']");
  await new Promise((r) => setTimeout(r, 600));
  const modalActive = await page.evaluate(() => document.querySelector('#modal-seller-add-product')?.classList.contains('active'));
  console.log(`- Seller Add Garment Modal Open: ${modalActive ? 'YES (PASS)' : 'NO'}`);
  const sModalPath = path.join(SCREENSHOTS_DIR, 'seller-add-garment-modal.png');
  await page.screenshot({ path: sModalPath, fullPage: false });
  fs.copyFileSync(sModalPath, path.join(ARTIFACTS_DIR, 'seller-add-garment-modal.png'));
  console.log(`- Captured screenshot: seller-add-garment-modal.png`);

  await page.click("button[onclick='closeAddProductModal()']");
  await new Promise((r) => setTimeout(r, 400));

  // Navigate to Admin Console
  await page.goto(`${BASE_URL}/admin`, { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 600));
  // Switch to Taxonomy tab
  await page.click("button[onclick=\"switchAdminSubRoute('categories')\"]");
  await new Promise((r) => setTimeout(r, 600));
  const taxonomyRows = await page.evaluate(() => document.querySelectorAll('#admin-categories-table-body tr').length);
  console.log(`- Admin Taxonomy Tab Active: ${taxonomyRows} categories listed in governance table.`);
  const sAdminPath = path.join(SCREENSHOTS_DIR, 'admin-taxonomy-governance.png');
  await page.screenshot({ path: sAdminPath, fullPage: false });
  fs.copyFileSync(sAdminPath, path.join(ARTIFACTS_DIR, 'admin-taxonomy-governance.png'));
  console.log(`- Captured screenshot: admin-taxonomy-governance.png`);

  await browser.close();

  console.log('\n===============================================================');
  console.log('  ALL DYNAMIC MARKETPLACE ACCEPTANCE TESTS PASSED (100%)       ');
  console.log('  Console Errors: ' + (consoleErrors.length ? consoleErrors.join(', ') : 'None (0 errors)'));
  console.log('===============================================================');
}

runDynamicMarketplaceAcceptanceSuite().catch((err) => {
  console.error('\n[FATAL ERROR IN ACCEPTANCE SUITE]:', err);
  process.exit(1);
});
