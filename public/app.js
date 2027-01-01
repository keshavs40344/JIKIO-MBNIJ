/**
 * ICM MADHUBANI (ISHANI COLLECTION MITHILA) — CLIENT APPLICATION (SPA)
 * High-Fashion Artisanal Marketplace & Bespoke Couture Engine.
 */

let hostStore = null;
let routeEpoch = 0;
let activeStore = new URLSearchParams(location.search).get('store') || '';
function shopCartKey() { return activeStore ? 'icm_cart_store_' + activeStore : 'icm_cart'; }
function readList(key) {
  try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value : []; }
  catch { return []; }
}
function writeList(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Session remains usable. */ }
}
function switchStore(slug) {
  if (activeStore !== slug) {
    activeStore = slug;
    selectedCoupon=undefined;
    state.cart = readList(shopCartKey());
    state.repricedCart = null;
    updateCartBadge();
  }
}
function scopedURL(href, store = activeStore) {
  if (!store) return href;
  const parts = href.split('?', 2);
  const query = new URLSearchParams(parts[1]);
  query.set('store', store);
  return parts[0] + '?' + query;
}
async function loadStorefrontHost() {
  try {
    const response = await fetch('/api/v1/storefront-context');
    if (response.status === 404) { hostStore = { unavailable: true }; return; }
    if (response.ok) hostStore = (await response.json()).data;
  } catch { /* Keep the existing path storefront available offline. */ }
}

// Global Application State
const state = {
  currentPath: '/',
  categories: [],
  products: [],
  activeAudience: '',
  activeCategory: '',
  activeSubcategory: '',
  activeOccasion: '',
  activeFabric: '',
  activePrice: '',
  activeSort: '',
  searchQuery: '',
  wishlist: readList('icm_wishlist'),
  cart: readList(shopCartKey()),
  repricedCart: null,
  activePdpProduct: null,
  activePdpVariants: [],
  selectedVariant: null,
  pdpQuantity: 1,
  customerToken: null,
  sellerToken: null,
  adminToken: null,
};

// Safe Currency Formatter (Guarantees authentic Rupee symbol)
function formatPrice(val) {
  return '₹' + Number(val || 0).toLocaleString('en-IN');
}

// Category circle image mapping
const categoryImages = {
  cat_ethnic: '/assets/campaigns/campaign-sarees.jpg',
  cat_wedding: '/assets/campaigns/campaign-bridal.jpg',
  cat_women: '/assets/campaigns/campaign-womens-couture.jpg',
  cat_men: '/assets/campaigns/campaign-menswear.jpg',
  cat_kids: '/assets/campaigns/campaign-craft-storytelling.jpg',
  cat_footwear: '/assets/campaigns/campaign-accessories.jpg',
  cat_accessories: '/assets/campaigns/campaign-accessories.jpg',
};

// --------------------------------------------------------------------------
// INITIALIZATION
// --------------------------------------------------------------------------
async function initApp() {
  await Promise.all([restoreCustomerSession(), loadCategories(), loadStorefrontHost()]);
  if (!hostStore && location.pathname !== '/') await loadAllProducts();

  renderHeaderSubbar();
  renderMobileQuickCategories();

  // Setup Global Link Interceptor (for client-side routing)
  setupLinkInterceptor();

  // Handle current URL route
  handleRoute(window.location.pathname, window.location.search);

  // Popstate listener (Back / Forward browser buttons)
  window.addEventListener('popstate', () => {
    handleRoute(window.location.pathname, window.location.search);
  });

  // Update badges
  updateWishlistBadge();
  updateCartBadge();
  updateAdminNavVisibility();
  initSpatialExperience();
  initBackToTop();
  initHeaderScroll();
  initMegaMenuHoverBuffer();
}

function initMegaMenuHoverBuffer() {
  const items = document.querySelectorAll('.has-megamenu');
  items.forEach((item) => {
    let timeoutId = null;
    const panel = item.querySelector('.megamenu-panel');

    const show = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      items.forEach((other) => {
        if (other !== item) {
          other.classList.remove('megamenu-open');
          other.querySelector('.nav-link')?.setAttribute('aria-expanded', 'false');
        }
      });
      item.classList.add('megamenu-open');
      const navLink = item.querySelector('.nav-link');
      if (navLink) navLink.setAttribute('aria-expanded', 'true');
    };

    const hide = () => {
      timeoutId = setTimeout(() => {
        item.classList.remove('megamenu-open');
        const navLink = item.querySelector('.nav-link');
        if (navLink) navLink.setAttribute('aria-expanded', 'false');
        timeoutId = null;
      }, 180);
    };

    item.addEventListener('focusin', show);
    item.addEventListener('focusout', event => {
      if (!item.contains(event.relatedTarget)) hide();
    });
    item.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      const link = item.querySelector('.nav-link');
      link?.focus();
      item.classList.remove('megamenu-open');
      link?.setAttribute('aria-expanded', 'false');
    });
    item.addEventListener('mouseenter', show);
    item.addEventListener('mouseleave', hide);
    if (panel) {
      panel.addEventListener('mouseenter', show);
      panel.addEventListener('mouseleave', hide);
    }
  });
}

function initHeaderScroll() {
  const header = document.getElementById('site-header');
  if (!header) return;

  const onScroll = () => {
    if (window.scrollY > 20) {
      header.classList.add('scrolled');
    } else {
      header.classList.remove('scrolled');
    }
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

// Setup Link Interceptor for SPA navigation
function setupLinkInterceptor() {
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a');
    if (!link) return;

    const href = link.getAttribute('href');
    if (
      href &&
      href.startsWith('/') &&
      !href.startsWith('/api/') &&
      !href.startsWith('//') &&
      !link.hasAttribute('target') &&
      !link.hasAttribute('download')
    ) {
      e.preventDefault();
      navigateTo(href);
    }
  });
}

// Navigate function
function navigateTo(url, push = true) {
  if (/^\/(cart|checkout|wishlist|search)(?:\?|$)/.test(url)) url = scopedURL(url);
  if (push && url !== window.location.pathname + window.location.search) {
    history.pushState(null, '', url);
  }
  const route = handleRoute(window.location.pathname, window.location.search);
  window.scrollTo({ top: 0, behavior: 'auto' });
  return route;
}

// --------------------------------------------------------------------------
// CLIENT-SIDE ROUTER DISPATCHER
// --------------------------------------------------------------------------
// Page markup is fetched only for the active route. Privileged templates are never public assets.
function routeView(pathname, portal, matchShop) {
  if (hostStore?.unavailable || matchShop || (hostStore && (pathname === '/' || pathname === '/shop' || pathname === '/brands' || pathname.startsWith('/category/') || pathname.startsWith('/seller/')))) return 'view-seller-store';
  if (portal && !state[portal + 'Token']) return 'view-sign-in';
  if (pathname === '/' || pathname === '' || pathname === '/atelier') return 'view-home';
  if (pathname === '/brands') return 'view-brands';
  if (pathname.startsWith('/seller/')) return portal === 'seller' ? 'view-seller' : 'view-seller-store';
  if (pathname.startsWith('/product/')) return 'view-product-detail';
  if (pathname === '/search') return 'view-search';
  if (pathname === '/wishlist') return 'view-wishlist';
  if (pathname === '/cart') return 'view-cart';
  if (pathname === '/checkout') return 'view-checkout';
  if (pathname === '/account') return 'view-account';
  if (pathname === '/account/orders') return 'view-account-orders';
  if (pathname.startsWith('/account/orders/')) return 'view-account-order-detail';
  if (pathname === '/account/returns') return 'view-account-returns';
  if (pathname.startsWith('/admin')) return 'view-admin';
  return 'view-shop';
}
const loadedPortalBundles = new Set();
async function ensurePortalBundle(portal, token) {
  if (loadedPortalBundles.has(portal)) return true;
  const response = await fetch('/api/v1/ui/bundles/' + portal, {
    headers: { Authorization: 'Bearer ' + token }, cache: 'no-store',
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) state[portal + 'Token'] = null;
    throw new Error('Workspace could not load.');
  }
  const code = await response.text();
  if (token !== state[portal + 'Token']) return false;
  if (loadedPortalBundles.has(portal)) return true;
  // This is trusted, same-origin server-owned UI code, not customer-provided content.
  const script = document.createElement('script');
  script.textContent = code;
  document.head.append(script);
  script.remove();
  if (portal === 'admin' ? typeof switchAdminSubRoute !== 'function' : typeof switchSellerSubRoute !== 'function') throw new Error('Workspace initialization failed.');
  loadedPortalBundles.add(portal);
  return true;
}
async function ensurePageView(id, portal) {
  if (document.getElementById(id)) return true;
  const token = portal ? state[portal + 'Token'] : null;
  const response = await fetch('/api/v1/ui/views/' + encodeURIComponent(id), {
    headers: token ? { Authorization: 'Bearer ' + token } : {}, cache: 'no-store',
  });
  if (!response.ok) {
    if ((response.status === 401 || response.status === 403) && portal) {
      state[portal + 'Token'] = null;
      if (portal === 'customer') saveCustomerSession(null);
    }
    throw new Error('Unable to load this page.');
  }
  const markup = await response.text();
  if (portal && token !== state[portal + 'Token']) return false;
  if ((id === 'view-admin' || id === 'view-seller') && !await ensurePortalBundle(portal, token)) return false;
  if (document.getElementById(id)) return true;
  const template = document.createElement('template');
  template.innerHTML = markup;
  const main = template.content.querySelector('main');
  if (!main || main.id !== id) throw new Error('Invalid page response.');
  document.getElementById('route-view-mount').append(template.content);
  if (id === 'view-product-detail') initProductReviewView();
  if (id === 'view-admin') { initOwnerReviewView(); initOwnerModeView(); }
  if (id === 'view-admin' || id === 'view-account-returns' || id === 'view-account-order-detail') initReturnViews();
  return true;
}
function displayRouteError() {
  document.querySelectorAll('.page-view, .portal-view').forEach(el => { el.classList.remove('active'); el.style.display = 'none'; });
  document.getElementById('route-load-error').hidden = false;
}

async function handleRoute(pathname, search) {
  state.currentPath = pathname;
  const epoch = ++routeEpoch;
  const searchParams = new URLSearchParams(search);
  const matchShop = pathname.match(/^\/shops\/([a-z0-9_-]+)\/?$/i);
  switchStore(hostStore?.storeSlug || matchShop?.[1] || searchParams.get('store') || '');
  document.body.classList.toggle('seller-shop-host', Boolean(hostStore));

  const portal = getRoutePortal(pathname);
  const id = routeView(pathname, portal, matchShop);
  // Stop playback immediately, even while a lazy route is loading or denied.
  document.getElementById('piece-video')?.replaceChildren();
  document.getElementById('colour-results')?.replaceChildren();
  const colourStatus=document.getElementById('colour-status');
  if(colourStatus)colourStatus.textContent='';
  if (id !== 'view-home') {
    stopCampaignCarousel();
    stopEditorialVideo();
  }
  document.getElementById('route-load-error').hidden = true;
  try {
    if (!await ensurePageView(id, id === 'view-sign-in' ? null : portal) || epoch !== routeEpoch) return;
  } catch {
    if (epoch !== routeEpoch) return;
    if (portal && !state[portal + 'Token']) { await showPortalSignIn(portal); return; }
    displayRouteError(); return;
  }

  // Hide all page views
  document.querySelectorAll('.page-view, .portal-view').forEach((el) => {
    el.classList.remove('active');
    el.style.display = 'none';
  });

  if (hostStore?.unavailable) {
    activateView('view-seller-store');
    document.getElementById('seller-profile-name').textContent = 'Storefront unavailable';
    return;
  }
  if (matchShop || (hostStore && (pathname === '/' || pathname === '/shop' || pathname === '/brands' || pathname.startsWith('/category/') || pathname.startsWith('/seller/')))) {
    activateView('view-seller-store');
    await renderSellerStorefrontPage(hostStore?.storeSlug || matchShop[1]);
    return;
  }

  if (portal && !state[`${portal}Token`]) {
    await showPortalSignIn(portal);
    return;
  }

  // Hide internal banner notice by default
  const noticeEl = document.getElementById('internal-portal-notice');
  if (noticeEl) noticeEl.style.display = 'none';

  // 1. Homepage: /
  if (pathname === '/' || pathname === '') {
    activateView('view-home');
    loadEditorialVideo();
    document.title = 'IKIO | Indian fashion and independent shops';
    const loaded = await loadAllProducts();
    if (epoch !== routeEpoch) return;
    renderHeaderSubbar();
    renderMobileQuickCategories();
    await renderHomepageNewArrivals();
    if (loaded === false) {
      highlightsRequest++;
      document.getElementById('homepage-new-arrivals-grid').innerHTML =
        '<p role="alert">The collection could not load. <button type="button" class="btn btn-outline-dark" onclick="navigateTo(&quot;/&quot;,false)">Try again</button></p>';
    }
    await renderRecentlyViewed();
    initScrollReveals();
    return;
  }

  // 2. Shop Directory: /shop
  if (pathname === '/shop') {
    activateView('view-shop');
    document.title = 'All Handcrafted Collections — ICM Madhubani';
    state.activeAudience = searchParams.get('audience') || '';
    state.activeCategory = searchParams.get('category') || '';
    state.activeSubcategory = searchParams.get('subcategory') || '';
    state.activeOccasion = searchParams.get('occasion') || '';
    state.activeFabric = searchParams.get('fabric') || '';
    state.activePrice = searchParams.get('price') || '';
    state.activeSort = searchParams.get('sort') || '';
    renderCatalogPage();
    return;
  }

  // Dedicated Audience Landing Pages: /women, /men, /kids (with subcategory support)
  if (pathname === '/women' || pathname.startsWith('/women/')) {
    activateView('view-shop');
    state.activeAudience = 'WOMEN';
    state.activeCategory = searchParams.get('category') || '';
    const subSlug = pathname.replace('/women', '').replace(/^\//, '').replace(/\/$/, '');
    state.activeSubcategory = subSlug || searchParams.get('subcategory') || '';
    state.activeOccasion = searchParams.get('occasion') || '';
    state.activeFabric = searchParams.get('fabric') || '';
    state.activePrice = searchParams.get('price') || '';
    state.activeSort = searchParams.get('sort') || '';
    document.title = "Women's Royal Couture & Handlooms — ICM Madhubani";
    renderCatalogPage();
    return;
  }

  if (pathname === '/men' || pathname.startsWith('/men/')) {
    activateView('view-shop');
    state.activeAudience = 'MEN';
    state.activeCategory = searchParams.get('category') || '';
    const subSlug = pathname.replace('/men', '').replace(/^\//, '').replace(/\/$/, '');
    state.activeSubcategory = subSlug || searchParams.get('subcategory') || '';
    state.activeOccasion = searchParams.get('occasion') || '';
    state.activeFabric = searchParams.get('fabric') || '';
    state.activePrice = searchParams.get('price') || '';
    state.activeSort = searchParams.get('sort') || '';
    document.title = "Men's Royal Heritage & Tailoring — ICM Madhubani";
    renderCatalogPage();
    return;
  }

  if (pathname === '/kids' || pathname.startsWith('/kids/')) {
    activateView('view-shop');
    state.activeAudience = 'KIDS';
    state.activeCategory = searchParams.get('category') || '';
    const subSlug = pathname.replace('/kids', '').replace(/^\//, '').replace(/\/$/, '');
    state.activeSubcategory = subSlug || searchParams.get('subcategory') || '';
    state.activeOccasion = searchParams.get('occasion') || '';
    state.activeFabric = searchParams.get('fabric') || '';
    state.activePrice = searchParams.get('price') || '';
    state.activeSort = searchParams.get('sort') || '';
    document.title = "Kids & Heirloom Heritage Wear — ICM Madhubani";
    renderCatalogPage();
    return;
  }

  // Virtual Atelier Route: /atelier
  if (pathname === '/atelier') {
    activateView('view-home');
    loadEditorialVideo();
    document.title = 'Virtual Bespoke Atelier — ICM Madhubani';
    await loadCategories();
    await loadAllProducts();
    initCampaignCarousel();
    const atelierEl = document.getElementById('virtual-atelier');
    if (atelierEl) {
      setTimeout(() => atelierEl.scrollIntoView({ behavior: 'smooth' }), 100);
    }
    return;
  }

  // 3. Category & Subcategory: /category/:slug or /category/:catSlug/:subSlug
  if (pathname.startsWith('/category/')) {
    const raw = pathname.replace('/category/', '').replace(/\/$/, '');
    const parts = raw.split('/');
    activateView('view-shop');
    state.activeAudience = searchParams.get('audience') || '';
    state.activeCategory = parts[0] || '';
    state.activeSubcategory = parts[1] || searchParams.get('subcategory') || '';
    state.activeOccasion = searchParams.get('occasion') || '';
    state.activeFabric = searchParams.get('fabric') || '';
    state.activePrice = searchParams.get('price') || '';
    state.activeSort = searchParams.get('sort') || '';
    const cat = state.categories.find((c) => c.id === state.activeCategory || c.slug === state.activeCategory);
    const catName = cat ? cat.name : 'Artisanal Category';
    document.title = `${catName} — ICM Madhubani`;
    renderCatalogPage();
    return;
  }

  // 4. Occasion: /occasion/:slug
  if (pathname.startsWith('/occasion/')) {
    const slug = pathname.replace('/occasion/', '').replace(/\/$/, '');
    activateView('view-shop');
    state.activeCategory = '';
    state.activeOccasion = slug.charAt(0).toUpperCase() + slug.slice(1);
    document.title = `${state.activeOccasion} Royal Edit — ICM Madhubani`;
    renderCatalogPage();
    return;
  }

  // 5. Brands & Guilds Directory: /brands
  if (pathname === '/brands') {
    activateView('view-brands');
    document.title = 'Curated Master Artisan Guilds — ICM Madhubani';
    renderBrandsDirectoryPage();
    return;
  }

  // 6. Dedicated Seller Atelier: /seller/:slug
  if (pathname.startsWith('/seller/')) {
    const slug = pathname.replace('/seller/', '').replace(/\/$/, '');
    // Check if it's a seller internal workspace route
    if (sellerPortalPages.has(slug)) {
      activateView('view-seller');
      document.title = 'Artisan & Seller Partner Portal — ICM Madhubani';
      if (noticeEl) {
        noticeEl.style.display = 'flex';
        document.getElementById('portal-notice-text').textContent = 'Artisan & Seller Partner Workspace Active • Authenticated Portal';
      }
      const approved = state.sellerRole === 'APPROVED_SELLER';
      document.querySelector('#view-seller .portal-nav-tabs').style.display = approved ? '' : 'none';
      switchSellerSubRoute(approved && slug !== 'onboarding' && slug !== 'verification' ?
        (slug === 'login' ? 'orders' : slug) : 'onboarding');
      return;
    }

    activateView('view-seller-store');
    switchStore(hostStore?.storeSlug || slug);
    renderSellerStorefrontPage(slug);
    return;
  }

  // 7. Dedicated Product Detail Page: /product/:slug
  if (pathname.startsWith('/product/')) {
    const slug = pathname.replace('/product/', '').replace(/\/$/, '');
    activateView('view-product-detail');
    renderProductDetailPage(slug);
    return;
  }

  // 8. Search Results: /search
  if (pathname === '/search') {
    activateView('view-search');
    const q = searchParams.get('q') || '';
    state.searchQuery = q;
    document.title = q ? `Search: "${q}" — ICM Madhubani` : 'Search Handcrafted Archives — ICM Madhubani';
    renderSearchPage(q, Number(searchParams.get("offset") || 0));
    return;
  }

  // 9. Wishlist: /wishlist
  if (pathname === '/wishlist') {
    activateView('view-wishlist');
    if(syncActive)await refreshSyncedWishlist();
    if(epoch!==routeEpoch)return;
    document.title = 'Your Saved Wishlist — ICM Madhubani';
    const status = document.getElementById('saved-status');
    document.getElementById('wishlist-products-grid').replaceChildren();
    document.getElementById('saved-report').replaceChildren();
    document.getElementById('saved-filter').replaceChildren();
    document.getElementById('saved-filter').disabled = true;
    document.getElementById('wishlist-empty-state').style.display = 'none';
    document.getElementById('wishlist-page-count').textContent = '—';
    status.textContent = 'Loading saved pieces…';
    const loaded = await loadAllProducts();
    if (epoch !== routeEpoch) return;
    status.textContent = loaded ? '' : 'Could not load saved pieces. Reload to retry.';
    if (loaded) renderWishlistPage();
    return;
  }

  // 10. Shopping Bag: /cart
  if (pathname === '/cart') {
    activateView('view-cart');
    document.title = 'Your Shopping Bag — ICM Madhubani';
    renderCartPage();
    return;
  }

  // 11. Checkout: /checkout
  if (pathname === '/checkout') {
    activateView('view-checkout');
    document.title = 'Secure Patron Checkout — ICM Madhubani';
    renderCheckoutPage();
    return;
  }

  // 12. Account Overview: /account
  if (pathname === '/account') {
    activateView('view-account');
    document.title = 'Patron Atelier Dashboard — ICM Madhubani';
    renderAccountOverview();
    return;
  }

  // 13. Account Orders: /account/orders
  if (pathname === '/account/orders') {
    activateView('view-account-orders');
    document.title = 'Order History & Tracking — ICM Madhubani';
    renderAccountOrders();
    return;
  }

  // 14. Account Order Detail: /account/orders/:id
  if (pathname.startsWith('/account/orders/')) {
    const orderId = pathname.replace('/account/orders/', '').replace(/\/$/, '');
    activateView('view-account-order-detail');
    document.title = `Order ${orderId} — ICM Madhubani`;
    renderAccountOrderDetail(orderId);
    return;
  }

  // 15. Account Returns: /account/returns
  if (pathname === '/account/returns') {
    activateView('view-account-returns');
    document.title = 'Your returns — ICM Madhubani';
    loadOrderReturns('customer');
    return;
  }

  // 16. Admin Console: /admin & /admin/:sub
  if (pathname.startsWith('/admin')) {
    activateView('view-admin');
    document.title = 'Platform Owner Governance Console — ICM Madhubani';
    if (noticeEl) {
      noticeEl.style.display = 'flex';
      document.getElementById('portal-notice-text').textContent = 'Platform Owner Governance Console • Multi-Factor Authenticated';
    }
    const sub = pathname.replace('/admin', '').replace(/^\//, '') || 'moderation';
    switchAdminSubRoute(sub);
    return;
  }

  // Fallback 404: Redirect to shop
  activateView('view-shop');
  document.title = 'All Handcrafted Collections — ICM Madhubani';
  renderCatalogPage();
}

function activateView(viewId) {
  const el = document.getElementById(viewId);
  if (el) {
    el.classList.add('active');
    el.style.display = 'block';
  }
}

// --------------------------------------------------------------------------
// SESSION & AUTH SETUP
// --------------------------------------------------------------------------
const sellerPortalPages = new Set(['onboarding', 'verification', 'catalogue', 'inventory', 'orders', 'dispatch', 'returns', 'settlements', 'login']);

function getRoutePortal(pathname) {
  if (pathname === '/account' || pathname.startsWith('/account/')) return 'customer';
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return 'admin';
  if (pathname.startsWith('/seller/') && sellerPortalPages.has(pathname.slice(8).replace(/\/$/, ''))) return 'seller';
  return null;
}

const customerSessionKey = 'icm_patron_token';
function saveCustomerSession(token) {
  syncEpoch++;
  if(syncActive)syncMode(false);
  pendingDemoOrder = undefined;
  try {
    if (token) sessionStorage.setItem(customerSessionKey, token);
    else sessionStorage.removeItem(customerSessionKey);
  } catch { /* Sign-in remains usable in the current page. */ }
}

async function restoreCustomerSession() {
  try {
    const token = sessionStorage.getItem(customerSessionKey);
    if (!token) return;
    const response = await fetch('/api/v1/customer/profile', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 401 || response.status === 403) {
      saveCustomerSession(null);
      return;
    }
    if (!response.ok) return;
    const result = await response.json();
    if (result.data?.role === 'CUSTOMER') {
      state.customerToken = token;
      state.customerEmail = result.data.email;
    } else {
      saveCustomerSession(null);
    }
  } catch {
    // Sign-in remains available after an interrupted session check.
  }
}

async function showPortalSignIn(portal) {
  const epoch = routeEpoch;
  try { if (!await ensurePageView("view-sign-in", null) || epoch !== routeEpoch) return; }
  catch { if (epoch === routeEpoch) displayRouteError(); return; }
  document.getElementById("route-load-error").hidden = true;
  document.querySelectorAll('.page-view, .portal-view').forEach((view) => {
    view.classList.remove('active');
    view.style.display = 'none';
  });
  document.getElementById('internal-portal-notice').style.display = 'none';
  const form = document.getElementById('portal-sign-in');
  form.reset();
  form.dataset.portal = portal;
  const label = { customer: 'Customer', seller: 'Seller', admin: 'Admin' }[portal];
  document.title = `${label} sign in — ICM Madhubani`;
  document.getElementById('sign-in-title').textContent = `${label} sign in`;
  document.getElementById('sign-in-status').textContent = '';
  document.getElementById('sign-in-mfa').hidden = portal !== 'admin';
  form.elements.totpCode.required = portal === 'admin';
  document.getElementById('sign-in-register').hidden = portal === 'admin';
  activateView('view-sign-in');
  form.elements.email.focus();
}

async function submitPortalSignIn(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const portal = form.dataset.portal;
  const path = window.location.pathname;
  const status = document.getElementById('sign-in-status');
  const inputs = new FormData(form);
  const credentials = { email: inputs.get('email'), password: inputs.get('password') };
  if (portal === 'admin') credentials.totpCode = inputs.get('totpCode');

  const buttons = form.querySelectorAll('button');
  buttons.forEach((button) => { button.disabled = true; });
  status.textContent = '';
  try {
    const post = async (route) => {
      const response = await fetch(`/api/v1/auth/${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || 'Unable to sign in.');
      return result.data;
    };
    if (event.submitter?.value === 'register' && portal !== 'admin') await post('customer/register');
    const { accessToken, user } = await post(portal === 'admin' ? 'admin/login' : 'customer/login');
    if (portal === 'customer' && user.role !== 'CUSTOMER') {
      await fetch('/api/v1/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } });
      throw new Error('Use the seller workspace to sign in to your seller account.');
    }
    state[`${portal}Token`] = accessToken;
    if (portal === 'seller') state.sellerRole = user.role;
    if (portal === 'customer') {
      state.customerEmail = user.email;
      saveCustomerSession(accessToken);
    }
    form.reset();
    updateAdminNavVisibility();
    if (window.location.pathname === path) {
      handleRoute(path, window.location.search);
      if (path === '/checkout') showToast('Signed in. Review your order to continue.');
    }
  } catch (error) {
    status.textContent = error.message;
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

async function signOutPortal(portal) {
  const token = state[`${portal}Token`];
  state[`${portal}Token`] = null;
  if (portal === 'seller' && typeof resetSellerPageBuilder === 'function') resetSellerPageBuilder();
  if (portal === 'customer') {
    saveCustomerSession(null);
    state.customerEmail = '';
  }
  // Hide private views immediately; discard the mounted DOM and any in-flight work on reload.
  for (const id of ['view-account','view-account-orders','view-account-order-detail','view-account-returns','view-admin','view-seller']) {
    const view = document.getElementById(id);
    if (view) view.remove();
  }
  try {
    const response = await fetch('/api/v1/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) });
    if (!response.ok && response.status !== 401) throw new Error('Revocation not confirmed');
  } catch {
    window.alert('Signed out on this device. Server session revocation could not be confirmed; the token will expire.');
  }
  window.location.reload();
}

// --------------------------------------------------------------------------
// DATA FETCHERS
// --------------------------------------------------------------------------
async function loadCategories() {
  try {
    const res = await fetch('/api/v1/categories');
    const json = await res.json();
    if (json.success) {
      state.categories = json.data;
      syncCategoryNavigationCounts();
      renderCategoryDiscovery(state.categories);
      return;
    }
    throw new Error('Category list is unavailable');
  } catch (err) {
    if (!state.categories.length) renderCategoryDiscovery(null);
    console.error('Error loading categories:', err);
  }
}

let catalogueSequence = 0;
async function loadAllProducts() {
  const sequence = ++catalogueSequence;
  const epoch = routeEpoch;
  const scope = activeStore;
  try {
    const res = await fetch(scopedURL('/api/v1/products'));
    const json = await res.json();
    if (sequence !== catalogueSequence || scope !== activeStore || epoch !== routeEpoch) return;
    if (!res.ok || !json.success || !Array.isArray(json.data)) throw new Error('Catalogue unavailable');
    state.products = json.data;
    return true;
  } catch (err) {
    if (sequence !== catalogueSequence || scope !== activeStore || epoch !== routeEpoch) return;
    state.products = [];
    return false;
  }
}

// --------------------------------------------------------------------------
// PAGE 1: HOMEPAGE RENDERERS
// --------------------------------------------------------------------------
const categoryMetadata = {
  cat_ethnic: {
    title: 'Sarees & Handlooms',
    subtitle: 'Mithila Tussar & Banarasi Weaves',
    image: '/assets/campaigns/campaign-sarees.jpg',
    link: '/category/cat_ethnic',
  },
  cat_wedding: {
    title: 'Bridal & Festive',
    subtitle: 'Mulberry Lehengas & Brocades',
    image: '/assets/campaigns/campaign-bridal.jpg',
    link: '/category/cat_wedding',
  },
  cat_men: {
    title: 'Royal Menswear',
    subtitle: 'Tussar Bandhgalas & Tailored Jackets',
    image: '/assets/campaigns/campaign-menswear.jpg',
    link: '/category/cat_men',
  },
  cat_women: {
    title: "Women's Couture",
    subtitle: 'Chanderi Zari Angrakhas & Silks',
    image: '/assets/campaigns/campaign-womens-couture.jpg',
    link: '/category/cat_women',
  },
  cat_footwear: {
    title: 'Mojaris & Footwear',
    subtitle: 'Handcrafted Zardozi Leather Shoes',
    image: '/assets/campaigns/campaign-accessories.jpg',
    link: '/category/cat_footwear',
  },
  cat_accessories: {
    title: 'Stoles & Bags',
    subtitle: 'Handpainted Pure Silk Stoles',
    image: '/assets/campaigns/campaign-accessories.jpg',
    link: '/category/cat_accessories',
  },
};

function renderHeaderSubbar() {
  const container = document.getElementById('header-nav-subbar-links');
  if (!container) return;

  const totalCount = (state.products || []).length;
  const activeCategories = (state.categories || []).filter((c) => c.isActive !== false);

  const allActive = !state.activeCategory || state.currentPath === '/shop';
  let html = `<a href="/shop" class="subbar-link ${allActive ? 'active' : ''}">All Collections (${totalCount})</a>`;

  for (const cat of activeCategories) {
    const isCatActive = state.activeCategory === cat.id;
    html += `<a href="/category/${encodeURIComponent(cat.id)}" class="subbar-link ${isCatActive ? 'active' : ''}">${escapeHtml(cat.name)}</a>`;
  }

  html += `<a href="/brands" class="subbar-link">Artisan Guilds</a>`;


  container.innerHTML = html;
}

function renderCategoryDiscovery(categories) {
  const grid = document.getElementById('category-discovery-grid');
  if (!grid) return;
  grid.setAttribute('aria-busy', 'false');
  grid.replaceChildren();
  if (!categories) {
    const label = document.createElement('p');
    label.setAttribute('role', 'status');
    label.textContent = 'Could not load the category list.';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Retry categories';
    retry.addEventListener('click', async () => {
      retry.disabled = true;
      grid.setAttribute('aria-busy', 'true');
      await loadCategories();
      renderHeaderSubbar();
      renderMobileQuickCategories();
      if (!state.categories.length) grid.querySelector('button')?.focus();
      else grid.querySelector('a')?.focus();
    });
    grid.append(label, retry);
    return;
  }
  const active = categories.filter(category => category.isActive !== false);
  if (!active.length) { grid.textContent = 'No categories are published yet.'; return; }
  for (const [index, category] of active.entries()) {
    const link = document.createElement('a');
    link.className = 'category-discovery-card';
    link.href = '/category/' + encodeURIComponent(category.id);
    const number = document.createElement('span');
    number.className = 'category-discovery-number';
    number.setAttribute('aria-hidden', 'true');
    number.textContent = String(index + 1).padStart(2, '0');
    const name = document.createElement('strong');
    name.textContent = category.name;
    const detail = document.createElement('small');
    const count = category.productCount;
    detail.textContent = !Number.isInteger(count) ? 'Browse category' : count === 0 ? 'No listings yet' : count + (count === 1 ? ' listing' : ' listings');
    const arrow = document.createElement('span');
    arrow.className = 'category-discovery-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';
    link.append(number, name, detail, arrow);
    grid.append(link);
  }
}

function renderMobileQuickCategories() {
  const container = document.getElementById('mobile-quick-categories-container');
  if (!container) return;

  const totalCount = (state.products || []).length;
  const activeCategories = (state.categories || []).filter((c) => c.isActive !== false);

  const allActive = !state.activeCategory || state.currentPath === '/shop';
  let html = `<a href="/shop" class="quick-cat-chip ${allActive ? 'active' : ''}">All (${totalCount})</a>`;

  for (const cat of activeCategories) {
    const isCatActive = state.activeCategory === cat.id;
    const shortName = escapeHtml(cat.name);
    const count = cat.productCount !== undefined ? cat.productCount : 0;
    html += `<a href="/category/${encodeURIComponent(cat.id)}" class="quick-cat-chip ${isCatActive ? 'active' : ''}">${shortName} (${count})</a>`;
  }

  html += `<a href="/brands" class="quick-cat-chip chip-guild">Guilds (3)</a>`;

  container.innerHTML = html;
}

function renderCategoryPillars() {
  const container = document.getElementById('category-pillars-container');
  if (!container) return;

  const activeCategories = (state.categories || []).filter(
    (c) => c.isActive !== false && c.showOnHomepage !== false
  );

  container.innerHTML = activeCategories
    .map((cat) => {
      const img = cat.image || '/assets/campaigns/campaign-accessories.jpg';
      const subtitle = cat.subtitle || 'Artisanal Collection';
      const countNote = cat.productCount !== undefined ? ` • ${cat.productCount} Handcrafted Items` : '';
      return `
      <a href="/category/${cat.id}" class="category-editorial-card">
        <div class="category-card-media">
          <img src="${img}" alt="${cat.name}" loading="lazy">
          <div class="category-card-overlay"></div>
        </div>
        <div class="category-card-content">
          <span class="category-card-kicker">${subtitle}${countNote}</span>
          <h3 class="category-card-title">${cat.name}</h3>
          <span class="category-card-cta">
            Explore Collection
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
          </span>
        </div>
      </a>
    `;
    })
    .join('');
}

const guildMetadata = {
  seller_mithila_guild: {
    location: 'Jitwarpur, Madhubani, Bihar',
    specialty: 'Handpainted Tussar Silks & Freehand Kohbar Art',
    artisanFocus: 'Generational Mithila Women Collective',
    productsCount: 2,
    image: '/assets/campaigns/campaign-sarees.jpg',
  },
  seller_banaras_heritage: {
    location: 'Chowk, Varanasi, Uttar Pradesh',
    specialty: 'Katan Silk Handloom Sarees & Chanderi Zari',
    artisanFocus: 'Master Pit-Loom Weaver Guild',
    productsCount: 2,
    image: '/assets/campaigns/campaign-womens-couture.jpg',
  },
  seller_jaipur_royal: {
    location: 'Johari Bazaar, Jaipur, Rajasthan',
    specialty: 'Royal Bandhgalas, Bridal Lehengas & Zardozi Mojaris',
    artisanFocus: 'Imperial Bespoke Atelier',
    productsCount: 3,
    image: '/assets/campaigns/campaign-menswear.jpg',
  },
};

// --------------------------------------------------------------------------
// EDITORIAL FASHION CAMPAIGN HERO CAROUSEL ENGINE (PHASE 1.2)
// --------------------------------------------------------------------------
let carouselTimer = null;
let carouselCurrentIndex = 0;
let carouselTotalSlides = 5;
const CAROUSEL_INTERVAL_MS = 5500;
let carouselIsPaused = false;

function initCampaignCarousel() {
  const carouselEl = document.getElementById('hero-campaign-carousel');
  if (!carouselEl) return;

  const slides = carouselEl.querySelectorAll('.campaign-slide');
  if (!slides || slides.length === 0) return;
  carouselTotalSlides = slides.length;

  // Wire buttons and interactive listeners only once
  if (!carouselEl.dataset.initialized) {
    carouselEl.dataset.initialized = 'true';

    const prevBtn = document.getElementById('carousel-prev-btn');
    const nextBtn = document.getElementById('carousel-next-btn');

    if (prevBtn) {
      prevBtn.addEventListener('click', (e) => {
        e.preventDefault();
        prevCampaignSlide();
        resetCampaignTimer();
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', (e) => {
        e.preventDefault();
        nextCampaignSlide();
        resetCampaignTimer();
      });
    }

    // Dots indicator clicks
    const dots = carouselEl.querySelectorAll('.carousel-dot');
    dots.forEach((dot) => {
      dot.addEventListener('click', (e) => {
        e.preventDefault();
        const targetIndex = parseInt(dot.getAttribute('data-slide-to') || '0', 10);
        goToCampaignSlide(targetIndex);
        resetCampaignTimer();
      });
    });

    // Pause on mouseenter, resume on mouseleave
    carouselEl.addEventListener('mouseenter', () => {
      pauseCampaignCarousel();
    });
    carouselEl.addEventListener('mouseleave', () => {
      resumeCampaignCarousel();
    });

    // Pause on focusin, resume on focusout (accessibility)
    carouselEl.addEventListener('focusin', () => {
      pauseCampaignCarousel();
    });
    carouselEl.addEventListener('focusout', () => {
      resumeCampaignCarousel();
    });

    // Pause when document tab is hidden
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        pauseCampaignCarousel();
      } else {
        resumeCampaignCarousel();
      }
    });

    // Keyboard navigation when carousel is focused
    carouselEl.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prevCampaignSlide();
        resetCampaignTimer();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nextCampaignSlide();
        resetCampaignTimer();
      }
    });

    // Touch Swipe handling for mobile & tablet
    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartTime = 0;

    carouselEl.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches[0]) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchStartTime = Date.now();
        pauseCampaignCarousel();
      }
    }, { passive: true });

    carouselEl.addEventListener('touchend', (e) => {
      if (e.changedTouches && e.changedTouches[0]) {
        const touchEndX = e.changedTouches[0].clientX;
        const touchEndY = e.changedTouches[0].clientY;
        const deltaX = touchEndX - touchStartX;
        const deltaY = touchEndY - touchStartY;
        const duration = Date.now() - touchStartTime;

        // Ensure horizontal swipe
        if (Math.abs(deltaX) > 40 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2 && duration < 600) {
          if (deltaX < 0) {
            nextCampaignSlide();
          } else {
            prevCampaignSlide();
          }
          resetCampaignTimer();
        } else {
          resumeCampaignCarousel();
        }
      }
    }, { passive: true });
  }

  // Set initial slide state & start auto rotation
  goToCampaignSlide(carouselCurrentIndex, false);
  startCampaignTimer();
}

function goToCampaignSlide(index, animateProgress = true) {
  const carouselEl = document.getElementById('hero-campaign-carousel');
  if (!carouselEl) return;

  const slides = carouselEl.querySelectorAll('.campaign-slide');
  const dots = carouselEl.querySelectorAll('.carousel-dot');
  if (!slides || slides.length === 0) return;

  if (index < 0) index = slides.length - 1;
  if (index >= slides.length) index = 0;
  carouselCurrentIndex = index;

  slides.forEach((slide, i) => {
    if (i === carouselCurrentIndex) {
      slide.classList.add('active');
      slide.setAttribute('aria-hidden', 'false');
    } else {
      slide.classList.remove('active');
      slide.setAttribute('aria-hidden', 'true');
    }
  });

  dots.forEach((dot, i) => {
    if (i === carouselCurrentIndex) {
      dot.classList.add('active');
      dot.setAttribute('aria-selected', 'true');
    } else {
      dot.classList.remove('active');
      dot.setAttribute('aria-selected', 'false');
    }
  });

  // Reset & animate progress bar
  const progressBar = document.getElementById('carousel-progress-bar');
  if (progressBar) {
    progressBar.style.transition = 'none';
    progressBar.style.width = '0%';
    if (animateProgress && !carouselIsPaused) {
      void progressBar.offsetWidth; // trigger reflow
      progressBar.style.transition = `width ${CAROUSEL_INTERVAL_MS}ms linear`;
      progressBar.style.width = '100%';
    }
  }
}

function nextCampaignSlide() {
  goToCampaignSlide(carouselCurrentIndex + 1);
}

function prevCampaignSlide() {
  goToCampaignSlide(carouselCurrentIndex - 1);
}

function startCampaignTimer() {
  stopCampaignCarousel();
  carouselIsPaused = false;

  // Don't auto-rotate if reduced motion preferred
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }

  const progressBar = document.getElementById('carousel-progress-bar');
  if (progressBar) {
    progressBar.style.transition = 'none';
    progressBar.style.width = '0%';
    void progressBar.offsetWidth;
    progressBar.style.transition = `width ${CAROUSEL_INTERVAL_MS}ms linear`;
    progressBar.style.width = '100%';
  }

  carouselTimer = setTimeout(() => {
    nextCampaignSlide();
    startCampaignTimer();
  }, CAROUSEL_INTERVAL_MS);
}

function pauseCampaignCarousel() {
  carouselIsPaused = true;
  if (carouselTimer) {
    clearTimeout(carouselTimer);
    carouselTimer = null;
  }
  const progressBar = document.getElementById('carousel-progress-bar');
  if (progressBar) {
    const computedWidth = window.getComputedStyle(progressBar).width;
    progressBar.style.transition = 'none';
    progressBar.style.width = computedWidth;
  }
}

let carouselUserPaused = false;

function resumeCampaignCarousel() {
  if (carouselUserPaused) return;
  if (!carouselIsPaused) return;
  carouselIsPaused = false;
  startCampaignTimer();
}

function resetCampaignTimer() {
  stopCampaignCarousel();
  startCampaignTimer();
}

function stopCampaignCarousel() {
  if (carouselTimer) {
    clearTimeout(carouselTimer);
    carouselTimer = null;
  }
  const progressBar = document.getElementById('carousel-progress-bar');
  if (progressBar) {
    progressBar.style.transition = 'none';
    progressBar.style.width = '0%';
  }
}

function toggleCarouselPause() {
  const btn = document.getElementById('carousel-play-pause-btn');
  const iconPause = btn ? btn.querySelector('.icon-pause') : null;
  const iconPlay = btn ? btn.querySelector('.icon-play') : null;

  if (carouselUserPaused) {
    carouselUserPaused = false;
    resumeCampaignCarousel();
    if (btn) {
      btn.setAttribute('aria-label', 'Pause automatic slide rotation');
      btn.setAttribute('title', 'Pause automatic rotation');
    }
    if (iconPause) iconPause.style.display = 'block';
    if (iconPlay) iconPlay.style.display = 'none';
  } else {
    carouselUserPaused = true;
    pauseCampaignCarousel();
    if (btn) {
      btn.setAttribute('aria-label', 'Resume automatic slide rotation');
      btn.setAttribute('title', 'Resume automatic rotation');
    }
    if (iconPause) iconPause.style.display = 'none';
    if (iconPlay) iconPlay.style.display = 'block';
  }
}

async function renderHomepageCategoryGrids() {
  const container = document.getElementById('homepage-dynamic-category-sections');
  if (!container) return;

  try {
    if (!state.products || state.products.length === 0) {
      await loadAllProducts();
    }
    const products = state.products || [];
    const activeCategories = (state.categories || []).filter(
      (c) => c.isActive !== false && c.showOnHomepage !== false
    );

    let html = '';

    for (const cat of activeCategories) {
      const categoryProducts = products.filter((p) => p.product.categoryId === cat.id);

      // Requirement 3: If a category has no eligible products, do not display a misleading product grid or false count.
      if (categoryProducts.length === 0) {
        continue; // Hide empty category section from customer storefront
      }

      const tag = cat.merchandisingTag || 'Artisanal Looms';
      html += `
      <section class="section-wrapper category-dedicated-section" id="section-${cat.id}">
        <div class="section-header-row">
          <div>
            <span class="section-badge">${tag}</span>
            <h2 class="section-title">${cat.name}</h2>
            <p class="section-subtitle">${cat.description}</p>
          </div>
          <a href="/category/${cat.id}" class="btn-link-gold desktop-only">View All ${cat.name} (${categoryProducts.length}) →</a>
        </div>
        <div class="product-cards-grid product-grid" id="category-grid-${cat.id}">
          ${categoryProducts.map((item) => renderProductCardHtml(item)).join('')}
        </div>
        <div class="text-center mobile-only" style="margin-top: 20px;">
          <a href="/category/${cat.id}" class="btn btn-outline-gold w-100">View All ${cat.name} (${categoryProducts.length}) →</a>
        </div>
      </section>
      `;
    }

    container.innerHTML = html;
  } catch (err) {
    console.error('Error rendering dynamic homepage category grids:', err);
  }
}

let homeHighlights;
let highlightsRequest = 0;

async function loadHomeHighlights() {
  const request = ++highlightsRequest;
  try {
    const response = await fetch('/api/v1/discovery/highlights');
    if (!response.ok) return;
    const { data } = await response.json();
    if (request !== highlightsRequest || location.pathname !== '/' || activeStore) return;
    homeHighlights = data;
    renderHomeDiscovery();
  } catch {
    // The catalogue already displays arrivals while highlights are unavailable.
  }
}

function priceBand(price) {
  if (!Number.isFinite(price)) return '';
  if (price < 5000) return 'under_5000';
  if (price < 15000) return '5000_15000';
  if (price < 30000) return '15000_30000';
  return 'above_30000';
}

function styleStories(rows) {
  const available=rows.filter(row=>row.product.marketplaceListed!==false && Number.isFinite(listingPrice(row)));
  const themes=[
    ['cat_ethnic','cat_footwear','The drape and the shoe','Try the shoes before setting the hem. Keep the pleats just clear of the floor when you walk.'],
    ['cat_women','cat_accessories','A lighter layer','Let a stole fall over one shoulder to keep the neckline visible. Pick up a small detail from the print in your accessories.'],
    ['cat_wedding','cat_footwear','After the ceremony','Pair an occasion piece with flats for the evening. Check the length again if you change heel height.'],
    ['cat_men','cat_accessories','A finishing touch','Keep the lines of a tailored jacket visible. Try a single accent at the collar or wrist.']
  ];
  return themes.flatMap(([a,b,title,copy])=>{
    const lead=available.find(row=>row.product.categoryId===a);
    const accent=available.find(row=>row.product.categoryId===b);
    return lead&&accent?[{lead,accent,title,copy}]:[];
  });
}
function renderStyleJournal(rows) {
  const journal=document.getElementById('style-journal');
  if(!journal)return;
  const stories=activeStore?[]:styleStories(rows);
  journal.hidden=!stories.length;
  journal.replaceChildren();
  if(!stories.length)return;
  const article=document.createElement('article');
  const nav=document.createElement('div');
  nav.setAttribute('role','group');
  nav.setAttribute('aria-label','Choose a styling story');
  journal.append(nav,article);
  function piece(row){
    const anchor=document.createElement('a');
    anchor.href='/product/'+encodeURIComponent(row.product.slug);
    const picture=document.createElement('img');
    picture.src=productImage(row.product.images?.[0]);
    picture.alt='';picture.loading='lazy';picture.decoding='async';
    const text=document.createElement('span');
    text.textContent=row.product.title+' · From '+formatPrice(listingPrice(row));
    anchor.append(picture,text);
    return anchor;
  }
  function show(index){
    const {lead,accent,title,copy}=stories[index];
    [...nav.children].forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
    const intro=document.createElement('div');
    const eyebrow=document.createElement('small');
    eyebrow.textContent='IKIO  /  STYLE JOURNAL     '+(index+1)+' OF '+stories.length;
    const heading=document.createElement('h2');
    heading.textContent=title;
    const body=document.createElement('p');
    body.textContent=copy;
    const price=document.createElement('strong');
    price.textContent='Two pieces from '+formatPrice(listingPrice(lead)+listingPrice(accent));
    const note=document.createElement('p');
    note.textContent='Sold separately. Select sizes and colours on each product page.';
    intro.append(eyebrow,heading,body,price,note);
    article.replaceChildren(intro,piece(lead),piece(accent));
  }
  stories.forEach((story,index)=>{
    const button=document.createElement('button');
    button.type='button';button.textContent=story.title;
    button.onclick=()=>show(index);
    nav.append(button);
  });
  article.setAttribute('aria-live','polite');
  show(0);
}

function renderPriceEdits(rows) {
  const nav = document.getElementById('price-edits');
  if (!nav) return;
  nav.replaceChildren();
  const counts = new Map();
  for (const row of rows) {
    const band = priceBand(listingPrice(row));
    counts.set(band,(counts.get(band)||0)+1);
  }
  for (const [key,label] of [['under_5000','Below ₹5,000'],['5000_15000','₹5,000 to under ₹15,000'],
      ['15000_30000','₹15,000 to under ₹30,000'],['above_30000','₹30,000 and up']]) {
    if (!counts.get(key)) continue;
    const link = document.createElement('a');
    link.href = scopedURL('/shop?price='+key);
    link.textContent = label+' ('+counts.get(key)+')';
    nav.append(link);
  }
  nav.hidden = !nav.childElementCount;
}

function suggestFromViews(rows, viewed) {
  const seen = new Set(viewed.map(x=>x.product.id));
  const affinity = p => viewed.slice(0,6).reduce((score,{product:q},index) => score +
    (6-index) * (Number(p.categoryId===q.categoryId)*3 +
    Number(!!p.fabricMaterial && p.fabricMaterial===q.fabricMaterial)*2 +
    Number(!!p.occasion && p.occasion===q.occasion)),0);
  return rows.filter(x => !seen.has(x.product.id) && Number.isFinite(listingPrice(x)))
    .map(row=>({row,score:affinity(row.product)})).filter(x=>x.score>0)
    .sort((a,b)=>b.score-a.score).slice(0,4).map(x=>x.row);
}

function colourMatches(rows, rgb) {
  return rows.map(row=>{
    let nearest;
    for (const variant of row.variants) {
      if (!(variant.availableStock>0) || !/^#[0-9a-f]{6}$/i.test(variant.colorHex)) continue;
      const channels=variant.colorHex.slice(1).match(/../g).map(c=>parseInt(c,16));
      const distance=channels.reduce((sum,n,i)=>sum+(rgb[i]-n)**2,0);
      if (!nearest || distance<nearest.distance) nearest={row,variant,distance};
    }
    return nearest;
  }).filter(Boolean).sort((a,b)=>a.distance-b.distance).slice(0,6);
}

let colourAttempt=0;
// Compare the layout of colour and local contrast in 36 regions.
function photoFeatures(ctx){
  const data=ctx.getImageData(0,0,48,48).data;
  // Eight unsigned gradient bins per cell capture edge directions independently of hue.
  const features=new Float32Array(36*12);
  const grey=new Float32Array(48*48);
  let visible=false;
  for(let y=0;y<48;y++)for(let x=0;x<48;x++){
    const i=4*(y*48+x), k=4*(6*Math.floor(y/8)+Math.floor(x/8));
    const alpha=data[i+3]/255;
    grey[y*48+x]=alpha*(data[i]*.299+data[i+1]*.587+data[i+2]*.114)+255*(1-alpha);
    if(alpha>0.5)visible=true;
    for(let c=0;c<3;c++){
      const v=data[i+c];
      features[k+c]+=(v*alpha+255*(1-alpha))/64;
      const dx=x?Math.abs(v-data[i+c-4]):0;
      const dy=y?Math.abs(v-data[i+c-192]):0;
      features[k+3]+=(dx+dy)*alpha/192;
    }
  }
  if(!visible)throw Error('Empty photo');
  for(let y=1;y<47;y++)for(let x=1;x<47;x++){
    const i=y*48+x;
    const dx=grey[i+1]-grey[i-1],dy=grey[i+48]-grey[i-48];
    const bin=Math.round(Math.atan2(dy,dx)*8/Math.PI+8)%8;
    const cell=6*Math.floor(y/8)+Math.floor(x/8);
    features[144+cell*8+bin]+=Math.hypot(dx,dy);
  }
  for(let i=144;i<features.length;i+=8){
    const norm=Math.hypot(64,...features.subarray(i,i+8));
    for(let j=i;j<i+8;j++)features[j]*=90/norm;
  }
  return features;
}

// Distance-weighted nearest neighbours over distinct, labelled catalogue covers.
// Shared photos with contradictory labels cannot identify a category.
function photoLabel(matches,key){
  const covers=new Map();
  for(const {item,distance,cover} of matches){
    const categoryId=item.product[key],image=cover??item.product.images[0];
    const previous=covers.get(image);
    if(!previous)covers.set(image,{categoryId,distance});
    else if(previous.categoryId!==categoryId)previous.categoryId=null;
  }
  const neighbours=[...covers.values()].sort((a,b)=>a.distance-b.distance).slice(0,5);
  if(!neighbours[0]?.categoryId)return null;
  const weights=new Map();
  let total=0;
  for(const {categoryId,distance} of neighbours){
    const weight=1/(1+distance);
    total+=weight;
    if(categoryId)weights.set(categoryId,(weights.get(categoryId)||0)+weight);
  }
  const [id,score]=[...weights].sort((a,b)=>b[1]-a[1])[0];
  if(score<=total*0.6 || (neighbours.length<3 && neighbours[0].distance>0))return null;
  return id;
}

function suggestPhotoCategory(matches){
  const categoryId=photoLabel(matches,'categoryId');
  const category=state.categories.find(c=>c.id===categoryId&&c.isActive!==false);
  if(!category)return null;
  const type=photoLabel(matches,'subcategoryId');
  return category.subcategories?.find(s=>s.id===type&&s.isActive!==false)||category;
}

function photoOutcome(matches,expectedId){
  if(!matches.length)return 'unavailable';
  if(matches[0].distance===0)return 'duplicate';
  if(!matches.some(x=>x.item.product.id===expectedId))return 'unavailable';
  if(matches[1]?.distance===matches[0].distance)return 'ambiguous';
  return matches[0].item.product.id===expectedId?'matched':'missed';
}

async function rankPhotoPieces(target,current,products){
  const groups=new Map();
  for(const item of products){
    if(!Number.isFinite(listingPrice(item)))continue;
    const path=item.product.images?.[0];
    if(!/^\/(assets|images)\/[a-z0-9_/-]+\.(jpg|jpeg|png|webp)$/i.test(path))continue;
    if(!groups.has(path)&&groups.size>=60)continue;
    if(!groups.has(path))groups.set(path,[]);
    groups.get(path).push(item);
  }
  const queue=groups.entries(), matches=[];
  const signal=AbortSignal.timeout(12000);
  async function worker(){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=48;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    for(const [path,items] of queue){
      if(!current()||signal.aborted)return;
      let bitmap;
      try{
        const res=await fetch(path,{signal,credentials:'omit',redirect:'error',mode:'same-origin'});
        if(!res.ok)continue;
        const blob=await res.blob();
        if(blob.size>6000000)continue;
        bitmap=await createImageBitmap(blob,{resizeWidth:48,resizeHeight:48});
        ctx.clearRect(0,0,48,48);
        ctx.drawImage(bitmap,0,0);
        const features=photoFeatures(ctx);
        const distance=features.reduce((sum,v,i)=>sum+(v-target[i])**2,0);
        // Deduplicate identical covers even when the same image has multiple URLs.
        const cover=features.join(',');
        for(const item of items)matches.push({item,distance,cover});
      }catch{/* Skip an unreadable catalogue cover. */}
      finally{bitmap?.close();}
    }
  }
  await Promise.all([worker(),worker(),worker()]);
  return matches.sort((a,b)=>a.distance-b.distance||a.item.product.slug.localeCompare(b.item.product.slug));
}

async function findPhotoPieces(target,current,status,results){
  const matches=await rankPhotoPieces(target,current,state.products);
  if(!current())return;
  status.textContent=!matches.length?'No comparable photos available. Try centre colour.':
    matches[1]?.distance===matches[0].distance?'Several pieces share the closest match. Check each listing before choosing.':
    'Closest covers by edges, colour and texture. Backgrounds affect results.';
  const category=suggestPhotoCategory(matches);
  if(category)status.textContent='Possible category: '+category.name+'. '+status.textContent;
  for(const {item} of matches.slice(0,6)){
    const link=document.createElement('a');
    link.href=scopedURL('/product/'+encodeURIComponent(item.product.slug));
    link.textContent=item.product.title+' · from '+formatPrice(listingPrice(item));
    results.append(link);
  }
}

async function matchPhoto(input) {
  const attempt=++colourAttempt, epoch=routeEpoch;
  const file=input.files[0], status=document.getElementById('colour-status');
  const results=document.getElementById('colour-results');
  results.replaceChildren();
  input.value='';
  if (!file) {status.textContent='';return;}
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>6000000) {
    status.textContent='Select a JPEG, PNG or WebP up to 6 MB.';return;
  }
  const whole=document.getElementById('photo-method').value==='whole';
  status.textContent='Checking colours…';
  let bitmap;
  try {
    bitmap=await createImageBitmap(file,{resizeWidth:48,resizeHeight:48});
    if (attempt!==colourAttempt || epoch!==routeEpoch) return;
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=48;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(bitmap,0,0);
    if(whole){
      status.textContent='Comparing catalogue covers…';
      await findPhotoPieces(photoFeatures(ctx),()=>attempt===colourAttempt&&epoch===routeEpoch,status,results);
      return;
    }
    const pixels=ctx.getImageData(12,12,24,24).data;
    const rgb=[0,0,0];
    let samples=0;
    for(let i=0;i<pixels.length;i+=4) {
      if(pixels[i+3]<128)continue;
      samples++;
      for(let n=0;n<3;n++)rgb[n]+=pixels[i+n];
    }
    if(!samples)throw new Error();
    const matches=colourMatches(state.products,rgb.map(n=>n/samples));
    status.textContent=matches.length?'Closest available colours. Open a piece to choose the matching variant.':'No available colours in this catalogue.';
    for(const {row,variant} of matches) {
      const link=document.createElement('a');
      link.href=scopedURL('/product/'+encodeURIComponent(row.product.slug));
      const dot=document.createElement('span');
      dot.style.backgroundColor=variant.colorHex;
      link.append(dot,row.product.title+' · '+(variant.colorName||variant.colorHex)+' · '+formatPrice(variant.price));
      results.append(link);
    }
  } catch {
    if(attempt===colourAttempt && epoch===routeEpoch)status.textContent='Could not read this image. Try a different photo.';
  } finally {bitmap?.close();}
}

function listingPrice(item) {
  return item.variants.reduce((lowest, v) =>
    v.availableStock > 0 && Number.isFinite(v.price) ? Math.min(lowest, v.price) : lowest, Infinity);
}

function refineSelection(items, order, inStock) {
  const rows = items.map(item => ({ item, price: listingPrice(item) }))
    .filter(row => !inStock || Number.isFinite(row.price));
  if (order === 'low' || order === 'high') {
    rows.sort((a,b) => {
      if (a.price === b.price) return 0;
      if (!Number.isFinite(a.price)) return 1;
      if (!Number.isFinite(b.price)) return -1;
      return order === 'low' ? a.price - b.price : b.price - a.price;
    });
  }
  return rows.map(row => row.item);
}

function homeOptions(items) {
  function selection(id, values) {
    const field = document.getElementById(id);
    if (!field) return '';
    const selected = field.value;
    const valid = [...new Set(values.filter(v => typeof v === 'string' && v.trim()))].sort();
    field.replaceChildren(new Option('All',''), ...valid.map(v => new Option(v,v)));
    field.value = valid.includes(selected) ? selected : '';
    field.disabled = !valid.length;
    return field.value;
  }
  const reset = document.getElementById('ik-reset-options');
  if (reset) reset.onclick = () => {
    for (const select of document.querySelectorAll('.ik-refine select')) select.selectedIndex = 0;
    document.getElementById('ik-in-stock').checked = false;
    renderHomeDiscovery();
  };
  return {
    occasion: selection('ik-occasion', items.map(i => i.product.occasion)),
    fabric: selection('ik-fabric', items.map(i => i.product.fabricMaterial)),
    colour: selection('ik-colour', items.flatMap(i => i.variants.map(v => v.colorName)))
  };
}

function homeMatches(items, {occasion, fabric, colour}, inStock, order) {
  const matched = items.filter(({product}) =>
    (!occasion || product.occasion === occasion) && (!fabric || product.fabricMaterial === fabric));
  if (!colour) return refineSelection(matched, order, inStock);
  const byColour = matched.map(item => ({
    ...item, original:item, variants:item.variants.filter(v => v.colorName === colour)
  })).filter(row => row.variants.length);
  return refineSelection(byColour, order, inStock).map(row => row.original);
}

function renderHomeDiscovery() {
  const container = document.getElementById('homepage-new-arrivals-grid');
  const title = document.getElementById('ik-discovery-title');
  const subtitle = document.getElementById('ik-discovery-description');
  const category = state.homepageFilter || 'all';
  const all = state.products || [];
  const order = document.getElementById('ik-order')?.value || 'edit';
  const inStock = !!document.getElementById('ik-in-stock')?.checked;
  const options = homeOptions(all);
  const refined = order !== 'edit' || inStock || Object.values(options).some(Boolean);
  let products = category === 'all' ? (refined ? all : all.slice(0, 8)) : all.filter(item => item.product.categoryId === category);
  title.textContent = category === 'all' ? 'New arrivals' : 'Shop the collection';
  subtitle.textContent = 'Explore what sellers have available now.';
  if (!refined && category === 'all' && homeHighlights &&
      (homeHighlights.kind === 'trending' || homeHighlights.kind === 'editorial')) {
    const trending = homeHighlights.kind === 'trending';
    const selected = (trending ? homeHighlights.ids : homeHighlights.slugs).map(key => all.find(item =>
      (trending ? item.product.id : item.product.slug) === key &&
      item.variants.some(variant => variant.availableStock > 0))).filter(Boolean);
    if (selected.length) {
      products = selected;
      title.textContent = trending ? 'Trending this week' : 'Editor’s picks';
      subtitle.textContent = trending ? 'Based on verified, delivered purchases over the past 7 days.' : 'A selection from the IKIO edit.';
    }
  }
  if (refined) {
    products = homeMatches(products, options, inStock, order);
    title.textContent = 'Shop the collection';
    subtitle.textContent = options.colour ? 'Sorted prices and availability use the chosen colour. Cards show all options.' :
      inStock ? 'Pieces with at least one available option.' : order === 'edit' ? 'Selected for your filters.' : 'Sorted by the lowest available price.';
  }
  const note = document.getElementById('ik-result-note');
  if (note) note.textContent = products.length + (products.length === 1 ? ' piece' : ' pieces');
  container.innerHTML = products.map(item => renderProductCardHtml(item)).join('') ||
    '<p class="text-center">No products available in this collection.</p>';
}

async function renderHomepageNewArrivals() {
  const container = document.getElementById('homepage-new-arrivals-grid');
  if (!container) return;

  try {
    const arrivals = state.products || [];
    const totalCount = arrivals.length;
    renderPriceEdits(arrivals);
    renderStyleJournal(arrivals);

    // Update browse all catalog links dynamically
    const desktopLink = document.getElementById('browse-full-catalog-link');
    if (desktopLink) desktopLink.textContent = `Browse Full Marketplace Catalog (${totalCount}) →`;
    const mobileLink = document.getElementById('mobile-view-all-link');
    if (mobileLink) mobileLink.textContent = `View All Collections (${totalCount}) →`;

    // Render filter tabs dynamically based on active taxonomy categories
    const tabsContainer = document.getElementById('homepage-category-tabs-strip');
    if (tabsContainer) {
      const activeCategories = (state.categories || []).filter((c) => c.isActive !== false);
      const currentTab = state.homepageFilter || 'all';

      const entries = [{ id: 'all', name: 'All collections', productCount: totalCount }, ...activeCategories];
      tabsContainer.replaceChildren(...entries.map(category => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'mp-tab';
        button.classList.toggle('active', currentTab === category.id);
        button.setAttribute('aria-pressed', String(currentTab === category.id));
        button.textContent = category.name + ' (' + (category.productCount ?? 0) + ')';
        button.addEventListener('click', () => filterHomepageCatalog(category.id, button));
        return button;
      }));
    }

    homeHighlights = undefined;
    renderHomeDiscovery();
    if (location.pathname === '/' && !activeStore) loadHomeHighlights();
  } catch (err) {
    console.error('Error rendering homepage new arrivals:', err);
  }
}

function filterHomepageCatalog(category, btnEl) {
  state.homepageFilter = category;
  const tabs = document.querySelectorAll('.mp-tab');
  tabs.forEach(button => {
    button.classList.toggle('active', button === btnEl);
    button.setAttribute('aria-pressed', String(button === btnEl));
  });

  renderHomeDiscovery();
}

function handleMobileSearch(e) {
  e.preventDefault();
  const input = document.getElementById('mobile-search-input');
  const query = input?.value.trim() || '';
  if (query) {
    navigateTo(`/search?q=${encodeURIComponent(query)}`);
  }
}

async function renderHomepageWeddingEdit() {
  const container = document.getElementById('homepage-wedding-grid');
  if (!container) return;

  try {
    if (!state.products || state.products.length === 0) {
      await loadAllProducts();
    }
    let weddingItems = (state.products || []).filter(
      (item) => item.product.occasion === 'Wedding'
    );
    if (!weddingItems.length) {
      weddingItems = (state.products || []).filter(
        (item) => item.product.occasion === 'Festive'
      );
    }

    if (weddingItems.length) {
      container.innerHTML = weddingItems.map((item) => renderProductCardHtml(item)).join('');
    }
  } catch (err) {
    console.error('Error rendering homepage wedding edit:', err);
  }
}

async function renderHomepageGuilds() {
  const container = document.getElementById('homepage-guilds-grid');
  if (!container) return;

  try {
    const res = await fetch('/api/v1/sellers');
    const json = await res.json();
    if (json.success && json.data.length) {
      container.innerHTML = json.data
        .map((seller) => {
          const meta = guildMetadata[seller.id] || {
            location: 'India Heritage Cluster',
            specialty: 'Artisanal Handloom Craft',
            artisanFocus: 'Master Artisan Collective',
            productsCount: 2,
            image: '/assets/campaigns/campaign-craft-storytelling.jpg',
          };
          return `
            <div class="guild-card">
              <div class="guild-card-img-wrap">
                <img src="${meta.image}" alt="${seller.storeName}" loading="lazy">
                <span class="guild-location-tag">📍 ${meta.location}</span>
              </div>
              <div class="guild-card-body">
                <div class="guild-header-row">
                  <h3 class="guild-name">${seller.storeName}</h3>
                  <span class="guild-status-tag">Curated Guild</span>
                </div>
                <p class="guild-specialty"><strong>Specialty:</strong> ${meta.specialty}</p>
                <div class="guild-meta-stats">
                  <span class="guild-stat-item">🎨 ${meta.artisanFocus}</span>
                  <span class="guild-stat-item">📦 ${meta.productsCount} Active Creations</span>
                </div>
                <a href="/seller/${seller.id}" class="btn btn-outline-gold btn-sm w-100">Browse Guild Atelier →</a>
              </div>
            </div>
          `;
        })
        .join('');
    }
  } catch (err) {
    console.error('Error loading guilds:', err);
  }
}

// --------------------------------------------------------------------------
// PAGE 2: CATALOG / SHOP PAGE (/shop, /category/:slug, /occasion/:slug)
// --------------------------------------------------------------------------
let catalogueRequest = 0;
async function renderCatalogPage() {
  const request = ++catalogueRequest, epoch = routeEpoch, scope = activeStore;
  const current = () => request === catalogueRequest && epoch === routeEpoch && scope === activeStore;
  const container = document.getElementById('catalog-products-grid');
  const emptyState = document.getElementById('catalog-empty-state');
  const countBadge = document.getElementById('shop-results-count');
  const breadcrumbs = document.getElementById('shop-breadcrumbs');
  const shopTitle = document.getElementById('shop-title');
  const shopDesc = document.getElementById('shop-desc');

  // Sync inputs with state
  const catSelect = document.getElementById('filter-category');
  const occSelect = document.getElementById('filter-occasion');
  const fabSelect = document.getElementById('filter-fabric');
  const prcSelect = document.getElementById('filter-price');
  const srtSelect = document.getElementById('filter-sort');

  if (catSelect) {
    if (state.categories.length) {
      catSelect.replaceChildren(new Option('All categories', ''), ...state.categories
        .filter(category => category.isActive !== false)
        .map(category => new Option(category.name, category.id)));
    }
    catSelect.value = state.categories.find(category => category.id === state.activeCategory || category.slug === state.activeCategory)?.id || '';
  }
  if (occSelect) occSelect.value = state.activeOccasion || '';
  if (fabSelect) fabSelect.value = state.activeFabric || '';
  if (prcSelect) prcSelect.value = state.activePrice || '';
  if (srtSelect) srtSelect.value = state.activeSort || '';

  // Find active subcategory object if selected
  let activeSubObj = null;
  if (state.activeSubcategory) {
    for (const c of state.categories) {
      const found = (c.subcategories || []).find(
        (s) => s.id === state.activeSubcategory || s.slug === state.activeSubcategory
      );
      if (found) {
        activeSubObj = found;
        break;
      }
    }
  }

  // Update Breadcrumbs & Title
  if (activeSubObj) {
    const subName = activeSubObj.name;
    if (state.activeAudience) {
      const audLabel = state.activeAudience === 'WOMEN' ? "Women's Collection" : state.activeAudience === 'MEN' ? "Men's Collection" : state.activeAudience === 'KIDS' ? "Kids Collection" : state.activeAudience;
      const audSlug = state.activeAudience.toLowerCase();
      breadcrumbs.innerHTML = `<a href="/">Home</a> <span>/</span> <a href="/${encodeURIComponent(audSlug)}">${escapeHtml(audLabel)}</a> <span>/</span> <span class="current">${escapeHtml(subName)}</span>`;
      shopTitle.textContent = subName;
    } else if (state.activeCategory) {
      const cat = state.categories.find((c) => c.id === state.activeCategory || c.slug === state.activeCategory);
      const catName = cat ? cat.name : 'Category';
      const catSlug = cat ? cat.slug : state.activeCategory;
      breadcrumbs.innerHTML = `<a href="/">Home</a> <span>/</span> <a href="/category/${encodeURIComponent(catSlug)}">${escapeHtml(catName)}</a> <span>/</span> <span class="current">${escapeHtml(subName)}</span>`;
      shopTitle.textContent = subName;
    } else {
      breadcrumbs.innerHTML = `<a href="/">Home</a> <span>/</span> <a href="/shop">Shop</a> <span>/</span> <span class="current">${escapeHtml(subName)}</span>`;
      shopTitle.textContent = subName;
    }
  } else if (state.activeCategory) {
    const cat = state.categories.find((c) => c.id === state.activeCategory || c.slug === state.activeCategory);
    const catName = cat ? cat.name : 'Category';
    breadcrumbs.innerHTML = `<a href="/">Home</a> <span>/</span> <a href="/shop">Shop</a> <span>/</span> <span class="current">${escapeHtml(catName)}</span>`;
    shopTitle.textContent = `${catName} Collection`;
  } else if (state.activeOccasion) {
    breadcrumbs.innerHTML = `<a href="/">Home</a> <span>/</span> <a href="/shop">Shop</a> <span>/</span> <span class="current">${escapeHtml(state.activeOccasion)}</span>`;
    shopTitle.textContent = `${state.activeOccasion} Edit`;
  } else if (state.activeAudience) {
    const audLabel = state.activeAudience === 'WOMEN' ? "Women's Collection" : state.activeAudience === 'MEN' ? "Men's Collection" : state.activeAudience === 'KIDS' ? "Kids Collection" : state.activeAudience;
    breadcrumbs.innerHTML = `<a href="/">Home</a> <span>/</span> <a href="/shop">Shop</a> <span>/</span> <span class="current">${escapeHtml(audLabel)}</span>`;
    shopTitle.textContent = audLabel;
  } else {
    breadcrumbs.innerHTML = `<a href="/">Home</a> <span>/</span> <span class="current">All Collections</span>`;
    shopTitle.textContent = 'All collections';
  }

  shopDesc.textContent = 'Explore pieces from independent shops. Choose a fabric or price to narrow the selection.';

  // Render Subcategory Bar
  const subcatBar = document.getElementById('shop-subcategories-bar');
  if (subcatBar) {
    let availableSubs = [];
    if (state.activeCategory) {
      const cat = state.categories.find((c) => c.id === state.activeCategory || c.slug === state.activeCategory);
      if (cat && cat.subcategories) availableSubs = cat.subcategories;
    } else if (state.activeAudience) {
      const audUpper = state.activeAudience.toUpperCase();
      let targetCatIds = [];
      if (audUpper === 'WOMEN') targetCatIds = ['cat_ethnic', 'cat_wedding', 'cat_women', 'cat_accessories', 'cat_royal_jewelry'];
      else if (audUpper === 'MEN') targetCatIds = ['cat_men', 'cat_footwear'];
      else if (audUpper === 'KIDS') targetCatIds = ['cat_kids'];

      state.categories.forEach((c) => {
        if (targetCatIds.includes(c.id) && c.subcategories) {
          availableSubs.push(...c.subcategories);
        }
      });
    }

    if (availableSubs.length > 0) {
      subcatBar.style.display = 'block';
      const allActive = !state.activeSubcategory;
      subcatBar.innerHTML = `
        <div class="subcat-pills-container">
          <button type="button" class="subcat-pill ${allActive ? 'active' : ''}" onclick="selectSubcategory('')">
            All Creations
          </button>
          ${availableSubs
            .map((sub) => {
              const isSubActive = state.activeSubcategory === sub.id || state.activeSubcategory === sub.slug;
              return `
                <button type="button" class="subcat-pill ${isSubActive ? 'active' : ''}" data-sub="${escapeHtml(sub.slug || sub.id)}" onclick="selectSubcategory(this.dataset.sub)">
                  ${escapeHtml(sub.name)}
                </button>
              `;
            })
            .join('')}
        </div>
      `;
    } else {
      subcatBar.style.display = 'none';
      subcatBar.innerHTML = '';
    }
  }

  // Render Active Filter Chips
  renderActiveFilterChips();

  // Fetch filtered products
  const queryParams = new URLSearchParams();
  if (state.activeAudience) queryParams.append('audience', state.activeAudience);
  if (state.activeCategory) queryParams.append('categoryId', state.activeCategory);
  if (state.activeSubcategory) queryParams.append('subcategoryId', state.activeSubcategory);
  if (state.activeOccasion) queryParams.append('occasion', state.activeOccasion);
  if (state.activeFabric) queryParams.append('fabric', state.activeFabric);
  if (state.activeSort) queryParams.append('sort', state.activeSort);

  try {
    const res = await fetch(scopedURL('/api/v1/products?' + queryParams.toString()));
    const json = await res.json();
    if (!current()) return;
    if (!res.ok || !json.success || !Array.isArray(json.data)) throw new Error('Catalogue unavailable');
    let products = json.data;

    // Client-side Price Range Filter
    if (state.activePrice) products = products.filter(item => priceBand(listingPrice(item)) === state.activePrice);

    if (countBadge) countBadge.textContent = `Showing ${products.length} Creation${products.length === 1 ? '' : 's'}`;

    if (products.length === 0) {
      if (container) container.innerHTML = '';
      if (emptyState) emptyState.style.display = 'block';
    } else {
      if (emptyState) emptyState.style.display = 'none';
      if (container) {
        if (state.activeSort === 'price_asc' || state.activeSort === 'price_desc') {
          products = refineSelection(products, state.activeSort === 'price_asc' ? 'low' : 'high', false);
        }
        container.innerHTML = products.map((item) => renderProductCardHtml(item, scope)).join('');
      }
    }
  } catch (err) {
    if (!current()) return;
    if (countBadge) countBadge.textContent = 'Could not load products';
    if (emptyState) emptyState.style.display = 'none';
    if (container) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn btn-outline-dark';
      retry.textContent = 'Retry loading products';
      retry.onclick = () => renderCatalogPage();
      container.replaceChildren(retry);
    }
  }
}

function renderActiveFilterChips() {
  const container = document.getElementById('active-filters-container');
  const chipsWrap = document.getElementById('active-filter-chips');
  if (!container || !chipsWrap) return;

  const chips = [];
  if (state.activeAudience) {
    const audLabel = state.activeAudience === 'WOMEN' ? 'Women' : state.activeAudience === 'MEN' ? 'Men' : state.activeAudience === 'KIDS' ? 'Kids' : state.activeAudience;
    chips.push({ key: 'audience', label: `Audience: ${audLabel}` });
  }
  if (state.activeCategory) {
    const cat = state.categories.find((c) => c.id === state.activeCategory);
    chips.push({ key: 'category', label: `Category: ${cat?.name || state.activeCategory}` });
  }
  if (state.activeSubcategory) {
    let subName = state.activeSubcategory;
    for (const c of state.categories) {
      const found = (c.subcategories || []).find(
        (s) => s.id === state.activeSubcategory || s.slug === state.activeSubcategory
      );
      if (found) {
        subName = found.name;
        break;
      }
    }
    chips.push({ key: 'subcategory', label: `Subcategory: ${subName}` });
  }
  if (state.activeOccasion) {
    chips.push({ key: 'occasion', label: `Occasion: ${state.activeOccasion}` });
  }
  if (state.activeFabric) {
    chips.push({ key: 'fabric', label: `Fabric: ${state.activeFabric}` });
  }
  if (state.activePrice) {
    const option = document.getElementById('filter-price')?.selectedOptions[0];
    chips.push({key:'price',label:'Price: '+(option?.textContent || 'Unknown')});
  }

  if (chips.length === 0) {
    container.style.display = 'none';
    chipsWrap.innerHTML = '';
  } else {
    container.style.display = 'flex';
    chipsWrap.innerHTML = chips
      .map(
        (chip) => `
      <span class="active-chip">
        ${escapeHtml(chip.label)}
        <button onclick="removeFilter('${chip.key}')" aria-label="Remove filter">✕</button>
      </span>
    `
      )
      .join('');
  }
}

function selectSubcategory(subIdentifier) {
  let subObj = null;
  if (subIdentifier) {
    for (const c of state.categories) {
      const found = (c.subcategories || []).find(
        (s) => s.slug === subIdentifier || s.id === subIdentifier
      );
      if (found) {
        subObj = found;
        break;
      }
    }
  }

  const semanticSlug = subObj ? subObj.slug : (subIdentifier || '');
  state.activeSubcategory = semanticSlug;

  syncCatalogueURL();
}

function syncCatalogueURL() {
  const query = new URLSearchParams();
  for (const key of ['audience','category','subcategory','occasion','fabric','price','sort']) {
    const value = state['active' + key[0].toUpperCase() + key.slice(1)];
    if (value) query.set(key, value);
  }
  const path = scopedURL('/shop' + (query.size ? '?' + query : ''));
  history.replaceState(history.state, '', path);
  state.currentPath = '/shop';
  renderCatalogPage();
}

function onFilterChange() {
  const category = document.getElementById('filter-category')?.value || '';
  const previous = state.categories.find(c => c.id === state.activeCategory || c.slug === state.activeCategory);
  if (category !== (previous?.id || state.activeCategory)) state.activeSubcategory = '';
  state.activeCategory = category;
  state.activeOccasion = document.getElementById('filter-occasion')?.value || '';
  state.activeFabric = document.getElementById('filter-fabric')?.value || '';
  state.activePrice = document.getElementById('filter-price')?.value || '';
  state.activeSort = document.getElementById('filter-sort')?.value || '';
  syncCatalogueURL();
}

function removeFilter(key) {
  if (key === 'audience') state.activeAudience = '';
  if (key === 'category') { state.activeCategory = ''; state.activeSubcategory = ''; }
  if (key === 'subcategory') state.activeSubcategory = '';
  if (key === 'occasion') state.activeOccasion = '';
  if (key === 'fabric') state.activeFabric = '';
  if (key === 'price') state.activePrice = '';
  syncCatalogueURL();
}

function clearAllFilters() {
  state.activeAudience = '';
  state.activeCategory = '';
  state.activeSubcategory = '';
  state.activeOccasion = '';
  state.activeFabric = '';
  state.activePrice = '';
  state.activeSort = '';
  state.searchQuery = '';
  syncCatalogueURL();
}

function toggleGarmentPhoto(button) {
  const alternate = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(alternate));
  button.querySelector('span').textContent = alternate ? '2 / 2' : '1 / 2';
  button.closest('.product-card-media').dataset.photo = alternate ? 'second' : 'first';
}
function renderProductCardHtml(item, store = activeStore) {
  const prod = item.product;
  const available = item.variants.filter(v=>v.availableStock>0).sort((a,b)=>a.price-b.price);
  const primaryVariant = available[0] || item.variants[0] || {};
  const isWishlisted = state.wishlist.includes(prod.id);
  const discountPct =
    primaryVariant.mrp && primaryVariant.price
      ? Math.round(((primaryVariant.mrp - primaryVariant.price) / primaryVariant.mrp) * 100)
      : 0;
  const mainImage = productImage(prod.images?.[0]);
  const secondaryImage = prod.images?.[1] ? productImage(prod.images[1]) : null;
  const requiresSelection = item.variants.length > 1;
  const productURL = scopedURL('/product/' + encodeURIComponent(prod.slug), store);

  // Extract unique colors for swatches
  const colorMap = new Map();
  (item.variants || []).filter(v => v.availableStock > 0).forEach((v) => {
    if (/^#[0-9a-f]{3,8}$/i.test(v.colorHex || '') && !colorMap.has(v.colorHex)) {
      colorMap.set(v.colorHex, v.colorName || 'Color');
    }
  });
  const colorSwatchesHtml = colorMap.size > 1
    ? `<div class="product-swatches" aria-label="Available colours">
        ${Array.from(colorMap.entries()).slice(0, 4).map(([hex, name]) =>
          `<span class="color-swatch-dot" style="background-color: ${hex};" title="${escapeHtml(name)}"></span>`
        ).join('')}
       </div>`
    : '';

  return `
    <div class="product-card" data-product-id="${escapeHtml(prod.id)}">
      <div class="product-card__image product-card-img-wrap product-card-media">
        <a href="${escapeHtml(productURL)}" class="product-card-link-overlay" aria-label="${escapeHtml(prod.title)}">
          <img src="${escapeHtml(mainImage)}" alt="${escapeHtml(prod.title)}" class="product-card-img-primary" loading="lazy" decoding="async">
          ${secondaryImage ? `<img src="${escapeHtml(secondaryImage)}" alt="${escapeHtml(prod.title)} (alternate view)" class="product-card-img-secondary" loading="lazy" decoding="async" onerror="this.hidden=true;this.closest('.product-card-media')?.querySelector('.ik-flip')?.remove()">` : ''}
        </a>
        ${prod.fabricMaterial ? `<span class="card-badge-top-left">${escapeHtml(prod.fabricMaterial)}</span>` : ''}
        <button type="button" class="card-wishlist-btn ${isWishlisted ? 'active' : ''}" aria-pressed="${isWishlisted}" onclick="toggleWishlistItem(this.closest('[data-product-id]').dataset.productId)" aria-label="${isWishlisted ? 'Remove from Wishlist' : 'Save to Wishlist'}" title="${isWishlisted ? 'Saved in Wishlist' : 'Add to Wishlist'}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="${isWishlisted ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
        </button>
        ${secondaryImage && secondaryImage !== mainImage ? `<button type="button" class="ik-flip" aria-label="Alternate photo of ${escapeHtml(prod.title)}" aria-pressed="false" onclick="toggleGarmentPhoto(this)"><span aria-hidden="true">1 / 2</span></button>` : ''}
        <!-- Desktop Quick View Button -->
        <button type="button" class="card-quick-view-btn desktop-only" data-preview-slug="${escapeHtml(prod.slug)}" data-preview-store="${escapeHtml(store || '')}" onclick="openQuickView(this.dataset.previewSlug, this.dataset.previewStore)" aria-label="Quick preview ${escapeHtml(prod.title)}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
          <span>Quick View</span>
        </button>
      </div>
      <div class="product-card-body">
        <div class="product-card-meta-row">
          <span class="product-card-seller">by ${escapeHtml(item.sellerStoreName)}</span>
          ${colorSwatchesHtml}
        </div>
        <h3 class="product-card-title"><a href="${escapeHtml(productURL)}">${escapeHtml(prod.title)}</a></h3>
        <div class="product-card-pricing">
          <span class="card-price">${available.length ? (available.some(v=>v.price!==primaryVariant.price) ? "From " : "")+formatPrice(primaryVariant.price) : "Unavailable"}</span>
          ${primaryVariant.mrp && primaryVariant.mrp > primaryVariant.price ? `<span class="card-mrp">${formatPrice(primaryVariant.mrp)}</span>` : ''}
          ${discountPct > 0 ? `<span class="card-discount">${discountPct}% OFF</span>` : ''}
        </div>
        <div class="product-card-actions">
          <button type="button" class="btn btn-card-quick-add" data-product-url="${escapeHtml(productURL)}" data-variant-id="${escapeHtml(primaryVariant.id)}" data-choose-variant="${requiresSelection}" onclick="this.dataset.chooseVariant === 'true' ? navigateTo(this.dataset.productUrl) : quickAddProductToCart(this.dataset.variantId)" aria-label="${requiresSelection ? 'Choose options for' : 'Add to bag:'} ${escapeHtml(prod.title)}" ${primaryVariant.availableStock > 0 ? '' : 'disabled'}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
            <span>${primaryVariant.availableStock > 0 ? (requiresSelection ? 'Choose options' : 'Add to Bag') : 'Out of stock'}</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

// --------------------------------------------------------------------------
// PAGE 3: DEDICATED PRODUCT DETAIL PAGE (/product/:slug)
// --------------------------------------------------------------------------
const sizeDimensions={chest:'Chest',waist:'Waist',hip:'Hip',length:'Length',width:'Width',foot:'Foot length'};
function displaySizeChart(rows,sample=false){
  const panel=document.getElementById('pdp-fit-chart');
  if(!panel)return;
  panel.replaceChildren();panel.hidden=!rows?.length;
  if(panel.hidden)return;
  const tools=document.createElement('div'),unit=document.createElement('button');
  const wrap=document.createElement('div');
  wrap.className='fit-scroll';wrap.tabIndex=0;
  tools.append(sample?'Sample measurements · ':'Seller measurements · ',unit);
  unit.type='button';unit.className='btn btn-sm btn-outline-dark';
  panel.append(tools,wrap);
  const columns=Object.keys(sizeDimensions).filter(key=>rows.some(row=>row[key]!=null));
  let inches=false;
  function render(){
    const table=document.createElement('table');
    table.className='data-table';
    const head=table.createTHead().insertRow();
    unit.textContent=inches?'Show cm':'Show inches';
    for(const label of ['Size',...columns.map(k=>sizeDimensions[k]+(inches?' (in)':' (cm)'))]){
      const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);
    }
    const body=table.createTBody();
    for(const row of rows){
      const tr=body.insertRow(),th=document.createElement('th');
      th.scope='row';th.textContent=row.size;tr.append(th);
      for(const key of columns)tr.insertCell().textContent=row[key]==null?'—':inches?String(Math.round(row[key]/2.54*100)/100):String(row[key]);
    }
    wrap.replaceChildren(table);
  }
  unit.onclick=()=>{inches=!inches;render();};
  render();
}
let pdpRequest;
async function renderProductDetailPage(slug) {
  pdpRequest?.abort();
  const controller = new AbortController(); pdpRequest = controller;
  const epoch = routeEpoch, store = activeStore;
  const current = () => !controller.signal.aborted && epoch === routeEpoch && store === activeStore;
  state.activePdpProduct = null; state.activePdpVariants = []; state.selectedVariant = null;
  resetProductReviews();
  document.getElementById('piece-questions').hidden=true;
  document.getElementById('piece-question').reset();
  const mainContent = document.getElementById('pdp-main-content');
  const notFoundState = document.getElementById('pdp-not-found');
  const relatedSection = document.getElementById('pdp-related-section');
  const status = document.getElementById('pdp-load-status');
  if(mainContent) mainContent.style.display='none';
  if(relatedSection) relatedSection.style.display='none';
  if(notFoundState) notFoundState.style.display='none';
  if(status) status.textContent='Loading product…';
  try {
    const res = await fetch(scopedURL('/api/v1/products/' + encodeURIComponent(slug), store),{signal:controller.signal});
    const json = await res.json();
    if(!current()) return;
    if(res.status !== 404 && (!res.ok || !json.success)) throw new Error('Product temporarily unavailable');
    if(status) status.textContent='';
    if (!json.success || !json.data) {
      if (mainContent) mainContent.style.display = 'none';
      if (relatedSection) relatedSection.style.display = 'none';
      if (notFoundState) notFoundState.style.display = 'block';
      document.title = 'Product not found — IKIO';
      return;
    }

    if (notFoundState) notFoundState.style.display = 'none';
    if (mainContent) mainContent.style.display = 'grid';
    if (relatedSection) relatedSection.style.display = 'block';

    const item = json.data;
    const prod = item.product;
    const variants = item.variants;
    state.activePdpProduct = prod;
    state.activePdpVariants = variants;
    state.selectedVariant = variants.find(v=>v.availableStock>0) || variants[0] || null;
    state.pdpQuantity = 1;

    // Track in recently viewed
    trackRecentlyViewed(prod.id);

    document.title = `${prod.title} — IKIO`;

    // Hierarchical Breadcrumbs
    const breadcrumbsNav = document.getElementById('pdp-breadcrumbs');
    if (breadcrumbsNav) {
      const cat = state.categories.find((c) => c.id === prod.categoryId || c.slug === prod.categoryId);
      const sub = cat?.subcategories?.find((s) => s.id === prod.subcategoryId || s.slug === prod.subcategoryId);
      let bHtml = `<a href="/">Home</a> <span>/</span> <a href="/shop">Shop</a>`;
      if (cat) {
        bHtml += ` <span>/</span> <a href="/category/${cat.slug}">${escapeHtml(cat.name)}</a>`;
        if (sub) {
          bHtml += ` <span>/</span> <a href="/category/${cat.slug}/${sub.slug}">${escapeHtml(sub.name)}</a>`;
        }
      }
      bHtml += ` <span>/</span> <span class="current">${escapeHtml(prod.title)}</span>`;
      breadcrumbsNav.innerHTML = bHtml;
    }

    // Gallery & Weave Inspection Zoom
    const badge = document.getElementById('pdp-badge');
    if(badge){badge.textContent=prod.fabricMaterial || '';badge.hidden=!prod.fabricMaterial;}
    const mainImg = document.getElementById('pdp-main-img');
    const thumbStrip = document.getElementById('pdp-thumbnails');
    if (mainImg) {
      mainImg.src = productImage(prod.images?.[0]);
      mainImg.alt = prod.title;
      mainImg.style.transform='';mainImg.style.transformOrigin='';
    }
    if (thumbStrip) {
      thumbStrip.innerHTML = [...new Set((prod.images || []).map(productImage))]
        .map(
          (img, idx) => `
        <button type="button" class="pdp-thumb ${idx === 0 ? 'active' : ''}" aria-pressed="${idx === 0}" aria-label="Product image ${idx+1}" data-image="${escapeHtml(productImage(img))}" onclick="switchPdpImage(this.dataset.image, this)">
          <img src="${escapeHtml(productImage(img))}" alt="" loading="lazy" decoding="async">
        </button>
      `
        )
        .join('');
    }
    initPdpZoom();

    // Info
    const sellerLink = document.getElementById('pdp-seller-link');
    if (sellerLink) {
      sellerLink.textContent = item.sellerStoreName || 'Seller';
      sellerLink.href = item.sellerStorefrontPath || '/seller/' + encodeURIComponent(prod.sellerId);
      sellerLink.title = 'Visit seller shop';
    }
    document.getElementById('pdp-title').textContent = prod.title;
    document.getElementById('pdp-desc').textContent = prod.description;

    // Accordions
    document.getElementById('pdp-spec-fabric').textContent = [prod.fabricMaterial && 'Material: '+prod.fabricMaterial,prod.brandClaim && 'Brand: '+prod.brandClaim].filter(Boolean).join(' · ') || 'Not specified';
    document.getElementById('pdp-spec-fit').textContent = [prod.fit && 'Fit: '+prod.fit,prod.occasion && 'Occasion: '+prod.occasion].filter(Boolean).join(' · ') || 'Not specified';
    const transitForm=document.getElementById('pdp-transit');
    const pin=transitForm.querySelector('input'),note=transitForm.querySelector('p');
    pin.value=note.textContent='';
    transitForm.hidden=!Object.keys(item.transit||{}).length||!variants.some(v=>v.availableStock>0);
    pin.placeholder=item.sampleFit?'Try 847211':'6 digits';
    pin.oninput=()=>{note.textContent='';};
    transitForm.onsubmit=event=>{
      event.preventDefault();
      const range=item.transit?.[pin.value];
      if(!range){note.textContent='No estimate available for this PIN code.';return;}
      const lead=prod.dispatchLeadDays;
      const includeLead=Number.isInteger(lead)&&lead>=0&&lead<=30;
      const [min,max]=range.map(n=>n+(includeLead?lead:0));
      note.textContent=(item.sampleFit?'Demo estimate · ':'Estimated ')+(min===max?min:min+'–'+max)+' calendar days '+
        (includeLead?'including dispatch.':'after dispatch.')+' Timing may vary.';
    };
    displaySizeChart(item.sizeChart,item.sampleFit);
    const sizeList=document.getElementById('pdp-size-list');
    sizeList.replaceChildren();
    for (const v of variants) {
      const li=document.createElement('li');
      li.textContent=[v.sizeName,v.colorName,v.availableStock>0 ? formatPrice(v.price) : 'Sold out'].filter(Boolean).join(' · ');
      sizeList.append(li);
    }
    document.getElementById('pdp-spec-care').textContent = prod.careInstructions || 'Not specified';
    document.getElementById('pdp-shipping-info').textContent = Number.isFinite(prod.dispatchLeadDays) ? 'Seller-listed dispatch estimate: '+prod.dispatchLeadDays+' day(s). Delivery charges and availability depend on the order.' : 'Delivery charges and availability depend on the order.';

    // Wishlist Button
    updatePdpWishlistState();

    // Render Variants (Colors & Sizes)
    renderPdpVariants();

    // Render Related Products
    renderPdpRelatedProducts(prod.categoryId, prod.id, prod.sellerId);
    loadProductReviews(slug);
    loadPieceQuestions(slug);
  } catch (err) {
    if(!current())return;
    if (mainContent) mainContent.style.display = 'none';
    if (status) status.textContent='Product temporarily unavailable. Reload to try again.';
  }
}

function switchPdpImage(src, thumbEl) {
  const mainImg = document.getElementById('pdp-main-img');
  if (mainImg) mainImg.src = src;
  document.querySelectorAll('.pdp-thumb').forEach(el=>{el.classList.toggle('active',el===thumbEl);el.setAttribute('aria-pressed',String(el===thumbEl));});
}

function initPdpZoom() {
  const stage = document.getElementById('pdp-zoom-stage');
  const img = document.getElementById('pdp-main-img');
  if (!stage || !img) return;

  stage.style.cursor = 'crosshair';
  if(!matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches){stage.onmousemove=null;stage.onmouseleave=null;stage.style.cursor='default';return;}
  stage.onmousemove = (e) => {
    const rect = stage.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    img.style.transformOrigin = `${x}% ${y}%`;
    img.style.transform = 'scale(2)';
  };
  stage.onmouseleave = () => {
    img.style.transformOrigin = 'center center';
    img.style.transform = 'scale(1)';
  };
}

function renderPdpVariants() {
  const variants = state.activePdpVariants;
  const current = state.selectedVariant;
  if (!variants.length || !current) {
    for(const id of ['pdp-color-swatches','pdp-size-pills'])document.getElementById(id)?.replaceChildren();
    for(const id of ['pdp-btn-add-bag','pdp-btn-buy-now','pdp-qty-plus','pdp-qty-minus']){const btn=document.getElementById(id);if(btn)btn.disabled=true;}
    document.getElementById('pdp-price').textContent='Unavailable';
    document.getElementById('pdp-mrp').hidden=true;document.getElementById('pdp-discount').hidden=true;
    document.getElementById('pdp-stock-text').textContent='No purchasable variants';return;
  }
  state.pdpQuantity=Math.min(Math.max(1,state.pdpQuantity),Math.max(1,current.availableStock));
  document.getElementById('pdp-qty-val').textContent=state.pdpQuantity;
  document.getElementById('pdp-qty-plus').disabled=state.pdpQuantity>=current.availableStock;
  document.getElementById('pdp-qty-minus').disabled=state.pdpQuantity<=1;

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
        (v) => `
      <button class="color-swatch-btn ${v.colorHex === current.colorHex ? 'active' : ''}" 
        style="background: ${/^#[0-9a-f]{3,8}$/i.test(v.colorHex || "") ? v.colorHex : "#d8d8d8"};"
        type="button" aria-label="${escapeHtml(v.colorName)}" aria-pressed="${v.colorHex === current.colorHex}"
        data-color="${escapeHtml(v.colorHex)}" title="${escapeHtml(v.colorName)}"
        onclick="selectPdpColor(this.dataset.color)">
      </button>
    `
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
        return `
        <button class="size-pill-btn ${isSelected ? 'active' : ''} ${isOutOfStock ? 'disabled' : ''}"
          ${isOutOfStock ? 'disabled' : ''}
          type="button" aria-pressed="${isSelected}" data-variant-id="${escapeHtml(v.id)}" onclick="selectPdpVariant(this.dataset.variantId)">
          ${escapeHtml(v.sizeName)}
        </button>
      `;
      })
      .join('');
  }

  // Price & Stock
  const priceEl = document.getElementById('pdp-price');
  const mrpEl = document.getElementById('pdp-mrp');
  const discountEl = document.getElementById('pdp-discount');

  if (priceEl) priceEl.textContent = `₹${current.price.toLocaleString('en-IN')}`;
  const discounted = current.mrp > current.price && current.mrp > 0;
  if (mrpEl) {mrpEl.hidden=!discounted;mrpEl.textContent=formatPrice(current.mrp);}
  if (discountEl) {discountEl.hidden=!discounted;discountEl.textContent=discounted?Math.round((current.mrp-current.price)/current.mrp*100)+'% OFF':'';}

  // Stock Status Indicator
  const stockEl = document.getElementById('pdp-stock-text');
  const indicator = document.querySelector('.stock-indicator');
  const addBtn = document.getElementById('pdp-btn-add-bag');
  if (addBtn) addBtn.setAttribute('aria-label', 'Add ' + state.activePdpProduct.title + ' to bag');
  const buyBtn = document.getElementById('pdp-btn-buy-now');

  if (current.availableStock > 3) {
    if (stockEl) stockEl.textContent = 'In stock · '+current.availableStock+' available';
    if (indicator) {
      indicator.className = 'stock-indicator green';
    }
    if (addBtn) addBtn.disabled = false;
    if (buyBtn) buyBtn.disabled = false;
  } else if (current.availableStock > 0) {
    if (stockEl) stockEl.textContent = 'In stock · '+current.availableStock+' available';
    if (indicator) {
      indicator.className = 'stock-indicator orange';
    }
    if (addBtn) addBtn.disabled = false;
    if (buyBtn) buyBtn.disabled = false;
  } else {
    if (stockEl) stockEl.textContent = 'Out of stock';
    if (indicator) {
      indicator.className = 'stock-indicator red';
    }
    if (addBtn) addBtn.disabled = true;
    if (buyBtn) buyBtn.disabled = true;
  }
}

function selectPdpColor(hex) {
  const matches=state.activePdpVariants.filter(v=>v.colorHex===hex);
  const match=matches.find(v=>v.availableStock>0 && v.sizeName===state.selectedVariant?.sizeName)||matches.find(v=>v.availableStock>0)||matches[0];
  if (match) {
    state.selectedVariant = match;
    renderPdpVariants();
  }
}

function selectPdpVariant(variantId) {
  const match = state.activePdpVariants.find((v) => v.id === variantId && v.availableStock>0);
  if (match) {
    state.selectedVariant = match;
    renderPdpVariants();
  }
}

function incrementPdpQty() {
  const max = state.selectedVariant?.availableStock || 1;
  if (state.pdpQuantity < max) {
    state.pdpQuantity++;
    renderPdpVariants();
  } else {
    showToast(`Maximum atelier availability reached (${max} units)`);
  }
}

function decrementPdpQty() {
  if (state.pdpQuantity > 1) {
    state.pdpQuantity--;
    renderPdpVariants();
  }
}

async function handlePdpAddToBag() {
  const variant=state.selectedVariant,product=state.activePdpProduct,quantity=state.pdpQuantity;
  if(!variant || quantity>variant.availableStock || quantity<1)return;
  if(!await addVariantToCart(variant.id,quantity))return;
  showToast('Added '+product.title+' ('+variant.sizeName+') to your shopping bag.');
}

async function handlePdpBuyNow() {
  if (!state.selectedVariant || state.pdpQuantity>state.selectedVariant.availableStock) return;
  if (!await addVariantToCart(state.selectedVariant.id, state.pdpQuantity)) return;
  navigateTo('/checkout');
}

function updatePdpWishlistState() {
  const btn = document.getElementById('pdp-btn-wishlist');
  if (!btn || !state.activePdpProduct) return;
  const isSaved = state.wishlist.includes(state.activePdpProduct.id);
  btn.classList.toggle('active', isSaved);
  btn.querySelector('svg').setAttribute('fill', isSaved ? 'currentColor' : 'none');
}

function handlePdpWishlistToggle() {
  if (!state.activePdpProduct) return;
  toggleWishlistItem(state.activePdpProduct.id);
  updatePdpWishlistState();
}

function relatedSelection(products, category, currentId, sellerId, scope, fabric, price) {
  const used = new Set([currentId]);
  return products.filter(({product:p}) => p.categoryId === category &&
      (scope ? p.sellerId === sellerId && p.storeListed !== false : p.marketplaceListed !== false))
    .map(item => ({item, price:listingPrice(item), fabricMatch:!!fabric && fabric === item.product.fabricMaterial}))
    .filter(row => Number.isFinite(row.price))
    .sort((a,b) => Number(b.fabricMatch) - Number(a.fabricMatch) ||
      (Number.isFinite(price) ? Math.abs(a.price-price) - Math.abs(b.price-price) : 0) ||
      String(a.item.product.id).localeCompare(String(b.item.product.id)))
    .filter(({item}) => {
      if (used.has(item.product.id)) return false;
      used.add(item.product.id);
      return true;
    }).slice(0, 3).map(row => row.item);
}

async function renderPdpRelatedProducts(categoryId, currentId, sellerId) {
  const container = document.getElementById('pdp-related-grid');
  if (!container) return;

  const matches = relatedSelection(state.products, categoryId, currentId, sellerId, activeStore,
    state.activePdpProduct?.fabricMaterial, state.selectedVariant?.price);
  if (matches.length === 0) {
    document.getElementById('pdp-related-section').style.display = 'none';
  } else {
    document.getElementById('pdp-related-section').style.display = 'block';
    container.innerHTML = matches.map((item) => renderProductCardHtml(item)).join('');
  }
}

// --------------------------------------------------------------------------
// PAGE 4: ARTISAN GUILDS & BRANDS DIRECTORY (/brands)
// --------------------------------------------------------------------------
async function renderBrandsDirectoryPage() {
  const container = document.getElementById('brands-directory-grid');
  if (!container) return;

  try {
    const res = await fetch('/api/v1/sellers');
    const json = await res.json();
    if (json.success && json.data.length) {
      container.innerHTML = json.data
        .map(
          (seller) => `
        <div class="guild-card">
          <div class="guild-card-header">
            <div class="guild-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"></path></svg>
            </div>
            <div>
              <h3 class="guild-name">${seller.storeName}</h3>
              <span class="guild-provenance-tag">Curated Master Guild</span>
            </div>
          </div>
          <p class="guild-desc">
            Authentic generational handloom collective. Operating with pure silk yarns, authentic zari filaments, and regional handloom craft heritage.
          </p>
          <div style="margin-top: auto;">
            <a href="/seller/${seller.id}" class="btn btn-gold btn-sm w-100">View Workshop Collections →</a>
          </div>
        </div>
      `
        )
        .join('');
    }
  } catch (err) {
    console.error('Error loading brands directory:', err);
  }
}

// --------------------------------------------------------------------------
// PAGE 5: DEDICATED SELLER STOREFRONT (/seller/:slug)
// --------------------------------------------------------------------------
async function renderSellerStorefrontPage(sellerId) {
  const epoch = routeEpoch;
  const container = document.getElementById('seller-products-grid');
  const nameEl = document.getElementById('seller-profile-name');
  const crumbEl = document.getElementById('seller-crumb-name');

  try {
    if (container) container.textContent = 'Loading this shop’s collection…';
    const res = await fetch('/api/v1/sellers/' + encodeURIComponent(sellerId));
    const json = await res.json();
    if (epoch !== routeEpoch) return;

    if (!json.success || !json.data) {
      if (nameEl) nameEl.textContent = 'Storefront unavailable';
      document.querySelector('#view-seller-store .seller-tag-row').hidden = true;
      if (container) container.innerHTML = '<p class="text-center">Artisan collective not found.</p>';
      return;
    }

    const { seller, products } = json.data;
    switchStore(seller.storeSlug);
    state.products = products;
    document.querySelector('#view-seller-store .seller-tag-row').hidden = false;
    if (nameEl) nameEl.textContent = seller.storeName;
    if (crumbEl) crumbEl.textContent = seller.storeName;
    const bioEl = document.getElementById('seller-profile-bio');
    if (bioEl) bioEl.textContent = 'Browse this seller’s collection. Shop and marketplace orders share the same stock.';
    const share = document.getElementById('seller-share-store');
    if (share) share.href = seller.storefrontPath;
    document.title = seller.storeName + ' | JIKIO shops';

    if (container) {
      if (products.length === 0) {
        container.innerHTML = '<p class="text-center" style="grid-column: 1/-1;">No active garments currently listed for this atelier.</p>';
      } else {
        container.innerHTML = products.map((item) => renderProductCardHtml(item)).join('');
      }
    }
  } catch (err) {
    if (epoch === routeEpoch && container) container.textContent = 'Could not load this storefront. Reload to try again.';
  }
}

// --------------------------------------------------------------------------
// PAGE 6: SEARCH RESULTS PAGE (/search)
// --------------------------------------------------------------------------
let searchPageController;
async function renderSearchPage(query, offset = 0) {
  searchPageController?.abort();
  const controller = new AbortController(); searchPageController=controller;
  const epoch=routeEpoch,store=activeStore;
  const container=document.getElementById('search-products-grid');
  const emptyState=document.getElementById('search-empty-state');
  const count=document.getElementById('search-results-count');
  const message=document.getElementById('search-status');
  const pager=document.getElementById('search-pages');
  const historyBox=document.getElementById('recent-searches');
  if (historyBox) {
    historyBox.replaceChildren();
    const key = 'ikio_queries:' + store;
    try {
      const raw = JSON.parse(sessionStorage.getItem(key) || '[]');
      const past = Array.isArray(raw) ? raw.filter(q => typeof q === 'string' && q.length <= 200) : [];
      if (recentHistoryEnabled()) {
        const values = [...new Set([query.trim(),...past].filter(q => q && q.length <= 200))].slice(0,6);
        sessionStorage.setItem(key, JSON.stringify(values));
        for (const term of values) {
          const link = document.createElement('a');
          link.href = scopedURL('/search?'+new URLSearchParams({q:term}),store);
          link.textContent = term; historyBox.append(link);
        }
        if (values.length) {
          const clear = document.createElement('button');
          clear.textContent = 'Clear searches';
          clear.onclick = () => { sessionStorage.removeItem(key); historyBox.replaceChildren(); };
          historyBox.append(clear);
        }
      }
    } catch { /* Search remains available without session storage. */ }
  }
  const searchInput=document.getElementById('search-page-input');
  const title=document.getElementById('search-title');
  offset=Number.isSafeInteger(offset)&&offset>=0&&offset<=100000?offset:0;
  if(searchInput)searchInput.value=query;
  if(title)title.textContent=query?'Search results for "'+query+'"':'Search collections';
  container?.replaceChildren();pager?.replaceChildren();if(emptyState)emptyState.style.display='none';
  if(count)count.textContent='—';
  if(!query){if(message)message.textContent='Enter a product, material or occasion.';return;}
  if(message)message.textContent='Searching collections…';
  try {
    const params=new URLSearchParams({q:query,limit:'24',offset:String(offset)});
    const res=await fetch(scopedURL('/api/v1/products?'+params,store),{signal:controller.signal});
    const json=await res.json();
    if(controller.signal.aborted||epoch!==routeEpoch||store!==activeStore)return;
    if(!res.ok||!json.success)throw new Error('Search is temporarily unavailable.');
    const products=json.data;
    if(count)count.textContent=json.total+' result'+(json.total===1?'':'s');
    if(message)message.textContent=products.length?'Showing '+(offset+1)+'–'+(offset+products.length)+' of '+json.total:'No matching products on this page.';
    if(!products.length&&emptyState)emptyState.style.display='block';
    if(container)container.innerHTML=products.map(item=>renderProductCardHtml(item,store)).join('');
    for(const [label,target,enabled] of [['Previous',Math.max(0,offset-24),offset>0],['Next',offset+24,json.hasMore]]){
      if(!enabled||!pager)continue;
      const link=document.createElement('a');link.className='btn btn-outline-dark btn-sm';link.textContent=label;
      link.href=scopedURL('/search?'+new URLSearchParams({q:query,offset:String(target)}),store);pager.append(link);
    }
  }catch(err){
    if(controller.signal.aborted||epoch!==routeEpoch||store!==activeStore)return;
    if(message)message.textContent='Search is temporarily unavailable. Please try again.';
  }
}

function executeSearchPage() {
  const query = document.getElementById('search-page-input')?.value.trim() || '';
  navigateTo(`/search?q=${encodeURIComponent(query)}`);
}

function handleHeaderSearch(e) {
  e.preventDefault();
  const input = document.getElementById('header-search-input');
  const query = input?.value.trim() || '';
  if (query) {
    navigateTo(`/search?q=${encodeURIComponent(query)}`);
  }
}

// --------------------------------------------------------------------------
// PAGE 7: WISHLIST PAGE (/wishlist)
// --------------------------------------------------------------------------
let savedFilter = '';
let savedScope;
let comparison = new Set();
const savedLabels = new Map(readList('icm_saved_labels').filter(row =>
  Array.isArray(row) && typeof row[0] === 'string' && state.wishlist.includes(row[0]) &&
  typeof row[1] === 'string' && row[1].trim() && row[1].length <= 40));
function renderWishlistPage() {
  const grid = document.getElementById('wishlist-products-grid');
  if (!grid) return;
  if (savedScope !== activeStore) {
    savedFilter = '';
    savedScope = activeStore;
    comparison.clear();
  }
  const saved = state.products.filter(({product:p}) => state.wishlist.includes(p.id)
    && (activeStore ? p.storeListed !== false : p.marketplaceListed !== false));
  const labels = syncActive ? [] : [...new Set(saved.map(x => savedLabels.get(x.product.id)).filter(Boolean))].sort();
  if (!labels.includes(savedFilter)) savedFilter = '';
  const visible = saved.filter(x => !savedFilter || savedLabels.get(x.product.id) === savedFilter);
  document.getElementById('wishlist-empty-state').style.display = saved.length ? 'none' : 'block';
  document.getElementById('wishlist-page-count').textContent = visible.length + ' of ' + saved.length + ' saved';
  const select = document.getElementById('saved-filter');
  select.replaceChildren(new Option('All saved pieces',''), ...labels.map(label => new Option(label,label)));
  select.value = savedFilter;
  select.disabled = !labels.length;
  select.onchange = () => { savedFilter = select.value; renderWishlistPage(); };
  grid.innerHTML = visible.map(row => '<div class="saved-tile">' + renderProductCardHtml(row) +
    '<div class="saved-tools"><label>Collection<input maxlength="40" placeholder="e.g. Wedding" value="' +
    escapeHtml(savedLabels.get(row.product.id)) + '"></label><button type="button">Apply</button>' +
    '<label><input type="checkbox"> Compare</label></div></div>').join('');
  const controls = [...grid.querySelectorAll('.saved-tools')];
  comparison = new Set([...comparison].filter(id => visible.some(x => x.product.id === id)));
  const report = document.getElementById('saved-report');
  function refresh() {
    const rows = visible.filter(x => comparison.has(x.product.id));
    controls.forEach((el,i) => {
      const box = el.querySelector('[type=checkbox]');
      box.checked = comparison.has(visible[i].product.id);
      box.disabled = !box.checked && rows.length >= 3;
    });
    report.textContent = rows.length ? rows.length + ' of 3 selected. Choose two or three pieces to compare.' : '';
    if (rows.length < 2) return;
    const fields = [
      ['Piece', x => x.product.title], ['Seller', x => x.sellerStoreName],
      ['From', x => Number.isFinite(listingPrice(x)) ? formatPrice(listingPrice(x)) : 'Sold out'],
      ['Fabric', x => x.product.fabricMaterial], ['Occasion', x => x.product.occasion],
      ...[['Sizes','sizeName'],['Colours','colorName']].map(([label,key]) =>
        [label,x => [...new Set(x.variants.filter(v => v.availableStock > 0).map(v => v[key]).filter(Boolean))].join(', ')])
    ];
    report.innerHTML = '<table><caption>Compare saved pieces</caption>' + fields.map(([label,get],i) =>
      '<tr><th scope="row">'+label+'</th>'+rows.map(row => {
        const value = escapeHtml(get(row) || '—');
        return i ? '<td>'+value+'</td>' : '<th scope="col">'+value+'</th>';
      }).join('')+'</tr>').join('')+'</table>';
  }
  controls.forEach((el,i) => {
    const id = visible[i].product.id;
    const input = el.querySelector('input');
    const apply = el.querySelector('button');
    if(syncActive){input.closest('label').hidden=true;apply.hidden=true;}
    apply.onclick = () => {
      const name = input.value.trim().slice(0,40);
      if (syncActive) return;
      if (name) savedLabels.set(id,name); else savedLabels.delete(id);
      writeList('icm_saved_labels',[...savedLabels]);
      renderWishlistPage();
      select.focus();
    };
    input.onkeydown = e => { if (e.key === 'Enter') apply.click(); };
    el.querySelector('[type=checkbox]').onchange = e => {
      if (e.target.checked && comparison.size < 3) comparison.add(id); else comparison.delete(id);
      refresh();
    };
  });
  refresh();
}

let syncActive=false, syncEpoch=0, syncBusy=false;
function syncMode(active) {
  syncEpoch++;
  syncActive=active;
  const checkbox=document.getElementById('wishlist-sync');
  if(checkbox)checkbox.checked=active;
  for(const btn of document.querySelectorAll('[data-local-wishlist]'))btn.disabled=active;
  if(!active) state.wishlist=readList('icm_wishlist');
  comparison.clear();
  updateWishlistBadge();
}
async function refreshSyncedWishlist(enable=false) {
  if ((!enable&&!syncActive)||!state.customerToken||syncBusy)return;
  const version=++syncEpoch,token=state.customerToken;
  const current=()=>version===syncEpoch&&token===state.customerToken;
  try{
    const res=await fetch('/api/v1/customer/wishlist',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
    const result=await res.json();
    if(!current())return;
    if(!res.ok||!Array.isArray(result.data))throw Error();
    state.wishlist=result.data;
    if(enable)syncMode(true);
    updateWishlistBadge();
    if(state.currentPath==='/wishlist')renderWishlistPage();
    if(state.activePdpProduct)updatePdpWishlistState();
    document.querySelectorAll('.product-card[data-product-id] .card-wishlist-btn').forEach(btn=>{
      const active=state.wishlist.includes(btn.closest('[data-product-id]').dataset.productId);
      btn.classList.toggle('active',active);
      btn.setAttribute('aria-pressed',String(active));
      btn.setAttribute('aria-label',active?'Remove from Wishlist':'Save to Wishlist');
      btn.setAttribute('title',active?'Saved in Wishlist':'Add to Wishlist');
      btn.querySelector('svg')?.setAttribute('fill',active?'currentColor':'none');
    });
  }catch{
    if(!current())return;
    if(enable)syncMode(false);
    showToast('Could not refresh account wishlist. Please retry.');
  }
}
async function setWishlistSync(enabled) {
  if(!enabled){syncMode(false);return;}
  if(syncBusy){syncMode(false);showToast("Wait for the previous save.");return;}
  await refreshSyncedWishlist(true);
}
window.addEventListener?.('focus',()=>refreshSyncedWishlist());
async function editAccountWishlist(productId) {
  if(syncBusy||!state.customerToken)return;
  const token=state.customerToken,version=++syncEpoch;
  syncBusy=true;
  const saved=!state.wishlist.includes(productId);
  try{
    const res=await fetch(scopedURL('/api/v1/customer/wishlist'),{method:'PATCH',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({productId,saved})});
    if(!res.ok)throw Error();
    if(syncActive&&token===state.customerToken&&version===syncEpoch){
      if(!saved)comparison.delete(productId);
      showToast(saved?'Saved to your account':'Removed from your account');
    }
  }catch{if(token===state.customerToken)showToast('Change failed. Check availability and the 200-piece limit.');}
  finally{syncBusy=false;}
  await refreshSyncedWishlist();
}
function toggleWishlistItem(productId) {
  if(syncActive)return editAccountWishlist(productId);
  const idx = state.wishlist.indexOf(productId);
  let isAdded = false;
  if (idx > -1) {
    state.wishlist.splice(idx, 1);
    savedLabels.delete(productId);
    comparison.delete(productId);
    writeList('icm_saved_labels',[...savedLabels]);
    showToast('Removed item from your wishlist');
  } else {
    state.wishlist.push(productId);
    showToast('Saved item to your wishlist');
    isAdded = true;
  }
  writeList('icm_wishlist', state.wishlist);
  updateWishlistBadge();

  // Instant UI feedback on matching buttons across the page
  document.querySelectorAll('.product-card[data-product-id] .card-wishlist-btn').forEach((btn) => {
    if (btn.closest('[data-product-id]').dataset.productId !== String(productId)) return;
    btn.setAttribute('aria-pressed', String(isAdded));
    if (isAdded) {
      btn.classList.add('active');
      btn.setAttribute('aria-label', 'Remove from Wishlist');
      btn.setAttribute('title', 'Saved in Wishlist');
      const svg = btn.querySelector('svg');
      if (svg) svg.setAttribute('fill', 'currentColor');
    } else {
      btn.classList.remove('active');
      btn.setAttribute('aria-label', 'Save to Wishlist');
      btn.setAttribute('title', 'Add to Wishlist');
      const svg = btn.querySelector('svg');
      if (svg) svg.setAttribute('fill', 'none');
    }
  });

  if (state.currentPath === '/wishlist') {
    renderWishlistPage();
  }
}

function updateWishlistBadge() {
  const count = (state.wishlist || []).length;
  const badges = document.querySelectorAll('#wishlist-badge, .wishlist-count-drawer');
  badges.forEach((b) => {
    b.textContent = count;
    b.style.display = count > 0 ? 'inline-block' : 'none';
  });
}

// --------------------------------------------------------------------------
// PAGE 8: SHOPPING BAG / CART (/cart)
// --------------------------------------------------------------------------
let selectedCoupon;
let cartDisplayVersion=0;
async function renderCartPage() {
  const version=++cartDisplayVersion;
  const offer=document.getElementById('demo-offer');
  if(offer)offer.hidden=true;
  if(!state.cart.length)selectedCoupon=undefined;
  const container = document.getElementById('cart-items-container');
  const emptyState = document.getElementById('cart-empty-state');
  const contentGrid = document.getElementById('cart-content-grid');

  if (state.cart.length === 0) {
    if (contentGrid) contentGrid.style.display = 'none';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }

  if (emptyState) emptyState.style.display = 'none';
  if (contentGrid) contentGrid.style.display = 'grid';

  const action = document.querySelector('#view-cart a[href="/checkout"]');
  if (action) action.hidden = true;
  const shippingNoteEl = document.getElementById('shipping-progress-text');
  if (shippingNoteEl) shippingNoteEl.textContent = 'Checking delivery charges…';
  const snapshot = JSON.stringify(state.cart), epoch = routeEpoch;
  // Request Authoritative Repricing from Backend
  const repriceData = await repriceCartOnBackend();

  if (version!==cartDisplayVersion || epoch !== routeEpoch || JSON.stringify(state.cart) !== snapshot) return;
  if (!repriceData || !repriceData.items) {
    if (shippingNoteEl) shippingNoteEl.textContent = 'Delivery charge unavailable.';
    if (container) container.innerHTML = '<p role="alert">Could not verify your bag total.</p><button type="button" class="btn btn-outline-dark" onclick="renderCartPage()">Try again</button>';
    for (const id of ['cart-total-val','cart-tax-val','cart-shipping-val','cart-subtotal-val']) {
      const field = document.getElementById(id);
      if (field) field.textContent = '—';
    }
    return;
  }

  const offerCode=repriceData.shippingOffer||repriceData.demoCoupon;
  if(offer&&offerCode){
    offer.hidden=false;
    const toggle=document.getElementById('toggle-demo-offer');
    toggle.textContent=selectedCoupon?'Remove '+selectedCoupon:'Apply '+offerCode;
    toggle.onclick=()=>{
      selectedCoupon=selectedCoupon?undefined:offerCode;
      renderCartPage();
    };
    document.getElementById('demo-offer-status').textContent=selectedCoupon?
      'Platform delivery saving: '+formatPrice(repriceData.shippingSaved||0):
      'Offer waives platform delivery fees only. Seller charges still apply.';
  }
  // A hidden, delisted or unavailable item can remain in a previously saved bag.
  const checkout = document.querySelector('#view-cart a[href="/checkout"]');
  if (checkout) checkout.hidden = !repriceData.isValidForCheckout;
  const unavailable = state.cart.filter(line => !repriceData.items.some(item => item.variantId === line.variantId));
  // Render items
  if (container) {
    container.innerHTML = repriceData.items
      .map(
        (item) => `
      <div class="cart-item-row">
        <div class="cart-item-thumb">
          <img src="${escapeHtml(productImage(item.imageUrl || item.productImage))}" alt="${escapeHtml(item.productTitle)}">
        </div>
        <div class="cart-item-info">
          <h4 class="cart-item-title">${escapeHtml(item.productTitle)}</h4>
          <span class="cart-item-meta">Size: ${escapeHtml(item.sizeName)} • Color: ${escapeHtml(item.colorName)}</span>
          <span class="cart-item-meta">SKU: ${escapeHtml(item.sku)}</span>
          <div class="cart-item-actions">
            <div class="pdp-quantity-stepper">
              <button onclick="updateCartItemQty('${item.variantId}', ${item.quantity - 1})">−</button>
              <span>${item.quantity}</span>
              <button onclick="updateCartItemQty('${item.variantId}', ${item.quantity + 1})">+</button>
            </div>
            <button class="btn-remove-item" onclick="removeCartItem('${item.variantId}')">Remove</button>
          </div>
          <span class="cart-item-price">₹${item.lineTotal.toLocaleString('en-IN')}</span>
        </div>
      </div>
    `
      )
      .join('');
    const errors = repriceData.validationErrors || [];
    if (errors.length) {
      const issue = document.createElement('p');
      issue.setAttribute('role', 'status');
      issue.textContent = errors.join(' ');
      container.prepend(issue);
    }
    for (const line of unavailable) {
      const remove = document.createElement('button');
      remove.className = 'btn btn-outline-dark btn-sm';
      remove.type = 'button';
      remove.textContent = 'Remove unavailable item';
      remove.addEventListener('click', () => removeCartItem(line.variantId));
      container.append(remove);
    }
  }

  // Render Summary
  const subtotal = repriceData.subtotal || 0;
  const shipping = repriceData.shippingFee || 0;
  const grandTotal = repriceData.totalAmount ?? repriceData.grandTotal ?? (subtotal + shipping);

  const tax = repriceData.taxAmount || 0;

  document.getElementById('cart-subtotal-val').textContent = `₹${subtotal.toLocaleString('en-IN')}`;
  const taxEl = document.getElementById('cart-tax-val');
  if (taxEl) taxEl.textContent = `₹${tax.toLocaleString('en-IN')}`;
  document.getElementById('cart-shipping-val').textContent =
    shipping === 0 ? 'Complimentary' : `₹${shipping.toLocaleString('en-IN')}`;
  document.getElementById('cart-total-val').textContent = `₹${grandTotal.toLocaleString('en-IN')}`;

  const shippingNote = document.getElementById('shipping-progress-text');
  if (shippingNote) shippingNote.textContent = shipping === 0 ? 'No delivery charge on this bag.' : 'Delivery charge included in the total.';
}

async function repriceCartOnBackend() {
  if (state.cart.length === 0) return null;
  try {
    const scope = activeStore, snapshot = JSON.stringify(state.cart);
    const quotedCode=selectedCoupon;
    const res = await fetch('/api/v1/cart/reprice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: state.cart, storefront: activeStore || undefined, coupon:selectedCoupon }),
    });
    const json = await res.json();
    if(scope!==activeStore||quotedCode!==selectedCoupon||snapshot!==JSON.stringify(state.cart))return null;
    if(res.status===400&&quotedCode){
      selectedCoupon=undefined;
      showToast('Offer unavailable. Review the updated total before checkout.');
      return repriceCartOnBackend();
    }
    if (json.success) {
      state.repricedCart = json.data;
      return json.data;
    }
  } catch (err) {
    console.error('Cart repricing failed:', err);
  }
  return null;
}

async function addVariantToCart(variantId, qty = 1) {
  const pendingKey = JSON.stringify([activeStore,variantId]);
  if (pendingAdds.has(pendingKey)) return false;
  pendingAdds.add(pendingKey);
  try {
    return await commitBagLine(variantId, qty);
  } finally {
    pendingAdds.delete(pendingKey);
  }
}

const pendingAdds = new Set();
async function commitBagLine(variantId, qty) {
  const existing = state.cart.find((i) => i.variantId === variantId);
  if (existing) {
    existing.quantity += qty;
  } else {
    state.cart.push({ variantId, quantity: qty });
  }
  writeList(shopCartKey(), state.cart);
  updateCartBadge();
  const scope = activeStore;
  const repriced = await repriceCartOnBackend();
  if (scope !== activeStore) return false;
  if (!repriced?.items?.some(item => item.variantId === variantId)) {
    const line = state.cart.find(item => item.variantId === variantId);
    if (line) line.quantity -= qty;
    state.cart = state.cart.filter(item => item.quantity > 0);
    writeList(shopCartKey(), state.cart);
    updateCartBadge();
    showToast('This item could not be added. Check availability and try again.');
    return false;
  }
  return true;
}

async function quickAddProductToCart(variantId) {
  if (!await addVariantToCart(variantId, 1)) return;
  showToast('Garment added to your curated shopping bag');
}

async function updateCartItemQty(variantId, newQty) {
  if (newQty <= 0) {
    removeCartItem(variantId);
    return;
  }
  const item = state.cart.find((i) => i.variantId === variantId);
  if (item) {
    item.quantity = newQty;
    writeList(shopCartKey(), state.cart);
    updateCartBadge();
    renderCartPage();
  }
}

function removeCartItem(variantId) {
  state.cart = state.cart.filter((i) => i.variantId !== variantId);
  writeList(shopCartKey(), state.cart);
  updateCartBadge();
  renderCartPage();
}

function updateCartBadge() {
  const count = (state.cart || []).reduce((acc, i) => acc + (i.quantity || 1), 0);
  const badges = document.querySelectorAll('#cart-badge, #cart-badge-mobile, .cart-count-drawer');
  badges.forEach((b) => {
    b.textContent = count;
    b.style.display = count > 0 ? 'inline-block' : 'none';
  });
}

// --------------------------------------------------------------------------
// PAGE 9: CHECKOUT PAGE (/checkout)
// --------------------------------------------------------------------------
async function renderCheckoutPage() {
  const mainGrid = document.getElementById('checkout-main-grid');
  const successScreen = document.getElementById('order-success-screen');

  if (successScreen) successScreen.style.display = 'none';
  if (mainGrid) mainGrid.style.display = 'grid';

  if (state.cart.length === 0) {
    navigateTo('/cart');
    return;
  }

  const button = document.getElementById('btn-place-order');
  const mode = document.getElementById('checkout-availability');
  button.disabled = true;
  mode.textContent = 'Checking checkout availability…';
  const [reprice, availability] = await Promise.all([
    repriceCartOnBackend(),
    fetch('/api/v1/checkout/availability').then(response => response.ok ? response.json() : null).catch(() => null),
  ]);
  const simulation = availability?.demo === true;
  if (!simulation) mode.textContent = 'Checkout is currently unavailable.';
  else if (!reprice?.isValidForCheckout) mode.textContent = 'Review your bag before placing an order.';
  else mode.textContent = 'Demo checkout. Use a sample delivery address.';
  if (!reprice) return;
  if (selectedCoupon && simulation && reprice.isValidForCheckout) mode.textContent+=' '+selectedCoupon+' saved '+formatPrice(reprice.shippingSaved||0)+' on platform delivery.';
  button.disabled = !simulation || !reprice.isValidForCheckout;

  const itemsList = document.getElementById('checkout-items-list');
  if (itemsList) {
    itemsList.innerHTML = reprice.items
      .map(
        (i) => `
      <div class="summary-line">
        <span>${escapeHtml(i.productTitle)} (${escapeHtml(i.sizeName)}) × ${i.quantity}</span>
        <strong>₹${i.lineTotal.toLocaleString('en-IN')}</strong>
      </div>
    `
      )
      .join('');
  }

  const subtotal = reprice.subtotal || 0;
  const shipping = reprice.shippingFee || 0;
  const grandTotal = reprice.totalAmount || reprice.grandTotal || (subtotal + shipping);
  const tax = reprice.taxAmount || 0;

  document.getElementById('chk-subtotal-val').textContent = `₹${subtotal.toLocaleString('en-IN')}`;
  const chkTaxEl = document.getElementById('chk-tax-val');
  if (chkTaxEl) chkTaxEl.textContent = `₹${tax.toLocaleString('en-IN')}`;
  document.getElementById('chk-shipping-val').textContent =
    shipping === 0 ? 'Complimentary' : `₹${shipping.toLocaleString('en-IN')}`;
  document.getElementById('chk-total-val').textContent = `₹${grandTotal.toLocaleString('en-IN')}`;
}

async function savedAccountAction(action) {
  const token = state.customerToken, epoch = routeEpoch;
  if(syncActive&&['restore','backup','erase'].includes(action))return;
  const checkout = ['load','save'].includes(action);
  const status = document.getElementById(checkout ? 'saved-checkout-status' : 'saved-account-status');
  const prompts = {
    save:'Replace the address saved to this account? Use sample details in demo mode.',
    forget:'Delete the saved address? Existing orders are unchanged.',
    backup:'Replace your account backup with this browser’s wishlist?',
    erase:'Delete the wishlist backup from your account?',
    restore:'Add the backup to this browser? Saved pieces remain visible after sign-out.',
    export:'Download personal details including order addresses to this device?'
  };
  if (!token) { status.textContent = 'Sign in with a customer account first.'; return; }
  if (prompts[action] && !confirm(prompts[action])) return;
  const fields = {recipientName:'name',phone:'phone',street:'address',city:'city',state:'state',postalCode:'pincode'};
  const current = () => epoch === routeEpoch && state.customerToken === token;
  const request = async (path,body) => {
    const res = await fetch('/api/v1/customer/'+path,{method:body?'PUT':'GET',cache:'no-store',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const result = await res.json();
    if (!current() || !res.ok || !result.success) throw new Error(result.error?.message || 'Unable to access your account.');
    return result;
  };
  status.textContent = 'Working…';
  try {
    if (action==='save' || action==='forget') {
      const address = {country:'India'};
      for (const [field,id] of Object.entries(fields)) if (action==='save') address[field]=document.getElementById('chk-'+id).value.trim();
      await request('saved',{address:action==='save'?address:null});
    } else if (action==='backup' || action==='erase') {
      await request('saved',{products:action==='backup'?state.wishlist:[]});
    } else {
      const saved = (await request('saved')).data;
      if (action==='load') {
        if (!saved.address) { status.textContent='No saved address.';return; }
        for (const [field,id] of Object.entries(fields)) document.getElementById('chk-'+id).value=saved.address[field];
      } else if (action==='restore') {
        state.wishlist=[...new Set([...state.wishlist,...saved.products])];
        writeList('icm_wishlist',state.wishlist);
        updateWishlistBadge();
      } else if (action==='export') {
        const profile = (await request('profile')).data, orders=[];
        let page;
        do {
          page=await request('orders?limit=50&offset='+orders.length);
          orders.push(...page.data);
        } while (page.hasMore && page.data.length);
        if (!current()) return;
        const link=document.createElement('a');
        link.href=URL.createObjectURL(new Blob([JSON.stringify({profile,saved,orders},null,2)],{type:'application/json'}));
        link.download='ikio-account.json';link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),10000);
      }
    }
    if(current())status.textContent='Done.';
  } catch (error) {
    if(current())status.textContent=error.message;
  }
}

let pendingDemoOrder;
async function submitPatronOrder(e) {
  e.preventDefault();
  if (!state.customerToken) {
    showPortalSignIn('customer');
    return;
  }

  const name = document.getElementById('chk-name').value.trim();
  const phone = document.getElementById('chk-phone').value.trim();
  const address = document.getElementById('chk-address').value.trim();
  const city = document.getElementById('chk-city').value.trim();
  const stateVal = document.getElementById('chk-state').value.trim();
  const pincode = document.getElementById('chk-pincode').value.trim();
  const button = document.getElementById('btn-place-order');
  if (button.disabled) return;
  button.disabled = true;
  const payload = {
    items: state.cart,
    storefront: activeStore || undefined,
    paymentMethod: 'DEMO',
    coupon:selectedCoupon,
    shippingAddress: {
      recipientName: name,
      street: address,
      city,
      state: stateVal,
      postalCode: pincode,
      country: 'India',
      phone,
    },
  };

  try {
    const body = JSON.stringify(payload);
    const token = state.customerToken, epoch = routeEpoch;
    if (pendingDemoOrder?.body !== body || pendingDemoOrder.token !== token) {
      pendingDemoOrder = {body, token, key:crypto.randomUUID()};
    }
    const attempt = pendingDemoOrder;
    const res = await fetch('/api/v1/checkout/create-order', {
      method: 'POST',
      headers: {
        'Idempotency-Key': attempt.key,
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.customerToken}`,
      },
      body,
    });

    const json = await res.json();
    if (epoch !== routeEpoch || token !== state.customerToken || attempt !== pendingDemoOrder) return;
    if (json.success && json.data) {
      pendingDemoOrder = undefined;
      if (JSON.stringify(payload.items) !== JSON.stringify(state.cart) || JSON.stringify(payload) !== body) {
        showToast('Order placed. Your updated bag was kept. Check order history.');
        button.disabled = false;
        return;
      }
      // Clear cart
      selectedCoupon=undefined;
      state.cart = [];
      writeList(shopCartKey(), []);
      updateCartBadge();

      // Show success screen
      document.getElementById('checkout-main-grid').style.display = 'none';
      const successScreen = document.getElementById('order-success-screen');
      successScreen.style.display = 'block';
      successScreen.scrollIntoView({ block: 'center', behavior: 'instant' });

      const orderId = json.data.id || json.data.orderId || json.data.orderNumber;
      document.getElementById('confirmed-order-id').textContent = json.data.orderNumber;
      document.getElementById('btn-view-confirmed-order').href = `/account/orders/${orderId}`;

    } else {
      showToast(json.error?.message || 'Could not place the demo order.');
      button.disabled = false;
    }
  } catch (err) {
    console.error('Order submission error:', err);
    showToast('Could not place the demo order. Check order history before trying again.');
    button.disabled = false;
  }
}

// --------------------------------------------------------------------------
// PAGE 10, 11, 12, 13: PATRON DASHBOARD, ORDERS & RETURNS
// --------------------------------------------------------------------------
let accountProfileEpoch=0;
async function renderAccountOverview() {
  const epoch=++accountProfileEpoch,token=state.customerToken,route=routeEpoch;
  const current=()=>epoch===accountProfileEpoch&&token===state.customerToken&&route===routeEpoch;
  const form=document.getElementById('account-profile-form'), status=document.getElementById('account-profile-status');
  if(!form||!status||!token)return;
  form.hidden=true;form.reset();status.textContent='Loading your profile…';
  document.getElementById('acc-user-email').textContent=state.customerEmail||'';
  try{
    const res=await fetch('/api/v1/customer/profile',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
    const result=await res.json();
    if(!current())return;
    if(res.status===401){saveCustomerSession(null);state.customerToken=null;await showPortalSignIn('customer');return;}
    if(!res.ok||!result.success)throw new Error('Profile unavailable.');
    const profile=result.data;
    const staffId=document.getElementById('staff-member-id');
    if(staffId) staffId.textContent=profile.id;
    document.getElementById('acc-user-email').textContent=profile.email;
    form.elements.displayName.value=profile.displayName||'';
    form.elements.phone.value=profile.phone||'';
    form.hidden=false;status.textContent='';
  }catch(err){if(current())status.textContent='Unable to load your profile. Reload to retry.';}
  const sync=document.getElementById('wishlist-sync');
  if(sync)sync.checked=syncActive;
  const toggle=document.getElementById('account-history-enabled');
  if(toggle)toggle.checked=recentHistoryEnabled();
}
async function saveAccountProfile(event){
  event.preventDefault();
  const form=event.currentTarget,button=event.submitter,status=document.getElementById('account-profile-status');
  const token=state.customerToken,epoch=routeEpoch;
  if(!token||!button)return;
  const current=()=>token===state.customerToken&&epoch===routeEpoch&&form.isConnected;
  button.disabled=true;status.textContent='Saving…';
  try{
    const response=await fetch('/api/v1/customer/profile',{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({displayName:form.elements.displayName.value.trim()||null,phone:form.elements.phone.value.trim()||null})});
    const result=await response.json();
    if(!current())return;
    if(!response.ok||!result.success)throw new Error(result.error?.message||'Could not save profile.');
    form.elements.displayName.value=result.data.displayName||'';
    form.elements.phone.value=result.data.phone||'';
    status.textContent='Profile saved.';
  }catch(err){if(current())status.textContent=err.message||'Could not save profile.';}
  finally{button.disabled=false;}
}
async function signOutAllCustomerSessions(){
  const token=state.customerToken;
  if(!token||!confirm('Sign out every session for this account?'))return;
  const status=document.getElementById('account-profile-status');
  const button=document.getElementById('account-sign-out-all');
  button.disabled=true;
  try{
    const response=await fetch('/api/v1/auth/logout-all',{method:'POST',headers:{Authorization:'Bearer '+token}});
    if(!response.ok)throw new Error('Could not confirm session revocation.');
    if(token!==state.customerToken)return;
    saveCustomerSession(null);state.customerToken=null;state.customerEmail='';
    location.reload();
  }catch(err){if(token===state.customerToken)status.textContent=err.message;}
  finally{button.disabled=false;}
}
function recentHistoryEnabled(){
  try{return sessionStorage.getItem('ikio_recent_history_disabled')!=='1';}catch{return false;}
}
function setRecentHistoryEnabled(enabled){
  try{
    if(enabled)sessionStorage.removeItem('ikio_recent_history_disabled');
    else {
      sessionStorage.setItem('ikio_recent_history_disabled','1');
      for (const key of Object.keys(sessionStorage)) if (key.startsWith('ikio_queries:')) sessionStorage.removeItem(key);
      document.getElementById('recent-searches')?.replaceChildren();
      clearRecentlyViewed();
    }
  }catch{showToast('Browser storage unavailable.');}
}
function clearDeviceWishlist(){
  if(!confirm('Remove all items from the wishlist stored in this browser?'))return;
  savedLabels.clear();comparison.clear();writeList('icm_saved_labels',[]);
  state.wishlist=[];writeList('icm_wishlist',[]);updateWishlistBadge();
  document.querySelectorAll('.card-wishlist-btn,.btn-wishlist-pdp').forEach(btn=>{btn.classList.remove('active');btn.querySelector('svg')?.setAttribute('fill','none');btn.setAttribute('aria-label','Save to Wishlist');});
  showToast('Browser wishlist cleared.');
}

let accountOrdersEpoch=0;
async function renderAccountOrders(offset=0) {
  const epoch=++accountOrdersEpoch,route=routeEpoch,token=state.customerToken;
  const current=()=>epoch===accountOrdersEpoch&&route===routeEpoch&&token===state.customerToken;
  offset=Number.isSafeInteger(offset)&&offset>=0&&offset<=100000?offset:0;
  const status=document.getElementById('account-orders-status'),pages=document.getElementById('account-orders-pages');
  const container = document.getElementById('account-orders-list');
  const emptyState = document.getElementById('orders-empty-state');
  if (!container) return;

  if (!state.customerToken) {
    showPortalSignIn('customer');
    return;
  }

  try {
    container.replaceChildren();pages?.replaceChildren();if(emptyState)emptyState.style.display='none';
    if(status)status.textContent='Loading orders…';
    const res = await fetch('/api/v1/customer/orders?limit=20&offset='+offset, {
      headers: { Authorization: `Bearer ${token}` },cache:'no-store',
    });
    const json=await res.json();if(!current())return;
    if(res.status===401){saveCustomerSession(null);state.customerToken=null;await showPortalSignIn('customer');return;}
    if(!res.ok||!json.success)throw new Error('Orders unavailable.');
    const orders=json.data;
    if(status)status.textContent=orders.length?'Showing orders '+(offset+1)+'–'+(offset+orders.length):'No orders on this page.';
    for(const [label,target,enabled] of [['Previous',Math.max(0,offset-20),offset>0],['Next',offset+20,json.hasMore]]){
      if(!enabled||!pages)continue;const button=document.createElement('button');button.type='button';button.className='btn btn-outline-dark';button.textContent=label;button.addEventListener('click',()=>renderAccountOrders(target));pages.append(button);
    }

    if (orders.length === 0) {
      container.innerHTML = '';
      if (emptyState) emptyState.style.display = 'block';
    } else {
      if (emptyState) emptyState.style.display = 'none';
      container.innerHTML = orders
        .map(
          (ord) => `
        <div class="order-card">
          <div class="order-card-header">
            <div class="order-meta-info">
              <span>Order ID</span>
              <strong>${escapeHtml(ord.orderNumber)}</strong>
            </div>
            <div class="order-meta-info">
              <span>Placed On</span>
              <strong>${new Date(ord.createdAt).toLocaleDateString()}</strong>
            </div>
            <div class="order-meta-info">
              <span>Total Payable</span>
              <strong>${formatPrice(ord.totalAmount)}</strong>
            </div>
            <span class="status-pill ${ord.paymentStatus === 'PAID' ? 'paid' : 'pending'}">${ord.paymentStatus}</span>
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 12px;">
            <span style="font-size: 0.85rem; color: var(--color-stone-muted);">${ord.subOrders.reduce((count, subOrder) => count + subOrder.items.reduce((sum,item)=>sum+item.quantity,0), 0)} item(s)</span>
            <a href="/account/orders/${encodeURIComponent(ord.id)}" class="btn btn-outline-gold btn-sm">Inspect Order Package →</a>
          </div>
        </div>
      `
        )
        .join('');
    }
  } catch (err) {
    if(current()&&status)status.textContent='Unable to load orders. Please reload to try again.';
  }
}

function packageProgress(part){
  const steps=['PLACED','PROCESSING','DISPATCHED','IN_TRANSIT','DELIVERED'];
  const current=steps.indexOf(part.status);
  if(current<0)return '';
  const dates={DISPATCHED:part.dispatchedAt,DELIVERED:part.deliveredAt};
  return '<ol class="package-progress" aria-label="Package progress">'+steps.map((step,index)=>{
    const raw=dates[step];
    const date=raw&&index<=current?new Date(raw):null;
    const stamp=date&&Number.isFinite(date.getTime())?
      '<time datetime="'+date.toISOString()+'">'+date.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'})+'</time>':'';
    return '<li '+(index===current?'aria-current="step"':index<current?'class="past"':'')+'>'+orderStatusLabel(step)+stamp+'</li>';
  }).join('')+'</ol>';
}

async function renderAccountOrderDetail(orderId) {
  const container = document.getElementById('order-detail-content');
  const crumb = document.getElementById('order-detail-crumb');
  if (!container) return;

  if (crumb) crumb.textContent = orderId;
  container.textContent = 'Loading order…';

  if (!state.customerToken) {
    showPortalSignIn('customer');
    return;
  }

  const token = state.customerToken;
  const isCurrentOrder = () => state.customerToken === token &&
    state.currentPath?.replace(/\/$/, '') === `/account/orders/${orderId}`;
  try {
    const res = await fetch(`/api/v1/customer/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json();
    if (!isCurrentOrder()) return;

    if (!res.ok || !json.success || !json.data) {
      container.textContent = res.status===404?'Order details not found.':'Unable to load order details. Please try again.';
      return;
    }

    const order = json.data;
    const { subOrders } = order;
    if (crumb) crumb.textContent = order.orderNumber;

    container.innerHTML = `
      <div class="order-card-header">
        <div>
          <h2 style="font-family: var(--font-heading); margin: 0 0 4px; color: var(--color-warm-white);">Order ${escapeHtml(order.orderNumber)}</h2>
          <span style="font-size: 0.8rem; color: var(--color-stone-muted);">Placed on ${new Date(order.createdAt).toLocaleString()}</span>
        </div>
        <span class="status-pill ${order.paymentStatus === 'PAID' ? 'paid' : 'pending'}">${order.paymentStatus}</span>
      </div>

      <h3 style="font-family: var(--font-heading); margin: 24px 0 12px; color: var(--color-warm-white);">Artisan Guild Packages (${subOrders.length})</h3>
      <div style="display: flex; flex-direction: column; gap: 16px;">
        ${subOrders
          .map(
            (so) => `
          <div style="background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.06); padding: 18px; border-radius: 6px;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
              <span style="font-size: 0.8rem; color: var(--color-zari-gold); text-transform: uppercase;">Package ${escapeHtml(so.subOrderNumber)}</span>
              <span class="status-pill ${escapeHtml(so.status.toLowerCase())}">${escapeHtml(orderStatusLabel(so.status))}</span>
            </div>
            <div style="font-size: 0.9rem; color: var(--color-warm-white); margin-bottom: 8px;">
              ${so.items.map((i) => `<div class="order-return-line">
                <span>${escapeHtml(i.productName)} (${escapeHtml(i.size)}) × ${i.quantity} — ₹${i.lineTotal.toLocaleString('en-IN')}</span>
                ${renderOrderReturnControl(order.id, i, order.returnableQuantities?.[i.id])}
              </div>`).join('')}
            </div>
            ${packageProgress(so)}
            ${so.trackingNumber ? `<span style="font-size: 0.78rem; color: var(--color-stone-muted);">Courier Tracking: <strong>${escapeHtml(so.trackingNumber)}</strong>${so.carrierName ? ' (' + escapeHtml(so.carrierName) + ')' : ''}</span>` : ''}
          </div>
        `
          )
          .join('')}
      </div>

      <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid rgba(255,255,255,0.08); display: flex; justify-content: space-between; align-items: baseline;">
        <span style="font-size: 1rem; color: var(--color-warm-white);">Total Order Amount:</span>
        <strong style="font-size: 1.4rem; color: var(--color-zari-gold);">${formatPrice(order.totalAmount)}</strong>
      </div>

      <div style="margin-top: 24px;">
        <a href="/account/returns" class="btn btn-outline-dark btn-sm">View return requests</a>
      </div>
    `;
  } catch (err) {
    if (isCurrentOrder()) container.textContent = 'Could not load order details.';
  }
}

// --------------------------------------------------------------------------
// SELLER & ADMIN CONSOLE HANDLERS
// --------------------------------------------------------------------------
function orderStatusLabel(status) {
  return String(status || '').toLowerCase().replaceAll('_', ' ');
}

// --------------------------------------------------------------------------
// SPATIAL EXPERIENCE & ATELIER HOTSPOTS
// --------------------------------------------------------------------------
const atelierScenes = {
  mithila: {
    img: '/assets/campaigns/campaign-craft-storytelling.jpg',
    badge: 'Mithila Master Guild',
    title: 'Bamboo Quill Nib Technique',
    desc: 'Artisans slice seasoned bamboo stems into microscopic nibs wrapped in raw cotton slivers. This capillary reservoir allows continuous organic linework without mechanical drafting.',
    origin: 'Jitwarpur, Madhubani (GI Origin)',
    time: '24–36 Days per Saree',
    purity: 'Pure Hand-Drawn Natural Silk',
    captionTag: 'Master Atelier Documentation',
    captionTitle: 'Madhubani, Mithila Heritage Cluster',
  },
  varanasi: {
    img: '/assets/campaigns/campaign-sarees.jpg',
    badge: 'Varanasi Royal Handloom',
    title: 'Kadhwa Pure Zari Weaving',
    desc: 'Each booti motif is engraved individually on the pit loom using pure silver and electroplated gold zari filaments. Unlike machine cuts, the reverse shows no loose floating threads.',
    origin: 'Chowk Varanasi, UP (GI Origin)',
    time: '45–60 Days per Brocade',
    purity: 'Tested Pure Silver Metallic Thread',
    captionTag: 'GI Master Pit-Loom Weaving',
    captionTitle: 'Varanasi Heritage Handloom Looms',
  },
  jaipur: {
    img: '/assets/campaigns/campaign-menswear.jpg',
    badge: 'Jaipur Royal Bespoke',
    title: 'Imperial Bandhgala Bias Cut',
    desc: 'Handwoven raw silk canvas structured with hair-canvas interlining. Curved seams conform to the natural posture without rigid padding.',
    origin: 'Johari Bazaar, Jaipur (Royal Atelier)',
    time: '18 Days per Royal Ensemble',
    purity: 'Wild Raw Mulberry Silk Canvas',
    captionTag: 'Aristocratic Bespoke Tailoring',
    captionTitle: 'Johari Bazaar Royal Tailoring Studio',
  },
};

function switchAtelierScene(sceneKey) {
  const data = atelierScenes[sceneKey];
  if (!data) return;

  const sceneImg = document.getElementById('atelier-scene-img');
  if (sceneImg) sceneImg.src = data.img;

  const tagEl = document.getElementById('atelier-caption-tag');
  if (tagEl && data.captionTag) tagEl.textContent = data.captionTag;

  const captionTitleEl = document.getElementById('atelier-caption-title');
  if (captionTitleEl && data.captionTitle) captionTitleEl.textContent = data.captionTitle;

  document.querySelectorAll('.atelier-tab-btn').forEach((btn) => {
    btn.classList.remove('active');
    btn.setAttribute('aria-selected', 'false');
  });
  const targetTab = document.getElementById(`atelier-tab-${sceneKey}`);
  if (targetTab) {
    targetTab.classList.add('active');
    targetTab.setAttribute('aria-selected', 'true');
  }

  const badgeEl = document.getElementById('drawer-region-badge');
  if (badgeEl) badgeEl.textContent = data.badge;

  const titleEl = document.getElementById('drawer-feature-title');
  if (titleEl) titleEl.textContent = data.title;

  const descEl = document.getElementById('drawer-feature-desc');
  if (descEl) descEl.textContent = data.desc;

  const originEl = document.getElementById('drawer-meta-origin');
  if (originEl) originEl.textContent = data.origin;

  const timeEl = document.getElementById('drawer-meta-time');
  if (timeEl) timeEl.textContent = data.time;

  const purityEl = document.getElementById('drawer-meta-purity');
  if (purityEl) purityEl.textContent = data.purity;
}

function activateHotspot(idx) {
  document.querySelectorAll('.spatial-hotspot').forEach((el) => el.classList.remove('active'));
  const hs = document.getElementById(`atelier-hotspot-${idx}`);
  if (hs) hs.classList.add('active');

  if (idx === 1) {
    document.getElementById('drawer-feature-title').textContent = 'Bamboo Quill Nib Technique';
    document.getElementById('drawer-feature-desc').textContent =
      'Artisans slice seasoned bamboo stems into microscopic nibs wrapped in raw cotton slivers. This capillary reservoir allows continuous organic linework without mechanical drafting.';
  } else if (idx === 2) {
    document.getElementById('drawer-feature-title').textContent = 'Forest Botanicals & Turmeric Dye';
    document.getElementById('drawer-feature-desc').textContent =
      'Colors are rendered exclusively from boiled madder root, crushed Aparajita petals, turmeric rhizomes, and lamp soot mixed with pure acacia gum binder.';
  } else if (idx === 3) {
    document.getElementById('drawer-feature-title').textContent = 'Handloom Warp Tensioning';
    document.getElementById('drawer-feature-desc').textContent =
      'Master pit-loom tension ensures rhythmic density across wild Tussar fiber yarns, delivering unmatched tactile drape and longevity.';
  }
}

function initSpatialExperience() {
  const stage = document.getElementById('hero-stage');
  const card = document.getElementById('spatial-card-hero');
  if (!stage || !card) return;

  stage.addEventListener('mousemove', (e) => {
    const rect = stage.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;
    const rotY = (x / (rect.width / 2)) * 9;
    const rotX = (-y / (rect.height / 2)) * 9;
    card.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
  });

  stage.addEventListener('mouseleave', () => {
    card.style.transform = 'rotateX(0deg) rotateY(0deg)';
  });
}

// --------------------------------------------------------------------------
// TOAST NOTIFICATION & UI UTILITIES
// --------------------------------------------------------------------------
let toastTimer = null;
function showToast(message) {
  const toast = document.getElementById('atelier-toast');
  if (!toast) return;
  if (toastTimer) clearTimeout(toastTimer);
  toast.innerHTML = `<span style="color: var(--color-zari-gold, #C49752); margin-right: 6px;">✦</span> ${escapeHtml(message)}`;
  toast.style.display = 'block';
  toast.style.animation = 'none';
  void toast.offsetWidth; // Reflow
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) toast.style.animation = 'toastFadeIn 0.3s ease-out';
  toastTimer = setTimeout(() => {
    toast.style.display = 'none';
  }, 3200);
}

function toggleMobileNav(forceState) {
  const drawer = document.getElementById('mobile-drawer');
  const backdrop = document.getElementById('mobile-drawer-backdrop');
  const toggleBtn = document.getElementById('mobile-menu-toggle');
  if (!drawer) return;

  const shouldOpen = typeof forceState === 'boolean' ? forceState : !drawer.classList.contains('active');
  if (shouldOpen) {
    drawer.inert = false;
    drawer.classList.add('active');
    if (backdrop) backdrop.classList.add('active');
    document.body.classList.add('nav-drawer-open');
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'true');
    const firstFocusable = drawer.querySelector('button, a, input');
    if (firstFocusable) firstFocusable.focus();
  } else {
    drawer.classList.remove('active');
    if (backdrop) backdrop.classList.remove('active');
    document.body.classList.remove('nav-drawer-open');
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', 'false');
      toggleBtn.focus();
    }
    drawer.inert = true;
  }
}

function toggleDrawerAccordion(accordionId) {
  const acc = document.getElementById(accordionId);
  if (!acc) return;
  const headerBtn = acc.querySelector('.drawer-accordion-header');
  const isOpen = acc.classList.contains('active');

  if (isOpen) {
    acc.classList.remove('active');
    if (headerBtn) headerBtn.setAttribute('aria-expanded', 'false');
  } else {
    acc.classList.add('active');
    if (headerBtn) headerBtn.setAttribute('aria-expanded', 'true');
  }
}

function productImage(value) {
  if (typeof value === 'string' && value.trim()) {
    try {
      const url = new URL(value, location.origin);
      if (url.protocol === 'https:' || url.protocol === 'http:') return url.origin === location.origin ? url.pathname + url.search : url.href;
    } catch { /* Use explicitly labelled unavailable image. */ }
  }
  return '/assets/product-image-unavailable.svg';
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function syncCategoryNavigationCounts() {
  if (!state.categories || state.categories.length === 0) return;
  state.categories.forEach((cat) => {
    const count = cat.productCount !== undefined ? cat.productCount : 0;
    const elements = document.querySelectorAll(`.count-${cat.id}`);
    elements.forEach((el) => {
      el.textContent = count;
    });
  });
}

let searchDebounceTimer = null;
let searchSuggestionEpoch = 0;
let searchLastActiveElement = null;

function trapSearchOverlayFocus(e) {
  const overlay = document.getElementById('search-overlay');
  if (!overlay || !overlay.classList.contains('active')) return;
  if (e.key !== 'Tab') return;

  const focusables = Array.from(overlay.querySelectorAll(
    'button:not([disabled]), input:not([disabled]), a[href]:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )).filter((el) => el.offsetParent !== null && window.getComputedStyle(el).visibility !== 'hidden');

  if (focusables.length === 0) return;

  const firstFocusable = focusables[0];
  const lastFocusable = focusables[focusables.length - 1];

  if (!overlay.contains(document.activeElement)) {
    e.preventDefault();
    firstFocusable.focus();
    return;
  }

  if (e.shiftKey) {
    if (document.activeElement === firstFocusable) {
      e.preventDefault();
      lastFocusable.focus();
    }
  } else {
    if (document.activeElement === lastFocusable) {
      e.preventDefault();
      firstFocusable.focus();
    }
  }
}

function openSearchOverlay() {
  const overlay = document.getElementById('search-overlay');
  const input = document.getElementById('search-overlay-input');
  if (!overlay) return;
  searchLastActiveElement = document.activeElement;
  overlay.classList.add('active');
  overlay.setAttribute('aria-hidden', 'false');
  document.body.classList.add('nav-drawer-open');
  document.addEventListener('keydown', trapSearchOverlayFocus);
  if (input) {
    input.focus();
    input.select();
  }
  setTimeout(() => {
    if (input) {
      input.focus();
      input.select();
    }
  }, 50);
}

function closeSearchOverlay() {
  const overlay = document.getElementById('search-overlay');
  const resultsContainer = document.getElementById('search-live-results');
  if (resultsContainer) {
    resultsContainer.style.display = 'none';
    resultsContainer.innerHTML = '';
  }
  if (!overlay) return;
  document.removeEventListener('keydown', trapSearchOverlayFocus);
  overlay.classList.remove('active');
  overlay.setAttribute('aria-hidden', 'true');
  const drawer = document.getElementById('mobile-drawer');
  if (!drawer || !drawer.classList.contains('active')) {
    document.body.classList.remove('nav-drawer-open');
  }
  if (searchLastActiveElement && typeof searchLastActiveElement.focus === 'function') {
    searchLastActiveElement.focus();
  } else {
    const trigger = document.getElementById('header-search-trigger');
    if (trigger) trigger.focus();
  }
}

function openSearchOverlayFromDrawer() {
  toggleMobileNav(false);
  setTimeout(() => {
    openSearchOverlay();
  }, 120);
}

function selectCuratedSearch(term) {
  const input = document.getElementById('search-overlay-input');
  if (input) {
    input.value = term;
    handleOverlaySearchSubmit(new Event('submit'));
  }
}

function handleSearchOverlayInput(e) {
  const val = e.target.value.trim();
  const epoch = ++searchSuggestionEpoch;
  const store = activeStore;
  const resultsContainer = document.getElementById('search-live-results');
  if (!resultsContainer) return;

  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);

  if (!val || val.length < 2) {
    resultsContainer.style.display = 'none';
    resultsContainer.innerHTML = '';
    return;
  }

  searchDebounceTimer = setTimeout(async () => {
    try {
      const res = await fetch(scopedURL('/api/v1/products?q=' + encodeURIComponent(val) + '&limit=5', store));
      const json = await res.json();
      if (epoch !== searchSuggestionEpoch || store !== activeStore) return;
      resultsContainer.style.display = 'block';
      if (!res.ok || !json.success) throw new Error('Search unavailable');
      if (!json.success || !json.data || json.data.length === 0) {
        resultsContainer.innerHTML = `
          <div style="padding: 1.5rem; text-align: center; color: var(--color-charcoal-light); font-size: 0.88rem;">
            No handcrafted pieces matching "<strong>${escapeHtml(val)}</strong>". Try searching "silk", "zari", "kurta", or "lehenga".
          </div>
        `;
        return;
      }

      const items = json.data.slice(0, 5);
      resultsContainer.innerHTML = items
        .map(
          (item) => {
            const p = item.product || item;
            const img = productImage(Array.isArray(p.images) ? p.images[0] : undefined);
            const available = (item.variants || []).filter(v=>v.availableStock>0);
            const price = available.length ? Math.min(...available.map(v=>v.price)) : null;
            return `
        <a href="${escapeHtml(scopedURL('/product/' + encodeURIComponent(p.slug), store))}" class="search-live-item" onclick="closeSearchOverlay()" style="display: flex; align-items: center; gap: 1rem; padding: 0.75rem 1rem; border-bottom: 1px solid var(--color-border, #eee); text-decoration: none; color: inherit; transition: background 0.15s ease;">
          <img src="${escapeHtml(img)}" alt="${escapeHtml(p.title)}" style="width: 44px; height: 56px; object-fit: cover; border-radius: 2px;" />
          <div style="flex: 1; min-width: 0;">
            <div style="font-family: var(--font-serif-display, serif); font-size: 0.92rem; font-weight: 500; color: #171513; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(p.title)}</div>
            <div style="font-size: 0.76rem; color: #7E7B73;">${p.fabricMaterial ? escapeHtml(p.fabricMaterial) + ' • ' : ''}${price===null?'Unavailable':formatPrice(price)}</div>
          </div>
        </a>
      `;
          }
        )
        .join('');
    } catch (err) {
      if (epoch === searchSuggestionEpoch && store === activeStore) {
        resultsContainer.style.display = 'block';
        resultsContainer.textContent = 'Search is temporarily unavailable. Please try again.';
      }
    }
  }, 220);
}

function handleOverlaySearchSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();
  const input = document.getElementById('search-overlay-input');
  if (!input) return;
  const q = input.value.trim();
  closeSearchOverlay();
  if (q) {
    navigateTo(scopedURL(`/search?q=${encodeURIComponent(q)}`));
  }
}

// Global Keyboard Accessibility (Escape key handling)
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeQuickView();
    const searchOverlay = document.getElementById('search-overlay');
    if (searchOverlay && searchOverlay.classList.contains('active')) {
      closeSearchOverlay();
      return;
    }
    const drawer = document.getElementById('mobile-drawer');
    if (drawer && drawer.classList.contains('active')) {
      toggleMobileNav(false);
      return;
    }
  }
});

function updateAdminNavVisibility() {
  const isAdmin = !!state.adminToken;
  const drawerAdmin = document.getElementById('drawer-admin-section');
  const footerAdmin = document.getElementById('footer-admin-link');
  const footerSeparator = document.getElementById('footer-admin-separator');
  if (drawerAdmin) drawerAdmin.style.display = isAdmin ? 'block' : 'none';
  if (footerAdmin) footerAdmin.style.display = isAdmin ? 'inline' : 'none';
  if (footerSeparator) footerSeparator.style.display = isAdmin ? 'inline' : 'none';
}

// ==========================================================================
// INTERSECTION OBSERVER SCROLL REVEALS
// ==========================================================================
let revealObserver = null;

function initScrollReveals() {
  const elements = document.querySelectorAll('.reveal-on-scroll');
  if (!elements.length) return;

  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    elements.forEach((el) => el.classList.add('revealed'));
    return;
  }

  if (!('IntersectionObserver' in window)) {
    elements.forEach((el) => el.classList.add('revealed'));
    return;
  }

  if (revealObserver) {
    revealObserver.disconnect();
  }

  revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          revealObserver.unobserve(entry.target);
        }
      });
    },
    {
      root: null,
      threshold: 0.08,
      rootMargin: '0px 0px -30px 0px',
    }
  );

  elements.forEach((el) => {
    if (!el.classList.contains('revealed')) {
      revealObserver.observe(el);
    }
  });
}

// ==========================================================================
// RECENTLY VIEWED STORAGE & RENDERER (PRIVACY-CONSCIOUS)
// ==========================================================================
function trackRecentlyViewed(productId) {
  if (!productId || !recentHistoryEnabled()) return;
  try {
    let recent = JSON.parse(sessionStorage.getItem('icm_recently_viewed') || '[]');
    recent = recent.filter((id) => id !== productId);
    recent.unshift(productId);
    if (recent.length > 4) recent = recent.slice(0, 4);
    sessionStorage.setItem('icm_recently_viewed', JSON.stringify(recent));
  } catch (err) {
    // Session storage non-blocking
  }
}

async function renderRecentlyViewed() {
  const section = document.getElementById('recently-viewed-section');
  const grid = document.getElementById('recently-viewed-grid');
  if (!section || !grid) return;

  try {
    const raw = recentHistoryEnabled()?sessionStorage.getItem('icm_recently_viewed'):null;
    if (!raw) {
      section.style.display = 'none';
      return;
    }
    const recentIds = JSON.parse(raw);
    if (!Array.isArray(recentIds) || recentIds.length === 0) {
      section.style.display = 'none';
      return;
    }

    if (!state.products || state.products.length === 0) {
      await loadAllProducts();
    }

    const matchedProducts = [];
    for (const id of recentIds) {
      const found = (state.products || []).find((p) => p.product.id === id);
      if (found) matchedProducts.push(found);
    }

    if (matchedProducts.length === 0) {
      section.style.display = 'none';
      return;
    }

    const picks = document.getElementById('history-picks');
    if (picks) {
      const suggestions = suggestFromViews(state.products,matchedProducts);
      picks.replaceChildren();
      picks.hidden = !suggestions.length;
      if (suggestions.length) picks.innerHTML = '<h3>Based on your recent views</h3><div class="product-cards-grid product-grid">'+
        suggestions.map(row=>renderProductCardHtml(row)).join('')+'</div>';
    }
    grid.innerHTML = matchedProducts.map((p) => renderProductCardHtml(p)).join('');
    section.style.display = 'block';
    initScrollReveals();
  } catch (err) {
    section.style.display = 'none';
  }
}

function clearRecentlyViewed() {
  try {
    sessionStorage.removeItem('icm_recently_viewed');
  } catch (e) {}
  const section = document.getElementById('recently-viewed-section');
  if (section) section.style.display = 'none';
  showToast('Recently viewed history cleared');
}

// ==========================================================================
// PRODUCT QUICK VIEW MODAL (Lightweight Visual Inspection)
// ==========================================================================
let quickViewEpoch=0;
async function openQuickView(slug, store=activeStore) {
  const epoch=++quickViewEpoch, route=routeEpoch;
  const backdrop = document.getElementById('quick-view-backdrop');
  const modal = document.getElementById('quick-view-modal');
  const content = document.getElementById('quick-view-content');
  if (!backdrop || !modal || !content) return;

  let item;
  try {
    const res=await fetch(scopedURL('/api/v1/products/'+encodeURIComponent(slug),store));
    const json=await res.json();
    if(epoch!==quickViewEpoch||route!==routeEpoch)return;
    if(!res.ok||!json.success)throw new Error('Preview unavailable');
    item=json.data;
  }catch{if(epoch===quickViewEpoch&&route===routeEpoch)showToast('Product preview unavailable. Open the product page to retry.');return;}
  trackRecentlyViewed(item.product.id);

  const prod = item.product;
  const available = (item.variants || []).filter(v=>v.availableStock>0).sort((a,b)=>a.price-b.price);
  const primaryVariant = available[0] || item.variants?.[0] || {};
  const discountPct =
    primaryVariant.mrp && primaryVariant.price
      ? Math.round(((primaryVariant.mrp - primaryVariant.price) / primaryVariant.mrp) * 100)
      : 0;
  const images = (prod.images?.length ? prod.images : [null]).map(productImage);
  const mainImage = images[0];

  content.innerHTML = `
    <div class="quick-view-grid">
      <div class="quick-view-media-wrap">
        <div class="quick-view-media" id="quick-view-stage" onclick="toggleQuickViewZoom(this)">
          <img src="${escapeHtml(mainImage)}" alt="${escapeHtml(prod.title)}" id="quick-view-main-img">
          <span class="quick-view-zoom-hint">Click to Zoom 2×</span>
        </div>
        ${images.length > 1 ? `
          <div class="quick-view-thumbs-strip">
            ${images.map((img, idx) => `
              <div class="quick-view-thumb ${idx === 0 ? 'active' : ''}" data-image="${escapeHtml(img)}" onclick="switchQuickViewImg(this.dataset.image, this)">
                <img src="${escapeHtml(img)}" alt="${escapeHtml(prod.title)} thumbnail ${idx + 1}">
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
      <div class="quick-view-details">
        <span class="quick-view-seller">By ${escapeHtml(item.sellerStoreName || 'Seller')}</span>
        <h2 class="quick-view-title" id="quick-view-title">${escapeHtml(prod.title)}</h2>
        <div class="quick-view-price-row">
          <span class="quick-view-price">${available.length ? (available.some(v=>v.price!==primaryVariant.price)?"From ":"")+formatPrice(primaryVariant.price) : "Unavailable"}</span>
          ${primaryVariant.mrp && primaryVariant.mrp > primaryVariant.price ? `<span class="quick-view-mrp">${formatPrice(primaryVariant.mrp)}</span>` : ''}
          ${discountPct > 0 ? `<span class="quick-view-discount">${discountPct}% OFF</span>` : ''}
        </div>
        <div class="quick-view-stock-badge">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>
          <span>${primaryVariant.availableStock > 0 ? 'In stock' : 'Out of stock'}</span>
        </div>
        <ul class="quick-view-craft-notes">
          <li><strong>Fabric:</strong> ${escapeHtml(prod.fabricMaterial || 'Not specified')}</li>
          <li><strong>Craft Tradition:</strong> ${escapeHtml(prod.brandClaim || 'Not specified')}</li>
          <li><strong>Occasion & Fit:</strong> ${escapeHtml(prod.occasion || 'Not specified')} • ${escapeHtml(prod.fit || 'Not specified')}</li>
        </ul>
        <div class="quick-view-actions-stack">
          <a href="${escapeHtml(scopedURL('/product/' + encodeURIComponent(prod.slug),store))}" class="btn btn-gold btn-block" onclick="closeQuickView()">
            View Full Product Details →
          </a>
          ${item.variants.length===1 ? `<button type="button" class="btn btn-outline-dark btn-block" data-variant-id="${escapeHtml(primaryVariant.id)}" ${primaryVariant.availableStock > 0 ? '' : 'disabled'} onclick="quickAddProductToCart(this.dataset.variantId); closeQuickView();">${primaryVariant.availableStock>0?'Add to bag':'Out of stock'}</button>` : '<p>Choose your colour and size on the product page.</p>'}
        </div>
      </div>
    </div>
  `;

  // Attach hover-pan logic when zoomed
  const qvStage = document.getElementById('quick-view-stage');
  const qvImg = document.getElementById('quick-view-main-img');
  if (qvStage && qvImg) {
    qvStage.onmousemove = (e) => {
      if (!qvStage.classList.contains('is-zoomed')) return;
      const rect = qvStage.getBoundingClientRect();
      const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
      qvImg.style.transformOrigin = `${x}% ${y}%`;
    };
  }

  backdrop.style.display = 'block';
  modal.style.display = 'block';
  document.body.style.overflow = 'hidden';
}

function toggleQuickViewZoom(stageEl) {
  if (!stageEl) return;
  const isZoomed = stageEl.classList.toggle('is-zoomed');
  const hint = stageEl.querySelector('.quick-view-zoom-hint');
  if (hint) {
    hint.textContent = isZoomed ? 'Click to Reset' : 'Click to Zoom 2×';
  }
  const img = stageEl.querySelector('img');
  if (img && !isZoomed) {
    img.style.transformOrigin = 'center center';
  }
}

function switchQuickViewImg(src, thumbEl) {
  const mainImg = document.getElementById('quick-view-main-img');
  if (mainImg) mainImg.src = src;
  document.querySelectorAll('.quick-view-thumb').forEach((el) => el.classList.remove('active'));
  if (thumbEl) thumbEl.classList.add('active');
}

function closeQuickView() {
  ++quickViewEpoch;
  const backdrop = document.getElementById('quick-view-backdrop');
  const modal = document.getElementById('quick-view-modal');
  if (backdrop) backdrop.style.display = 'none';
  if (modal) modal.style.display = 'none';
  document.body.style.overflow = '';
}

// ==========================================================================
// BACK TO TOP BUTTON
// ==========================================================================
function initBackToTop() {
  const btn = document.getElementById('back-to-top-btn');
  if (!btn) return;

  window.addEventListener(
    'scroll',
    () => {
      if (window.scrollY > 400) {
        btn.classList.add('visible');
      } else {
        btn.classList.remove('visible');
      }
    },
    { passive: true }
  );
}

function scrollToTop() {
  const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({
    top: 0,
    behavior: prefersReduced ? 'auto' : 'smooth',
  });
}


// Local filters for the currently authorized table. Never issue writes while filtering.
function mountWorklist(body, label, groups = {}, channels = {}) {
  const table = body.closest('table');
  const anchor = body.closest('.table-responsive') || table;
  if (!anchor) return;
  const id = body.id + '-filters';
  const previous = document.getElementById(id);
  const rows = Array.from(body.rows).filter(row => row.cells.length > 1);
  if (!rows.length) {
    previous?.remove();
    return;
  }
  // Keep the actual controls mounted so refresh preserves focus, caret and composition.
  const bar = previous || document.createElement('div');
  const search = bar.querySelector('input') || document.createElement('input');
  const select = bar.querySelector('[name="priority"]') || document.createElement('select');
  const channel = bar.querySelector('[name="sales-channel"]') || document.createElement('select');
  const count = bar.querySelector('output') || document.createElement('output');
  const clear = bar.querySelector('button') || document.createElement('button');
  const hasChannels = Object.keys(channels).length > 0;
  const hint = bar.querySelector('.ik-worklist-hint') || document.createElement('p');
  if (!previous) {
    bar.className = hasChannels ? 'ik-worklist ik-channel-tools' : 'ik-worklist';
    bar.id = id;
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', label);
    search.type = 'search';
    search.autocomplete = 'off';
    search.placeholder = label;
    search.setAttribute('aria-label', label);
    select.name = 'priority';
    select.setAttribute('aria-label', 'Filter ' + label.toLowerCase());
    channel.name = 'sales-channel';
    channel.setAttribute('aria-label', 'Sales channel');
    for (const control of [search, select, channel]) control.setAttribute('aria-controls', body.id);
    count.setAttribute('aria-live', 'polite');
    clear.type = 'button';
    clear.textContent = 'Reset';
    bar.append(search);
    if (Object.keys(groups).length) bar.append(select);
    if (hasChannels) bar.append(channel);
    bar.append(count, clear);
    if (hasChannels) {
      hint.className = 'ik-worklist-hint';
      hint.textContent = 'No matches. Try another channel or reset the filters.';
      hint.hidden = true;
      bar.append(hint);
    }
    anchor.before(bar);
  }
  function updateOptions(control, field, all, choices) {
    const value = control.value;
    control.replaceChildren(new Option(all + ' (' + rows.length + ')', ''));
    for (const [key, name] of Object.entries(choices)) {
      const total = rows.filter(row => row.dataset[field] === key).length;
      control.add(new Option(name + ' (' + total + ')', key));
    }
    control.value = value;
  }
  updateOptions(select, 'priority', 'All', groups);
  updateOptions(channel, 'channel', 'All channels', channels);
  const index = rows.map(row => [row, row.textContent.toLowerCase().replace(/\s+/g,' ')]);
  const refresh = () => {
    const term = search.value.trim().toLowerCase();
    let shown = 0;
    for (const [row, text] of index) {
      row.classList.add('ik-filtered');
      row.hidden = (!!select.value && row.dataset.priority !== select.value) ||
        (!!channel.value && row.dataset.channel !== channel.value) || !text.includes(term);
      if (!row.hidden) shown++;
    }
    hint.hidden = shown !== 0;
    count.textContent = shown + ' of ' + rows.length + ' shown';
  };
  clear.onclick = () => { search.value = ''; select.value = ''; channel.value = ''; refresh(); search.focus(); };
  channel.onchange = select.onchange = search.oninput = refresh;
  refresh();
}

const staffPanelVersions = {seller:0,customer:0};
async function staffPanel(portal,method='GET',suffix='',memberId) {
  const node = document.getElementById(portal+'-staff');
  const token = state[portal+'Token'];
  if (!node || !token) return;
  const version = ++staffPanelVersions[portal];
  const current = () => node.isConnected && token === state[portal+'Token'] && version === staffPanelVersions[portal];
  const base = '/api/v1/'+portal+'/staff';
  node.textContent = 'Loading…';
  async function send(path,verb,body) {
    const response = await fetch(base+path, {
      method:verb,cache:'no-store',signal:AbortSignal.timeout(15000),
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:body && JSON.stringify(body)
    });
    if (!response.ok) throw Error('Request failed');
    return (await response.json()).data;
  }
  try {
    if (method !== 'GET') await send(suffix,method,memberId ? {memberId:memberId.trim()} : undefined);
    if (!current()) return;
    const rows = await send('','GET');
    if (!current()) return;
    node.replaceChildren();
    if (!rows.length) node.textContent = 'No invitations or team access.';
    for (const row of rows) {
      const line = document.createElement('p');
      line.style.overflowWrap='anywhere';
      line.textContent = (portal==='seller'?row.memberId:row.storeName)+' · '+(row.accepted?'Accepted':'Invited')+' ';
      const key = '/'+encodeURIComponent(row.id);
      const button = (label,fn) => {
        const b=document.createElement('button');
        b.type='button'; b.className='btn btn-outline-gold btn-sm'; b.textContent=label;
        b.addEventListener('click',fn); line.append(b);
      };
      if (portal==='customer' && row.available && !row.accepted) button('Accept',()=>staffPanel(portal,'POST',key+'/accept'));
      if (portal==='customer' && row.available && row.accepted) {
        const output=document.createElement('span');
        line.append(output);
        button('View counts',async()=>{
          output.textContent=' Loading… ';
          try {
            const counts=await send(key+'/summary','GET');
            if(current()) output.textContent=' Open orders: '+counts.openOrders+' · Low stock: '+counts.lowStock+' · Sold out: '+counts.soldOut+' ';
          } catch { if(current()) output.textContent=' Counts unavailable. '; }
        });
      }
      const action=portal==='seller'?'Revoke':row.accepted?'Leave':'Decline';
      button(action,()=>{if(window.confirm(action+' this store invitation or access?')) staffPanel(portal,'DELETE',key);});
      node.append(line);
    }
  } catch {
    if(current()) node.textContent='Request unsuccessful. Check the member ID and refresh the list.';
  }
}

// Deferred scripts may already see interactive. Initialize after all session keys and state.
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
