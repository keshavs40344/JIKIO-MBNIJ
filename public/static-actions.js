// Static storefront actions: explicit allowlist, no eval or dynamic code compilation.
(() => {
  const actions = new Map([
    ["a0", () => navigateTo('/')],
    ["a1", () => toggleMobileNav(true)],
    ["a2", () => openSearchOverlay()],
    ["a3", () => closeSearchOverlay()],
    ["a4", () => selectCuratedSearch('Tussar Silk')],
    ["a5", () => selectCuratedSearch('Katan Silk')],
    ["a6", () => selectCuratedSearch('Bridal Lehenga')],
    ["a7", () => selectCuratedSearch('Bandhgala')],
    ["a8", () => selectCuratedSearch('Zardozi')],
    ["a9", () => selectCuratedSearch('Silk Stole')],
    ["a10", () => selectCuratedSearch('Chanderi')],
    ["a11", () => toggleMobileNav(false)],
    ["a12", () => openSearchOverlayFromDrawer()],
    ["a13", () => toggleDrawerAccordion('drawer-acc-women')],
    ["a14", () => toggleDrawerAccordion('drawer-acc-men')],
    ["a15", () => toggleDrawerAccordion('drawer-acc-bridal')],
    ["a16", () => toggleCarouselPause()],
    ["a17", () => clearRecentlyViewed()],
    ["a18", () => toggleCatalogFilters()],
    ["a19", () => clearAllFilters()],
    ["a20", () => openSizeGuideModal()],
    ["a21", () => decrementPdpQty()],
    ["a22", () => incrementPdpQty()],
    ["a23", () => handlePdpAddToBag()],
    ["a24", () => handlePdpBuyNow()],
    ["a25", () => handlePdpWishlistToggle()],
    ["a26", () => executeSearchPage()],
    ["a27", () => switchCustomerAuthMode('login')],
    ["a28", () => switchCustomerAuthMode('register')],
    ["a29", () => customerLogout()],
    ["a30", () => switchSellerSubRoute('orders')],
    ["a31", () => switchSellerSubRoute('catalogue')],
    ["a32", () => switchSellerSubRoute('inventory')],
    ["a33", () => switchSellerSubRoute('settlements')],
    ["a34", () => sellerLogout()],
    ["a35", () => openAddProductModal()],
    ["a36", () => switchAdminSubRoute('moderation')],
    ["a37", () => switchAdminSubRoute('categories')],
    ["a38", () => switchAdminSubRoute('sellers')],
    ["a39", () => switchAdminSubRoute('audit')],
    ["a40", () => switchAdminSubRoute('tax')],
    ["a41", () => switchAdminSubRoute('integrations')],
    ["a42", () => adminLogout()],
    ["a43", () => openAdminCategoryModal()],
    ["a44", () => loadAdminIntegrations()],
    ["a45", () => runPaytmConnectionTest()],
    ["a46", () => closeAddProductModal()],
    ["a47", () => closeAdminCategoryModal()],
    ["a48", () => closeCredentialModal()],
    ["a49", () => closeSizeGuideModal()],
    ["a50", () => switchSizeGuideTab('womenswear')],
    ["a51", () => switchSizeGuideTab('menswear')],
    ["a52", () => switchSizeGuideTab('footwear')],
    ["a53", () => switchSizeGuideTab('sarees')],
    ["a54", () => closeQuickView()],
    ["a55", () => scrollToTop()],
  ]);
  document.querySelectorAll("[data-jikio-action]").forEach(element => {
    const action = actions.get(element.getAttribute("data-jikio-action"));
    if (action) element.addEventListener("click", action);
  });
})();

// Bind remaining static form and input events without inline scripts.
(() => {
  const bindings = [
    ["b0", "submit", function(event) { handleOverlaySearchSubmit(event); }],
    ["b1", "input", function(event) { handleSearchOverlayInput(event); }],
    ["b2", "click", function(event) { filterHomepageCatalog('all', this); }],
    ["b3", "change", function(event) { sortHomepageCatalog(this.value); }],
    ["b4", "change", function(event) { onFilterChange(); }],
    ["b5", "keydown", function(event) { if(event.key==='Enter') executeSearchPage(); }],
    ["b6", "submit", function(event) { submitPatronOrder(event); }],
    ["b7", "submit", function(event) { handleCustomerLogin(event); }],
    ["b8", "submit", function(event) { handleCustomerRegister(event); }],
    ["b9", "submit", function(event) { submitReturnRequest(event); }],
    ["b10", "change", function(event) { populateReturnItems(); }],
    ["b11", "submit", function(event) { handleSellerLogin(event); }],
    ["b12", "submit", function(event) { handleAdminLogin(event); }],
    ["b13", "click", function(event) { openCredentialModal('paytm', 'Paytm Merchant Key'); }],
    ["b14", "submit", function(event) { savePaytmConfig(event); }],
    ["b15", "submit", function(event) { submitSellerProduct(event); }],
    ["b16", "change", function(event) { handleProductCategoryChange(); }],
    ["b17", "input", function(event) { updateSellerPricingPreview(); }],
    ["b18", "change", function(event) { updateSellerPricingPreview(); }],
    ["b19", "change", function(event) { toggleSellerDeliveryChargeInput(); }],
    ["b20", "submit", function(event) { submitAdminCategory(event); }],
    ["b21", "submit", function(event) { submitCredentialReplacement(event); }],
  ];
  for (const [id, event, handler] of bindings) {
    document.querySelectorAll('[data-jikio-event-' + event + '="' + id + '"]').forEach(element => {
      element.addEventListener(event, handler);
    });
  }
})();
