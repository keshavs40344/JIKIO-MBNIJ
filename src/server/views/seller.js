function switchSellerSubRoute(sub) {
  if (sub === "dispatch") sub = "orders";
  if (!["overview","orders","catalogue","inventory","returns","settlements","onboarding","documents"].includes(sub)) sub = "orders";
  if (state.sellerRole !== "APPROVED_SELLER" && sub !== "documents") sub = "onboarding";
  document.querySelectorAll('.seller-sub-tab').forEach((el) => (el.style.display = 'none'));
  const target = document.getElementById(`seller-tab-${sub}`);
  if (target) target.style.display = 'block';

  document.querySelectorAll('#view-seller .tab-btn').forEach((btn) => btn.classList.remove('active'));
  const activeBtn = Array.from(document.querySelectorAll('#view-seller .tab-btn')).find(b => b.dataset.sellerTab === sub);
  if (activeBtn) activeBtn.classList.add('active');
  document.querySelectorAll('#view-seller .tab-btn').forEach(b => b.setAttribute('aria-pressed', String(b === activeBtn)));

  resetSellerOverview();
  initSellerWorkspace(sub);
}

function initSellerWorkspace(sub = 'orders') {
  if (state.sellerRole === 'CUSTOMER') {
    document.getElementById('seller-application-form').hidden = false;
    document.getElementById('seller-documents-entry').hidden = true;
    document.getElementById('seller-application-status').textContent = '';
    return;
  }
  document.getElementById('seller-application-form').hidden = true;
  document.getElementById('seller-documents-entry').hidden = false;
  if (sub === 'documents') { loadSellerDocuments(); return; }
  if (state.sellerRole === 'SELLER_APPLICANT') {
    loadSellerApplicationStatus();
    return;
  }
  document.getElementById('seller-application-status').textContent = 'Approved seller';
  if (sub === 'overview') return loadSellerOverview();
  if (sub === 'orders') loadSellerOrders();
  if (sub === 'catalogue' || sub === 'inventory') loadSellerListings();
  if (sub === 'catalogue') loadSellerStoreAddress();
  if (sub === 'settlements') loadSellerSettlements();
  if (sub === 'returns') mountSellerReturns();
}

async function loadSellerApplicationStatus() {
  const status = document.getElementById('seller-application-status');
  try {
    const response = await fetch('/api/v1/seller/profile', {
      headers: { Authorization: `Bearer ${state.sellerToken}` },
    });
    const result = await response.json();
    status.textContent = response.ok
      ? `Application status: ${result.data.verificationStatus.replaceAll('_', ' ').toLowerCase()}`
      : result.error?.message || 'Unable to load application status.';
  } catch {
    status.textContent = 'Unable to load application status.';
  }
}

async function submitSellerApplication(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = event.submitter;
  const status = document.getElementById('seller-application-status');
  button.disabled = true;
  try {
    const response = await fetch('/api/v1/seller/onboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.sellerToken}` },
      body: JSON.stringify(Object.fromEntries([...new FormData(form)].filter(([, value]) => value !== ''))),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || 'Unable to submit application.');
    form.reset();
    form.hidden = true;
    status.textContent = 'Application submitted. Sign in again to check its status.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}



let sellerReturnsVersion = 0;
function mountSellerReturns() {
  const panel = document.getElementById('seller-tab-returns'), token = state.sellerToken;
  if (!panel || !token || state.sellerRole !== 'APPROVED_SELLER') return;
  const filter = document.getElementById('seller-return-filter'), status = document.getElementById('seller-returns-status');
  const results = document.getElementById('seller-return-results');
  const previous = document.getElementById('seller-returns-prev'), next = document.getElementById('seller-returns-next');
  const refresh = document.getElementById('seller-returns-refresh');
  let offset = 0;
  const load = async (targetOffset = 0) => {
    const version = ++sellerReturnsVersion;
    const active = () => version === sellerReturnsVersion && token === state.sellerToken && state.sellerRole === 'APPROVED_SELLER' && panel.isConnected;
    previous.disabled = next.disabled = refresh.disabled = true;
    results.replaceChildren(); status.textContent = 'Loading returns…';
    try {
      const query = new URLSearchParams({status:filter.value,offset:String(targetOffset)});
      const response = await fetch('/api/v1/seller/returns?'+query,{headers:{Authorization:'Bearer '+token},cache:'no-store'});
      const payload = await response.json();
      if (!active()) return;
      if (!response.ok || !payload.success) throw new Error('Returns could not be loaded.');
      offset = targetOffset;
      for (const row of payload.data) {
        const card = document.createElement('article'); card.className='account-card';
        const title=document.createElement('h4');title.textContent=row.subOrderNumber+' · '+row.status.replaceAll('_',' ').toLowerCase();
        const description=document.createElement('p');description.textContent='Order '+row.orderNumber+' · '+row.reason.replaceAll('_',' ').toLowerCase()+(row.isDemo?' · Demo':'');
        const items=document.createElement('ul');
        for(const item of row.items){const li=document.createElement('li');li.textContent=item.productName+' · '+item.size+' × '+item.quantity;items.append(li);}
        card.append(title,description,items);results.append(card);
      }
      status.textContent=payload.data.length?'Page '+(offset/20+1)+' · '+payload.data.length+' return requests':'No return requests found.';
      previous.disabled=offset===0; next.disabled=!payload.hasMore;
    } catch {
      if(active()) {status.textContent='Returns unavailable. Refresh to retry.';previous.disabled=offset===0;}
    } finally {if(active()) refresh.disabled=false;}
  };
  filter.onchange=()=>{offset=0;load();};
  refresh.onclick=()=>load(offset);
  previous.onclick=()=>{if(offset>=20)load(offset-20);};
  next.onclick=()=>load(offset+20);
  load();
}

const orderChannels = {store: 'Storefront', marketplace: 'Marketplace'};
const listingChannels = {both: 'Shared stock', store: 'Storefront only', marketplace: 'Marketplace only'};
let sellerOrdersVersion = 0;
async function loadSellerOrders() {
  const version = ++sellerOrdersVersion, token = state.sellerToken;
  const tbody = document.getElementById('seller-orders-table-body');
  if (!tbody || !state.sellerToken) return;
  try {
    const res = await fetch('/api/v1/seller/orders', {
      headers: { Authorization: `Bearer ${state.sellerToken}` },
    });
    const json = await res.json();
    if (!res.ok || !json.success) throw new Error(json.error?.message || 'Could not load orders.');
    if (version !== sellerOrdersVersion || token !== state.sellerToken) return;
    tbody.innerHTML = json.data.map(order => {
      const label = orderStatusLabel(order.status);
      const next = { PLACED: ['PROCESSING', 'Start processing'], PROCESSING: ['DISPATCHED', 'Mark dispatched'],
        DISPATCHED: ['IN_TRANSIT', 'Mark in transit'], IN_TRANSIT: ['DELIVERED', 'Mark delivered'] }[order.status];
      const form = order.paymentStatus === 'PAID' && next ? `<form onsubmit="fulfillOrder(event)" data-order="${escapeHtml(order.id)}" data-next="${next[0]}">
        ${next[0] === 'DISPATCHED' ? '<label>Carrier (optional) <input name="carrier" maxlength="100"></label><label>Tracking number (optional) <input name="tracking" maxlength="100"></label>' : ''}
        <button type="submit" class="btn btn-gold btn-sm">${next[1]}</button>
      </form>` : '—';
      const cancellation = order.cancellationAllowed === true ? `<details class="seller-demo-cancellation">
        <summary>Cancel demo package</summary>
        <form onsubmit="cancelSellerDemoOrder(event)" data-order="${escapeHtml(order.id)}">
          <p>Restores sample stock and reverses the demo settlement. No real refund.</p>
          <label>Reason <select name="reason" required><option value="">Select a reason</option><option>Stock unavailable</option><option>Unable to dispatch</option><option>Order correction</option></select></label>
          <button type="submit" class="btn btn-sm">Confirm demo cancellation</button>
        </form></details>` : '';
      return `<tr data-channel="${order.storeSellerId ? 'store' : 'marketplace'}" data-priority="${order.paymentStatus !== 'PAID' ? 'payment' : next ? 'action' : 'other'}"><td>${escapeHtml(order.subOrderNumber)}</td><td>${escapeHtml(order.parentOrderNumber)}<br><small>${order.storeSellerId ? 'Storefront' : 'Marketplace'}</small></td>
        <td>${escapeHtml([order.carrierName, order.trackingNumber].filter(Boolean).join(' · ')) || '—'}</td>
        <td><span class="status-pill ${escapeHtml(order.status.toLowerCase())}">${escapeHtml(label)}</span>
        ${order.paymentStatus === 'PAID' ? '' : `<div>Payment ${escapeHtml(orderStatusLabel(order.paymentStatus))}</div>`}</td>
        <td>${formatPrice(order.netSellerAmount)}</td><td>${form}${cancellation}</td></tr>`;
    }).join('') || '<tr><td colspan="6" class="text-center">No orders assigned.</td></tr>';
    mountWorklist(tbody, 'Search orders', {action:'Ready for action', payment:'Payment not confirmed', other:'Other paid orders'}, orderChannels);
  } catch (error) {
    if (version !== sellerOrdersVersion || token !== state.sellerToken) return;
    document.getElementById(tbody.id + '-filters')?.remove();
    tbody.innerHTML = `<tr><td colspan="6">${escapeHtml(error.message)}</td></tr>`;
  }
}

async function fulfillOrder(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const { order, next } = form.dataset;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const fields = new FormData(form);
    const res = await fetch(`/api/v1/seller/orders/${encodeURIComponent(order)}/fulfill`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.sellerToken}` },
      body: JSON.stringify({ status: next, carrierName: fields.get('carrier')?.trim() || undefined,
        trackingNumber: fields.get('tracking')?.trim() || undefined }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) throw new Error(json.error?.message || 'Could not update the order.');
    showToast('Fulfillment updated.');
    await loadSellerOrders();
  } catch (error) {
    showToast(error.message);
  } finally {
    button.disabled = false;
  }
}

async function cancelSellerDemoOrder(event) {
  event.preventDefault();
  const form = event.currentTarget, token = state.sellerToken;
  const button = form.querySelector('button');
  if (!token || state.sellerRole !== 'APPROVED_SELLER' || button.disabled) return;
  const fields = new FormData(form), reason = fields.get('reason');
  if (!reason) return;
  button.disabled = true;
  try {
    const res = await fetch(`/api/v1/seller/sub-orders/${encodeURIComponent(form.dataset.order)}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason }),
    });
    const json = await res.json();
    if (token !== state.sellerToken || state.sellerRole !== 'APPROVED_SELLER') return;
    if (!res.ok || !json.success) throw new Error(json.error?.message || 'Could not cancel the demo package.');
    showToast('Demo package cancelled. No real refund initiated.');
    await loadSellerOrders();
  } catch (error) {
    if (token === state.sellerToken && state.sellerRole === 'APPROVED_SELLER') showToast(error.message);
  } finally { button.disabled = false; }
}

let sellerListingRevision = 0;
let sellerListingPending = false;
const sellerListingWrites = new Map();
async function loadSellerListings() {
  const token = state.sellerToken;
  if (!token) return;
  const revision = ++sellerListingRevision;
  const current = () => revision === sellerListingRevision && token === state.sellerToken;
  sellerListingPending = true;
  try {
    const res = await fetch('/api/v1/seller/products', { headers: { Authorization: `Bearer ${token}` } });
    const json = await res.json();
    if (!current()) return;
    if (!res.ok || !json.success) throw new Error(json.error?.message || 'Could not load seller listings.');
    renderSellerCatalog(json.data);
    renderSellerInventory(json.data);
  } catch (error) {
    if (!current()) return;
    document.getElementById('seller-inventory-table-body-filters')?.remove();
    document.getElementById('seller-catalog-table-body').innerHTML = `<tr><td colspan="6">${escapeHtml(error.message)}</td></tr>`;
    document.getElementById('seller-inventory-table-body').innerHTML = `<tr><td colspan="7">${escapeHtml(error.message)}</td></tr>`;
  } finally {
    if (revision === sellerListingRevision) sellerListingPending = false;
  }
}

function sellerPageMarkup(data, draft, preview = false) {
  const { seller, products } = data;
  const accent = ({ wine: '#65223b', forest: '#163f38', ink: '#28232c' })[draft.theme];
  const color = typeof accent === 'string' ? accent : '#65223b';
  const origin = location.origin;
  const slug = encodeURIComponent(seller.storeSlug);
  const shop = escapeHtml(origin + '/shops/' + slug);
  const entries = products.filter(({product}) =>
    product.sellerId === seller.id && product.storeListed !== false && product.slug);
  const feature = entries.find(row => row.product.slug === draft.feature);
  const ordered = feature ? [feature, ...entries.filter(row => row !== feature)] : entries;
  const cards = ordered.slice(0, 12).map(({product}) => {
    const path = product.images?.[0];
    const photo = typeof path === 'string' && /^\/assets\/[\w./-]+\.(?:jpg|jpeg|webp|png|avif)$/i.test(path)
      && !path.includes('..') ? '<img loading="lazy" alt="" src="' + escapeHtml(origin + path) + '">' : '';
    const url = origin + '/product/' + encodeURIComponent(product.slug) + '?store=' + slug;
    return '<a href="' + escapeHtml(url) + '">' + photo + escapeHtml(product.title) + ' ↗</a>';
  }).join('');
  const style = `<style>
    :host,body{margin:0;display:block;background:#faf6ee;color:${color};font:16px/1.5 Georgia,serif;overflow-wrap:anywhere;container-type:inline-size}
    header{background:${color};color:#fffaf0;padding:8% 7%;text-align:center}
    small{font:600 12px system-ui;letter-spacing:.15em;text-transform:uppercase}
    h1{font:normal clamp(2rem,6vw,5rem)/1.08 Georgia;font-size:clamp(2rem,8cqw,5rem);margin:.45em auto;max-width:22ch}
    h2{font:normal 1.65rem Georgia;margin:0 0 .4em}
    p{max-width:48ch;margin:1em auto}a{color:inherit;text-decoration:none}
    header a{display:inline-block;border-bottom:1px solid;padding:.5em 0}
    main{padding:5%;display:grid;gap:24px;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr))}
    main p{grid-column:1/-1;text-align:center}
    section{padding:7%;text-align:center}
    img{display:block;width:100%;aspect-ratio:4/5;object-fit:cover;margin-bottom:12px}
    a:focus-visible{outline:3px solid;outline-offset:5px}
  </style>`;
  const sections = Array.isArray(draft.featuredSections) && draft.featuredSections.length
    ? [...new Set(draft.featuredSections)].filter(id => ['hero','catalogue','about'].includes(id)) : ['hero','catalogue'];
  const heading = escapeHtml(draft.title.trim().slice(0,80) || seller.storeName);
  const intro = escapeHtml(draft.intro.trim().slice(0,240));
  const content = {
    hero: `<header><small>${escapeHtml(seller.storeName)}</small>
      <h1>${heading}</h1><p>${sections.includes('about') ? '' : intro}</p>
      <a href="${shop}">Shop the collection ↗</a></header>`,
    catalogue: `<main>${cards || '<p>No public listings are available yet.</p>'}</main>`,
    about: `<section aria-label="About the shop"><h2>${sections.includes('hero') ? 'About the shop' : heading}</h2><p>${intro || escapeHtml(seller.storeName)}</p><a href="${shop}">Visit shop ↗</a></section>`,
  };
  const body = sections.map(id => content[id]).join('') || content.hero + content.catalogue;
  if (preview) return style + body;
  const title = escapeHtml((draft.seoTitle || '').trim().slice(0,80) || seller.storeName);
  const description = escapeHtml((draft.seoDescription || '').trim().slice(0,160));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="referrer" content="no-referrer">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${escapeHtml(origin)}; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <meta name="description" content="${description}"><title>${title}</title>${style}</head><body>${body}</body></html>`;
}

let sellerBuilderSession = null;
let sellerStoreAddressVersion = 0;
let sellerStoreAddressToken = null;
function resetSellerPageBuilder() {
  sellerBuilderSession?.section.remove();
  sellerBuilderSession = null;
  sellerStoreAddressToken = null;
  sellerStoreAddressVersion++;
}

function mountSellerPageBuilder(panel, slug) {
  const token = state.sellerToken;
  if (!token || state.sellerRole !== 'APPROVED_SELLER') return;
  if (sellerBuilderSession?.token === token && sellerBuilderSession.slug === slug) {
    panel.append(sellerBuilderSession.section);
    return;
  }
  sellerBuilderSession?.section.remove();
  const section = document.createElement('details');
  section.style.cssText = 'flex:1 0 100%;min-width:0;padding:1rem 0';
  section.innerHTML = '<summary style="cursor:pointer">Build a shop page</summary><div></div>';
  panel.append(section);
  const session = {token, slug, section};
  sellerBuilderSession = session;
  const box = section.lastElementChild;
  const active = () => sellerBuilderSession === session && state.sellerToken === token && state.sellerRole === 'APPROVED_SELLER';
  const auth = {Authorization: 'Bearer ' + token};
  const endpoint = '/api/v1/seller/storefront/draft';
  let loaded = false, loading = false;
  const checkedJSON = async response => {
    if (response.status === 401 || response.status === 403) throw new Error('Your seller session is no longer authorized. Sign in again.');
    if (!response.ok) throw new Error('The request could not be completed. Try again.');
    return response.json();
  };
  const configFor = (record, seller) => record ? {
    headline: record.headline, intro: record.intro, theme: record.theme, featuredSlug: record.featuredSlug,
    seoTitle: record.seoTitle, seoDescription: record.seoDescription, featuredSections: [...record.featuredSections],
  } : {headline:seller.storeName.slice(0,80), intro:'', theme:'wine', featuredSlug:null, seoTitle:'', seoDescription:'', featuredSections:[]};
  const load = async () => {
    if (loaded || loading || !active()) return;
    loading = true;
    box.textContent = 'Loading shop collection and saved draft…';
    try {
      const [publicResponse, privateResponse] = await Promise.all([
        fetch('/api/v1/sellers/' + encodeURIComponent(slug), {credentials:'omit',cache:'no-store'}),
        fetch(endpoint, {headers:auth,cache:'no-store'}),
      ]);
      const [publicPayload, privatePayload] = await Promise.all([checkedJSON(publicResponse),checkedJSON(privateResponse)]);
      let data = publicPayload.data;
      const record = privatePayload.data;
      if (!active()) return;
      if (data.seller.storeSlug !== slug) throw new Error('Shop identity did not match.');
      let revision = record?.revision ?? 0;
      let baseline = configFor(record, data.seller);
      let busy = false, conflict = false, latestReady = false, latest = null;
      box.innerHTML = `<style>
        .ik-builder{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr));align-items:start}
        .ik-builder-form{display:grid;gap:.75rem;min-width:0}
        .ik-builder-form label{display:grid;gap:.25rem;font-weight:600;min-width:0}
        .ik-builder-form input,.ik-builder-form select,.ik-builder-form textarea{width:100%;min-width:0;max-width:100%;box-sizing:border-box;font:inherit}
        .ik-builder-form fieldset{margin:0;min-width:0;padding:.75rem;border:1px solid #d5c7bb;display:grid;gap:.5rem}
        .ik-builder-actions,.ik-builder-device{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}
        .ik-builder-stage{min-width:0;max-width:100%}
        .ik-builder-preview{width:100%;max-width:100%;margin:1rem auto 0;border:1px solid #d5c7bb;box-sizing:border-box}
        .ik-builder-conflict{overflow-wrap:anywhere;white-space:pre-wrap;max-height:14rem;overflow:auto}
        .ik-builder button:focus-visible,.ik-builder input:focus-visible,.ik-builder select:focus-visible,.ik-builder textarea:focus-visible{outline:2px solid #65223b;outline-offset:2px}
        .ik-builder [hidden]{display:none!important}
      </style><p>Private working draft. Saving or downloading does not change your published shop.</p>
      <div class="ik-builder">
        <form class="ik-builder-form">
          <label>Headline <input name="headline" maxlength="80" required></label>
          <label>Introduction <textarea name="intro" maxlength="240" rows="3"></textarea></label>
          <label>Palette <select name="theme"><option value="wine">Wine</option><option value="forest">Forest</option><option value="ink">Ink</option></select></label>
          <label>First product <select name="feature"><option value="">Catalogue order</option></select></label>
          <fieldset><legend>Page sections in order</legend>
            <label>First section <select name="section1"><option value="">Default / none</option><option value="hero">Hero</option><option value="catalogue">Catalogue</option><option value="about">About</option></select></label>
            <label>Second section <select name="section2"><option value="">None</option><option value="hero">Hero</option><option value="catalogue">Catalogue</option><option value="about">About</option></select></label>
            <label>Third section <select name="section3"><option value="">None</option><option value="hero">Hero</option><option value="catalogue">Catalogue</option><option value="about">About</option></select></label>
          </fieldset>
          <fieldset><legend>Export metadata</legend>
            <label>Page title <input name="seoTitle" maxlength="80"></label>
            <label>Page description <textarea name="seoDescription" maxlength="160" rows="2"></textarea></label>
          </fieldset>
          <div class="ik-builder-actions">
            <button class="btn btn-gold btn-sm" type="submit">Save draft</button>
            <button class="btn btn-outline-dark btn-sm" type="button" data-builder-export>Download HTML</button>
            <button class="btn btn-outline-dark btn-sm" type="button" data-builder-reload>View latest saved draft</button>
            <button class="btn btn-outline-dark btn-sm" type="button" data-builder-refresh>Refresh public collection</button>
          </div>
          <p role="status" aria-live="polite" data-builder-status></p>
          <div hidden data-builder-compare>
            <p>Latest saved version:</p><pre class="ik-builder-conflict" data-builder-latest></pre>
            <div class="ik-builder-actions">
              <button type="button" class="btn btn-outline-dark btn-sm" data-builder-use>Use saved version</button>
              <button type="button" class="btn btn-outline-dark btn-sm" data-builder-keep>Keep my edits</button>
            </div>
          </div>
        </form>
        <div class="ik-builder-stage">
          <div class="ik-builder-device" aria-label="Preview width">
            <button type="button" aria-pressed="true" data-preview-width="100%">Fit</button>
            <button type="button" aria-pressed="false" data-preview-width="768px">Tablet</button>
            <button type="button" aria-pressed="false" data-preview-width="375px">Phone</button>
          </div>
          <p>Preview and export use up to 12 public listings. Prices and stock are checked in the shop.</p>
          <div inert class="ik-builder-preview"></div>
        </div>
      </div>`;
      const form = box.querySelector('form'), fields = form.elements;
      const status = box.querySelector('[data-builder-status]');
      const compare = box.querySelector('[data-builder-compare]');
      const savedInfo = box.querySelector('[data-builder-latest]');
      const saveButton = form.querySelector('button[type="submit"]');
      const reloadButton = box.querySelector('[data-builder-reload]');
      const exportButton = box.querySelector('[data-builder-export]');
      const refreshButton = box.querySelector('[data-builder-refresh]');
      const useButton = box.querySelector('[data-builder-use]');
      const keepButton = box.querySelector('[data-builder-keep]');
      const viewport = box.querySelector('[inert]');
      const preview = viewport.attachShadow({mode:'open'});
      const slugs = new Set();
      const fillListings = () => {
        slugs.clear(); fields.feature.replaceChildren(new Option('Catalogue order',''));
        for (const {product} of data.products) {
          if (product.sellerId === data.seller.id && product.storeListed !== false && product.slug && !slugs.has(product.slug)) {
            slugs.add(product.slug);
            fields.feature.add(new Option(product.title, product.slug));
          }
        }
      };
      fillListings();
      const controls = [...form.querySelectorAll('input, textarea, select')];
      const readConfig = () => ({
        headline:fields.headline.value.trim(), intro:fields.intro.value.trim(), theme:fields.theme.value,
        featuredSlug:fields.feature.value || null, seoTitle:fields.seoTitle.value.trim(), seoDescription:fields.seoDescription.value.trim(),
        featuredSections:[fields.section1.value,fields.section2.value,fields.section3.value].filter(Boolean),
      });
      const writeConfig = value => {
        for (const option of [...fields.feature.options]) if (option.dataset.unavailable) option.remove();
        if (value.featuredSlug && !slugs.has(value.featuredSlug)) {
          const unavailable = new Option('Unavailable: ' + value.featuredSlug, value.featuredSlug);
          unavailable.dataset.unavailable = 'true';
          fields.feature.add(unavailable);
        }
        fields.headline.value = value.headline; fields.intro.value = value.intro;
        fields.theme.value = value.theme; fields.feature.value = value.featuredSlug || '';
        fields.seoTitle.value = value.seoTitle; fields.seoDescription.value = value.seoDescription;
        for (let i=0;i<3;i++) fields['section'+(i+1)].value = value.featuredSections[i] || '';
      };
      const dirty = () => JSON.stringify(readConfig()) !== JSON.stringify(baseline);
      const invalid = config => !config.headline ? 'Enter a headline.'
        : new Set(config.featuredSections).size !== config.featuredSections.length ? 'Select each page section only once.'
        : config.featuredSlug && !slugs.has(config.featuredSlug) ? 'Featured listing is unavailable. Select another product or catalogue order.' : '';
      const draw = () => {
        const c = readConfig();
        preview.innerHTML = sellerPageMarkup(data, {...c,title:c.headline,feature:c.featuredSlug}, true);
      };
      const updateButtons = () => {
        for (const control of controls) control.disabled = busy;
        saveButton.disabled = busy || conflict || Boolean(invalid(readConfig()));
        reloadButton.disabled = refreshButton.disabled = busy;
        // A stale local listing may become available again; export refreshes the public catalogue first.
        exportButton.disabled = busy || !readConfig().headline || new Set(readConfig().featuredSections).size !== readConfig().featuredSections.length;
        useButton.disabled = keepButton.disabled = busy || !latestReady;
        compare.hidden = !latestReady;
      };
      const notice = message => { status.textContent = message; updateButtons(); };
      const refresh = () => {
        draw();
        notice(invalid(readConfig()) || (conflict ? 'Draft conflict: view the latest version and choose how to proceed.' : dirty() ? 'Unsaved changes.' : revision ? 'Saved draft · revision ' + revision : 'No saved draft yet.'));
      };
      writeConfig(baseline);
      refresh();
      for (const button of box.querySelectorAll('[data-preview-width]')) button.addEventListener('click', () => {
        viewport.style.width = button.dataset.previewWidth;
        for (const other of box.querySelectorAll('[data-preview-width]')) other.setAttribute('aria-pressed',String(other===button));
      });
      form.addEventListener('input', () => { if (active() && !busy) refresh(); });
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (!active() || busy || conflict) return;
        const config = readConfig(), problem = invalid(config);
        if (problem) { notice(problem); return; }
        busy = true; notice('Saving draft…');
        try {
          const response = await fetch(endpoint,{method:'PUT',headers:{...auth,'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({expectedRevision:revision,config})});
          if (!active()) return;
          if (response.status === 409) {
            conflict = true; latestReady = false; latest = null;
            notice('Another save changed this draft. Your edits are preserved. View the latest saved draft.');
            return;
          }
          const {data:saved} = await checkedJSON(response);
          if (!active()) return;
          revision = saved.revision; baseline = configFor(saved,data.seller);
          latestReady = false; latest = null; writeConfig(baseline); draw();
          notice('Draft saved · revision ' + revision + '. The published shop is unchanged.');
        } catch (error) {
          if (active()) notice(error.message + ' Your edits are preserved.');
        } finally {
          if (active()) { busy = false; updateButtons(); }
        }
      });
      reloadButton.addEventListener('click', async () => {
        if (!active() || busy) return;
        busy = true; latestReady = false; latest = null; notice('Loading latest saved version…');
        try {
          const {data:remote} = await checkedJSON(await fetch(endpoint,{headers:auth,cache:'no-store'}));
          if (!active()) return;
          latest = remote; latestReady = true; conflict = true;
          const c = configFor(remote,data.seller);
          savedInfo.textContent = 'Revision '+(remote?.revision??0)+'\nHeadline: '+c.headline+'\nIntroduction: '+c.intro+'\nPalette: '+c.theme+'\nFeatured product: '+(c.featuredSlug||'Catalogue order')+'\nSections: '+(c.featuredSections.join(', ')||'Default')+'\nPage title: '+c.seoTitle+'\nDescription: '+c.seoDescription;
          notice('Choose the saved version or keep your edits and explicitly save again.');
        } catch(error) {
          if (active()) notice(error.message + ' Your edits are preserved.');
        } finally {
          if (active()) {busy=false;updateButtons();}
        }
      });
      const reconcile = useRemote => {
        if (!active() || busy || !latestReady) return;
        revision = latest?.revision ?? 0;
        baseline = configFor(latest,data.seller);
        if (useRemote) writeConfig(baseline);
        latest = null; latestReady = false; conflict = false; draw();
        notice(useRemote ? 'Loaded saved version.' : 'Your edits are preserved. Review them and press Save draft to replace the saved version.');
      };
      useButton.addEventListener('click',()=>reconcile(true));
      keepButton.addEventListener('click',()=>reconcile(false));
      const refreshListings = async () => {
        const c = readConfig();
        const {data:latestCollection} = await checkedJSON(await fetch('/api/v1/sellers/' + encodeURIComponent(slug), {credentials:'omit',cache:'no-store'}));
        if (!active()) return false;
        if (latestCollection.seller.storeSlug !== slug || latestCollection.seller.id !== data.seller.id) throw new Error('Shop identity did not match.');
        data = latestCollection; fillListings(); writeConfig(c); draw();
        return true;
      };
      refreshButton.addEventListener('click', async () => {
        if (!active() || busy) return;
        busy = true; notice('Refreshing public collection…');
        try {
          if (await refreshListings()) notice(invalid(readConfig()) || 'Collection refreshed. Your edits are preserved.');
        } catch(error) {
          if (active()) notice(error.message + ' Your edits are preserved.');
        } finally {
          if (active()) {busy=false;updateButtons();}
        }
      });
      exportButton.addEventListener('click', async () => {
        if (!active() || busy) return;
        busy = true; notice('Refreshing public collection for export…');
        try {
          if (!await refreshListings()) return;
          const c = readConfig(), problem = invalid(c);
          if (problem) {notice(problem);return;}
          const link = document.createElement('a');
          link.href = URL.createObjectURL(new Blob([sellerPageMarkup(data,{...c,title:c.headline,feature:c.featuredSlug},false)], {type:'text/html;charset=utf-8'}));
          link.download = 'shop.html'; link.click();
          setTimeout(() => URL.revokeObjectURL(link.href),30000);
          notice('HTML downloaded. Published shop unchanged.');
        } catch(error) {
          if (active()) notice(error.message + ' Export not created; your edits are preserved.');
        } finally {
          if (active()) {busy=false;updateButtons();}
        }
      });
      loaded = true;
    } catch (error) {
      if (!active()) return;
      box.replaceChildren();
      const message = document.createElement('p'); message.setAttribute('role','status');
      message.textContent = error.message || 'Could not load the shop.';
      const retry = document.createElement('button'); retry.type='button'; retry.textContent='Retry loading shop';
      retry.addEventListener('click',load); box.append(message,retry);
    } finally { loading = false; }
  };
  section.addEventListener('toggle', () => {if(section.open) load();});
}

async function loadSellerStoreAddress() {
  const panel = document.getElementById('seller-store-address'), token = state.sellerToken;
  if (!panel || !token || state.sellerRole !== 'APPROVED_SELLER') return;
  if (sellerStoreAddressToken !== token) {
    resetSellerPageBuilder();
    sellerStoreAddressToken = token;
    panel.replaceChildren();
  }
  const version = ++sellerStoreAddressVersion;
  const active = () => token === state.sellerToken && version === sellerStoreAddressVersion && panel.isConnected;
  try {
    const response = await fetch('/api/v1/seller/storefront', { headers: { Authorization: 'Bearer ' + token }, cache:'no-store' });
    if (!response.ok) throw new Error('Storefront details unavailable');
    const { data } = await response.json();
    if (!active()) return;
    panel.replaceChildren();
    for (const [label, href] of [['Open your shop', data.storefrontPath], ['Platform subdomain', data.subdomain],
      ...data.customDomains.map(domain => ['Verified custom domain', domain])]) {
      if (!href) continue;
      const link = document.createElement('a');
      link.textContent = label + ' ↗';
      link.href = href;
      panel.append(link);
    }
    if (data.customDomains.length === 0) {
      const note = document.createElement('span');
      note.textContent = data.requestedStoreDomain
        ? 'Awaiting DNS verification: ' + data.requestedStoreDomain
        : 'Have your own domain? Request a connection. It will go live only after ownership and HTTPS are verified.';
      panel.append(note);
      const form = document.createElement('form');
      const input = document.createElement('input');
      input.placeholder = 'rohitgarments.example';
      input.setAttribute('aria-label', 'Your custom hostname');
      input.required = true;
      input.maxLength = 253;
      input.value = data.requestedStoreDomain || '';
      const button = document.createElement('button');
      button.type = 'submit';
      button.className = 'btn btn-outline-dark btn-sm';
      button.textContent = 'Request domain connection';
      form.append(input, button);
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (!active() || button.disabled) return;
        button.disabled = true;
        try {
          const result = await fetch('/api/v1/seller/storefront/domain-request', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
            body: JSON.stringify({ domain: input.value }),
          });
          const payload = await result.json();
          if (!active()) return;
          if (!result.ok) throw new Error(payload.error?.message || 'Could not save domain request.');
          await loadSellerStoreAddress();
        } catch (error) { if (active()) showToast(error.message || 'Could not save domain request.'); }
        finally { button.disabled = false; }
      });
      panel.append(form);
    }
    mountSellerPageBuilder(panel, data.storeSlug);
  } catch {
    if (!active()) return;
    if (sellerBuilderSession?.section.parentNode === panel) { showToast('Shop address could not be refreshed.'); return; }
    panel.replaceChildren();
    const retry = document.createElement('button'); retry.type='button'; retry.textContent='Retry loading shop address';
    retry.addEventListener('click',loadSellerStoreAddress); panel.append(retry);
  }
}

async function updateListingChannel(select) {
  const token = state.sellerToken;
  if (!token || select.disabled) return;
  const productId = select.dataset.listingChannel;
  const pending = sellerListingWrites.get(token) || new Map();
  if (pending.has(productId)) {
    select.value = pending.get(productId);
    select.disabled = true;
    return;
  }
  const choice = select.value;
  pending.set(productId, choice);
  sellerListingWrites.set(token, pending);
  const revision = sellerListingRevision;
  const overlappingRead = sellerListingPending;
  const previous = select.dataset.saved;
  select.disabled = true;
  try {
    const response = await fetch('/api/v1/seller/products/' + encodeURIComponent(productId) + '/channel', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ marketplaceListed: choice !== 'store', storeListed: choice !== 'marketplace' }),
    });
    if (token !== state.sellerToken) return;
    if (response.status === 409) {
      select.value = previous;
      await loadSellerListings();
      if (token === state.sellerToken) showToast('Listing channels changed. Review the latest selection.');
      return;
    }
    if (!response.ok) throw new Error('Channel could not be saved');
    select.dataset.saved = choice;
    showToast('Listing channel saved.');
    state.products = [];
    // A tab switch may have read the old channel while the save was pending.
    if (overlappingRead || revision !== sellerListingRevision) await loadSellerListings();
  } catch {
    select.value = previous;
    if (token === state.sellerToken) showToast('Channel could not be saved. Try again.');
  }
  finally {
    pending.delete(productId);
    if (!pending.size) sellerListingWrites.delete(token);
    select.disabled = false;
    if (token === state.sellerToken) {
      for (const control of document.querySelectorAll('[data-listing-channel]')) {
        if (control.dataset.listingChannel === productId) {
          control.value = control.dataset.saved;
          control.disabled = false;
        }
      }
    }
  }
}
document.addEventListener('change', event => {
  if (event.target.matches('[data-listing-channel]')) updateListingChannel(event.target);
});

function renderSellerCatalog(products) {
  const tbody = document.getElementById('seller-catalog-table-body');
  if (tbody) {
    const catMap = {};
    (state.categories || []).forEach((c) => {
      catMap[c.id] = c.name;
    });

    const pending = sellerListingWrites.get(state.sellerToken);
    tbody.innerHTML = products.map(
        (p) => {
          const saved = p.product.marketplaceListed === false ? 'store' : p.product.storeListed === false ? 'marketplace' : 'both';
          const selected = pending?.get(p.product.id) || saved;
          return `
      <tr>
        <td><strong>${escapeHtml(p.product.title)}</strong></td>
        <td>${escapeHtml(catMap[p.product.categoryId] || p.product.categoryId)}</td>
        <td>${escapeHtml(p.product.fabricMaterial)}</td>
        <td><span class="status-pill paid">${escapeHtml(p.product.moderationStatus)}</span></td>
        <td><select data-listing-channel="${escapeHtml(p.product.id)}" data-saved="${saved}" ${pending?.has(p.product.id) ? 'disabled' : ''} aria-label="Sales channel for ${escapeHtml(p.product.title)}">
          <option value="both" ${selected === 'both' ? 'selected' : ''}>My shop + marketplace</option>
          <option value="marketplace" ${selected === 'marketplace' ? 'selected' : ''}>Marketplace only</option>
          <option value="store" ${selected === 'store' ? 'selected' : ''}>My shop only</option>
        </select><small>${p.product.isActive ? 'Active' : 'Unpublished'}</small></td>
        <td>
          <button class="btn btn-outline-dark btn-sm" onclick="toggleProductActive('${p.product.id}', ${!p.product.isActive})">
            ${p.product.isActive ? 'Unpublish' : 'Publish'}
          </button>
        </td>
      </tr>
    `}
      )
      .join('') || '<tr><td colspan="6" class="text-center">No seller listings yet.</td></tr>';
  }
}

function renderSellerInventory(products) {
  const tbody = document.getElementById('seller-inventory-table-body');
  if (!tbody) return;

  const allVariants = [];
  products.forEach((p) => {
    (p.variants || []).forEach((v) => {
      allVariants.push({
        ...v,
        chartProductId: p.product.id,
        productTitle: p.product.title,
        channel: p.product.marketplaceListed === false ? 'store' : p.product.storeListed === false ? 'marketplace' : 'both',
      });
    });
  });

  if (allVariants.length === 0) {
    document.getElementById(tbody.id + '-filters')?.remove();
    tbody.innerHTML = '<tr><td colspan="7" class="text-center">No inventory variants found.</td></tr>';
    return;
  }

  tbody.innerHTML = allVariants
    .map(
      (v) => `
    <tr data-channel="${v.channel}" data-priority="${v.availableStock <= 0 ? 'empty' : v.availableStock <= 3 ? 'low' : 'available'}">
      <td><strong>${escapeHtml(v.productTitle)}</strong><br><code>${escapeHtml(v.sku)}</code><br><small>${listingChannels[v.channel]}</small></td>
      <td>${escapeHtml(v.colorName)}</td>
      <td><strong>${escapeHtml(v.sizeName)}</strong></td>
      <td>₹${v.price.toLocaleString('en-IN')}</td>
      <td>
        <span class="${v.availableStock > 0 ? 'text-success' : 'text-danger'}" style="font-weight: 600;">
          ${v.availableStock} units${v.availableStock <= 0 ? " · Sold out" : v.availableStock <= 3 ? " · Low stock" : ""}
        </span>
      </td>
      <td>${v.reservedStock || 0}</td>
      <td>
        <button type="button" class="btn btn-outline-dark btn-sm" data-video="${escapeHtml(v.chartProductId)}" data-title="${escapeHtml(v.productTitle)}" onclick="editProductVideo(this)">Video</button>
        <button type="button" class="btn btn-outline-dark btn-sm" data-chart="${escapeHtml(v.chartProductId)}" data-title="${escapeHtml(v.productTitle)}" onclick="editSizeChart(this)">Size chart</button>
        <button class="btn btn-outline-dark btn-sm" data-variant="${escapeHtml(v.id)}" onclick="promptUpdateStock(this.dataset.variant, ${Number(v.availableStock)})">
          Update Stock
        </button>
      </td>
    </tr>
  `
    )
    .join('');
  mountWorklist(tbody, 'Search product or SKU', {empty:'Sold out', low:'Low stock (1–3)', available:'4+ units'}, listingChannels);
}

function openAddProductModal() {
  const modal = document.getElementById('modal-seller-add-product');
  if (!modal) return;

  // Populate categories from active taxonomy
  const catSelect = document.getElementById('prod-category');
  if (catSelect) {
    const activeCats = (state.categories || []).filter((c) => c.isActive !== false);
    catSelect.innerHTML =
      '<option value="">-- Select from taxonomy --</option>' +
      activeCats.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('');
  }

  handleProductCategoryChange();
  updateSellerPricingPreview();
  modal.classList.add('active');
  modal.setAttribute('aria-hidden', 'false');
}

function closeAddProductModal() {
  const modal = document.getElementById('modal-seller-add-product');
  if (modal) {
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
  }
}

function handleProductCategoryChange() {
  const catSelect = document.getElementById('prod-category');
  const subSelect = document.getElementById('prod-subcategory');
  if (!catSelect || !subSelect) return;

  const selectedCatId = catSelect.value;
  const category = (state.categories || []).find((c) => c.id === selectedCatId);

  if (category && category.subcategories && category.subcategories.length > 0) {
    subSelect.innerHTML =
      '<option value="">-- Select subcategory (optional) --</option>' +
      category.subcategories.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('');
  } else {
    subSelect.innerHTML = '<option value="">-- No subcategories defined --</option>';
  }
}

async function submitSellerProduct(event) {
  event.preventDefault();
  if (!state.sellerToken) {
    showToast('Authenticating workshop session...');
    await initSellerWorkspace();
  }

  const title = document.getElementById('prod-title')?.value.trim();
  const categoryId = document.getElementById('prod-category')?.value;
  const subcategoryId = document.getElementById('prod-subcategory')?.value || undefined;
  const brandClaim = document.getElementById('prod-brand')?.value.trim() || undefined;
  const fabricMaterial = document.getElementById('prod-fabric')?.value.trim();
  const occasion = document.getElementById('prod-occasion')?.value;
  const description = document.getElementById('prod-description')?.value.trim();
  const fit = document.getElementById('prod-fit')?.value.trim() || 'Regular Fit';
  const careInstructions = document.getElementById('prod-care')?.value.trim() || 'Dry clean only';
  const tagsRaw = document.getElementById('prod-tags')?.value.trim();
  const styleTags = tagsRaw ? tagsRaw.split(',').map((t) => t.trim()).filter(Boolean) : [];
  const imageUrl = document.getElementById('prod-image')?.value.trim() || '/assets/campaigns/campaign-main-hero.jpg';

  const colorName = document.getElementById('var-color')?.value.trim() || 'Madder Crimson';
  const sizeName = document.getElementById('var-size')?.value || 'Free Size';
  const sku = document.getElementById('var-sku')?.value.trim() || `ICM-${Date.now().toString().slice(-4)}`;
  const mrp = Number(document.getElementById('var-mrp')?.value) || 15000;
  const price = Number(document.getElementById('var-price')?.value) || 12000;
  const costPriceRaw = document.getElementById('var-cost')?.value;
  const costPrice = costPriceRaw ? Number(costPriceRaw) : undefined;
  const availableStock = Number(document.getElementById('var-stock')?.value ?? 0);

  const proposedHsn = document.getElementById('prod-hsn')?.value.trim() || undefined;
  const proposedGstRate = Number(document.getElementById('prod-gst-rate')?.value ?? 0.05);
  const taxClassificationNotes = document.getElementById('prod-tax-notes')?.value.trim() || undefined;
  const shippingMethod = document.getElementById('prod-shipping-method')?.value || 'PLATFORM_STANDARD';
  const sellerDeliveryCharge = Number(document.getElementById('prod-delivery-charge')?.value) || 0;
  const dispatchLeadDays = Number(document.getElementById('prod-dispatch-days')?.value) || 3;

  const payload = {
    title,
    marketplaceListed: document.getElementById('prod-channel')?.value !== 'store',
    storeListed: document.getElementById('prod-channel')?.value !== 'marketplace',
    categoryId,
    subcategoryId,
    brandClaim,
    fabricMaterial,
    occasion,
    description,
    fit,
    careInstructions,
    styleTags,
    images: [imageUrl],
    costPrice,
    proposedHsn,
    proposedGstRate,
    taxClassificationNotes,
    shippingMethod,
    sellerDeliveryCharge,
    dispatchLeadDays,
    variants: [
      {
        sku,
        colorName,
        colorHex: '#B8860B',
        sizeName,
        mrp,
        price,
        costPrice,
        availableStock,
        reservedStock: 0,
      },
    ],
  };

  try {
    const res = await fetch('/api/v1/seller/products', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.sellerToken}`,
      },
      body: JSON.stringify(payload),
    });

    const json = await res.json();
    if (json.success) {
      showToast('Garment submitted for authenticity moderation!');
      closeAddProductModal();
      document.getElementById('seller-add-product-form')?.reset();
      state.products = [];
      await loadSellerListings();
      if (state.currentPath === '/' || state.currentPath === '') {
        renderHeaderSubbar();
        renderMobileQuickCategories();
        renderHomepageNewArrivals();
        renderHomepageCategoryGrids();
      }
    } else {
      alert(`Error submitting garment: ${json.error?.message || 'Submission failed'}`);
    }
  } catch (err) {
    console.error('Submit product error:', err);
    alert('Failed to submit product to server.');
  }
}

function toggleSellerDeliveryChargeInput() {
  const method = document.getElementById('prod-shipping-method')?.value;
  const input = document.getElementById('prod-delivery-charge');
  if (input) {
    if (method === 'SELLER_MANAGED') {
      input.disabled = false;
      if (Number(input.value) === 0) input.value = '150';
    } else {
      input.disabled = true;
      input.value = '0';
    }
  }
  updateSellerPricingPreview();
}

let sellerPreviewTimer;
let sellerPreviewEpoch = 0;
function updateSellerPricingPreview() {
  clearTimeout(sellerPreviewTimer);
  const epoch = ++sellerPreviewEpoch;
  const fields = ['prev-selling-price','prev-commission','prev-net-proceeds','prev-cost-price','prev-gross-margin'];
  const put = (id,text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  for (const id of fields) put(id,'—');
  const price = Number(document.getElementById('var-price')?.value);
  const cost = document.getElementById('var-cost')?.value;
  const message = document.getElementById('seller-pricing-state');
  if (!message) return;
  if (!Number.isFinite(price) || price <= 0) { message.textContent = 'Enter a selling price.'; return; }
  message.textContent = 'Calculating server estimate…';
  const token = state.sellerToken;
  sellerPreviewTimer = setTimeout(async () => {
    try {
      const params = new URLSearchParams({
        sellingPrice: String(price),
        gstRate: document.getElementById('prod-gst-rate').value,
        shippingMethod: document.getElementById('prod-shipping-method').value,
        sellerDeliveryCharge: document.getElementById('prod-delivery-charge').value || '0',
      });
      if (cost !== '') params.set('costPrice',cost);
      const res = await fetch('/api/v1/seller/pricing-preview?' + params, {headers:{Authorization:'Bearer '+token},cache:'no-store'});
      const payload = await res.json();
      if (epoch !== sellerPreviewEpoch || token !== state.sellerToken) return;
      if (!res.ok || !payload.success) throw new Error(payload.error?.message || 'Estimate unavailable.');
      const d = payload.data;
      put('prev-selling-price',formatPrice(d.sellingPrice));
      put('prev-commission',formatPrice(d.platformCommissionAmount));
      put('prev-net-proceeds',formatPrice(d.estimatedSellerProceeds));
      put('prev-cost-price',d.costPrice === undefined ? 'Not specified' : formatPrice(d.costPrice));
      put('prev-gross-margin',d.estimatedGrossMargin === undefined ? 'Not specified' : formatPrice(d.estimatedGrossMargin));
      message.textContent = 'Commission: ' + (d.platformCommissionRate*100).toFixed(2) + '%. ' + d.disclaimer;
    } catch(error) { if(epoch===sellerPreviewEpoch && token===state.sellerToken) message.textContent=error.message || 'Estimate unavailable.'; }
  },250);
}

async function toggleProductActive(productId, newStatus) {
  if (!state.sellerToken) {
    await initSellerWorkspace();
  }
  try {
    const res = await fetch(`/api/v1/seller/products/${productId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.sellerToken}`,
      },
      body: JSON.stringify({ isActive: newStatus }),
    });

    const json = await res.json();
    if (json.success) {
      showToast(`Product ${newStatus ? 'published' : 'unpublished'}.`);
      state.products = [];
      await loadSellerListings();
      if (state.currentPath === '/' || state.currentPath === '') {
        renderHeaderSubbar();
        renderMobileQuickCategories();
        renderHomepageNewArrivals();
        renderHomepageCategoryGrids();
      }
    }
  } catch (err) {
    console.error('Toggle active error:', err);
  }
}

const pendingStockEdits = new Map();
async function promptUpdateStock(variantId, currentStock) {
  const token=state.sellerToken;
  if (!token || state.sellerRole !== 'APPROVED_SELLER') return;
  const key=token+':'+variantId;
  if (pendingStockEdits.has(key)) return;
  const input = prompt(`Update available inventory stock (current: ${currentStock}):`, currentStock);
  if (input === null) return;
  const newStock = Number(input);
  if (!input.trim() || !Number.isSafeInteger(newStock) || newStock < 0 || newStock > 1000000) {
    showToast('Enter a whole stock quantity between 0 and 1,000,000.');
    return;
  }
  if (token !== state.sellerToken || state.sellerRole !== 'APPROVED_SELLER') return;
  pendingStockEdits.set(key,true);
  try {
    const res = await fetch(`/api/v1/seller/variants/${encodeURIComponent(variantId)}/stock`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ availableStock: newStock, expectedAvailableStock: currentStock }),
    });
    const json = await res.json();
    if (token !== state.sellerToken || state.sellerRole !== 'APPROVED_SELLER') return;
    if (!res.ok || !json.success) {
      showToast(json.error?.message || 'Could not update stock.');
      if (res.status === 409) await loadSellerListings();
      return;
    }
    showToast(`Stock updated to ${newStock} units.`);
    state.products = [];
    await loadSellerListings();
    if (token !== state.sellerToken || state.sellerRole !== 'APPROVED_SELLER') return;
    if (state.currentPath === '/' || state.currentPath === '') {
      renderHeaderSubbar(); renderMobileQuickCategories(); renderHomepageNewArrivals(); renderHomepageCategoryGrids();
    }
  } catch (error) {
    if (token === state.sellerToken && state.sellerRole === 'APPROVED_SELLER') showToast(error.message || 'Could not update stock.');
  } finally { pendingStockEdits.delete(key); }
}

async function loadSellerSettlements() {
  if (!state.sellerToken) return;
  try {
    const res = await fetch('/api/v1/seller/settlements', {
      headers: { Authorization: `Bearer ${state.sellerToken}` },
    });
    const json = await res.json();
    if (json.success && json.data) {
      const balance = document.getElementById('seller-current-balance');
      if (balance) balance.textContent = formatPrice(json.data.currentBalance);

      const tbody = document.getElementById('seller-ledger-table-body');
      if (tbody) {
        tbody.innerHTML = json.data.entries
          .map(
            (entry) => `
          <tr>
            <td><code>${entry.id.substring(0, 8)}</code></td>
            <td>${entry.entryType}</td>
            <td>${entry.subOrderId ? entry.subOrderId.substring(0, 8) : '-'}</td>
            <td>₹${entry.amount.toLocaleString('en-IN')}</td>
            <td>${new Date(entry.createdAt).toLocaleDateString()}</td>
          </tr>
        `
          )
          .join('') || '<tr><td colspan="5" class="text-center">No ledger entries yet.</td></tr>';
      }
    } else {
      showToast(json.error?.message || 'Could not load the seller ledger.');
    }
  } catch (err) {
    console.error('Error loading settlements:', err);
  }
}


let sellerDocumentEpoch = 0;
async function loadSellerDocuments() {
  const epoch = ++sellerDocumentEpoch;
  const token = state.sellerToken;
  const panel = document.getElementById('seller-documents-list');
  if (!panel || !token) return;
  panel.textContent = 'Loading documents…';
  try {
    const res = await fetch('/api/v1/seller/documents',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
    const result = await res.json();
    if (epoch !== sellerDocumentEpoch || token !== state.sellerToken) return;
    if (!res.ok || !result.success) throw new Error(result.error?.message || 'Documents unavailable.');
    panel.replaceChildren();
    if (!result.data.length) { panel.textContent='No documents submitted yet.'; return; }
    for (const doc of result.data) {
      const row=document.createElement('li');
      const label=document.createElement('span');
      label.textContent=doc.documentType.replaceAll('_',' ')+' — '+doc.originalFileName+' · '+doc.verificationStatus.replaceAll('_',' ');
      const btn=document.createElement('button'); btn.type='button'; btn.className='btn btn-outline-dark btn-sm'; btn.textContent='Download';
      btn.addEventListener('click',async()=>{
        btn.disabled=true;
        try{
          const response=await fetch('/api/v1/seller/documents/'+encodeURIComponent(doc.documentId)+'/download',{headers:{Authorization:'Bearer '+state.sellerToken},cache:'no-store'});
          if(!response.ok) throw new Error('Document could not be downloaded.');
          const blob=await response.blob();
          if(token!==state.sellerToken) return;
          const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=doc.originalFileName;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        }catch(error){showToast(error.message)}finally{btn.disabled=false}
      });
      row.append(label,btn);panel.append(row);
    }
  } catch(error) { if(epoch===sellerDocumentEpoch && token===state.sellerToken) panel.textContent=error.message; }
}
async function submitSellerDocument(event) {
  event.preventDefault();
  const form=event.currentTarget, button=event.submitter, status=document.getElementById('seller-document-status');
  const data=new FormData(form), file=data.get('file');
  if(!(file instanceof File) || !file.size || file.size>5*1024*1024 || !['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type)){
    status.textContent='Select a PDF, JPEG, PNG or WebP file up to 5 MB.';return;
  }
  button.disabled=true;
  const token=state.sellerToken;
  try{
    const bytes=new Uint8Array(await file.arrayBuffer());
    let binary=''; for(let i=0;i<bytes.length;i+=32768) binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
    const response=await fetch('/api/v1/seller/documents/upload',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({documentType:data.get('documentType'),base64Content:btoa(binary),fileName:file.name,declaredMimeType:file.type})});
    const result=await response.json();
    if(token!==state.sellerToken)return;
    if(!response.ok||!result.success)throw new Error(result.error?.message||'Upload failed.');
    form.reset();status.textContent='Document submitted for verification.';await loadSellerDocuments();
  }catch(error){status.textContent=error.message||'Upload failed.'}finally{button.disabled=false}
}

let sellerOverviewVersion = 0;
function resetSellerOverview() {
  ++sellerOverviewVersion;
  for (const name of ['orders', 'inventory', 'settlements', 'status']) {
    const node = document.getElementById('hq-' + name);
    if (node) node.textContent = name === 'status' ? '' : '—';
  }
}

async function loadSellerOverview() {
  resetSellerOverview();
  const version = sellerOverviewVersion;
  const token = state.sellerToken;
  const status = document.getElementById('hq-status');
  if (!status || !token || state.sellerRole !== 'APPROVED_SELLER') return;
  const current = () => version === sellerOverviewVersion && token === state.sellerToken &&
    state.sellerRole === 'APPROVED_SELLER' && status === document.getElementById('hq-status');
  status.textContent = 'Updating overview…';
  const cards = [
    ['orders', 'orders', rows => {
      const open = rows.filter(row => row.paymentStatus === 'PAID' &&
        ['PLACED', 'PROCESSING', 'DISPATCHED', 'IN_TRANSIT'].includes(row.status));
      const direct = open.filter(row => row.storeSellerId).length;
      return direct + ' storefront · ' + (open.length - direct) + ' marketplace';
    }],
    ['inventory', 'products', rows => {
      const stock = rows.flatMap(row => row.variants.map(v => v.availableStock));
      if (!stock.every(Number.isFinite)) throw new Error('Invalid stock');
      return stock.filter(q => q > 0 && q <= 3).length + ' low · ' +
        stock.filter(q => q <= 0).length + ' sold out';
    }],
    ['settlements', 'settlements', ledger => {
      if (!Number.isFinite(ledger.currentBalance) || ledger.currency !== 'INR') throw new Error('Invalid balance');
      return formatPrice(ledger.currentBalance);
    }],
  ];
  let failed = 0;
  await Promise.all(cards.map(async ([id, path, summarize]) => {
    const node = document.getElementById('hq-' + id);
    if (!node) return;
    try {
      const response = await fetch('/api/v1/seller/' + path, {
        headers: { Authorization: 'Bearer ' + token }, cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error('Unavailable');
      const result = await response.json();
      if (!result.success) throw new Error('Unavailable');
      if (current()) node.textContent = summarize(result.data);
    } catch {
      ++failed;
      if (current()) node.textContent = 'Unavailable';
    }
  }));
  if (current()) status.textContent = failed ? 'Some figures are unavailable. Refresh to retry.' :
    'Updated at ' + new Date().toLocaleTimeString('en-IN');
}

let chartRequest=0;
async function editSizeChart(button){
  const panel=document.getElementById('seller-fit-editor');
  if(panel.open)return;
  const token=state.sellerToken, request=++chartRequest;
  const current=()=>token===state.sellerToken&&request===chartRequest&&panel.open&&panel.isConnected;
  const url='/api/v1/seller/products/'+encodeURIComponent(button.dataset.chart)+'/size-chart';
  const form=panel.querySelector('form'),message=panel.querySelector('[role=status]');
  const save=form.querySelector('[type=submit]'), fields=panel.querySelector('tbody');
  panel.querySelector('h3').textContent=button.dataset.title;
  fields.replaceChildren();
  save.disabled=true;
  message.textContent='Loading measurements…';
  panel.onclose=()=>{chartRequest++;button.focus();};
  panel.showModal();
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
  try{
    const res=await fetch(url,{headers,cache:'no-store'});
    const {data}=await res.json();
    if(!current())return;
    if(!res.ok||!data)throw Error('Could not open this listing.');
    for(const size of data.sizes){
      const tr=document.createElement('tr'),th=document.createElement('th');
      th.scope='row';th.textContent=size;tr.append(th);
      const row=data.rows.find(x=>x.size===size);
      for(const [key,label] of Object.entries(sizeDimensions)){
        const cell=document.createElement('td'),input=document.createElement('input');
        input.type='number';input.min='0.1';input.max='2000';input.step='0.1';
        input.name=key;input.value=row?.[key]??'';
        input.setAttribute('aria-label',size+' '+label+' cm');
        cell.append(input);tr.append(cell);
      }
      fields.append(tr);
    }
    message.textContent=data.sizes.length?'':'Create a variant first.';
    save.disabled=!data.sizes.length;
    form.onsubmit=async event=>{
      event.preventDefault();
      if(!current()||save.disabled)return;
      const rows=[];
      for(const tr of fields.rows){
        const row={size:tr.cells[0].textContent};
        for(const field of tr.querySelectorAll('input'))if(field.value!=='')row[field.name]=field.valueAsNumber;
        if(Object.keys(row).length>1)rows.push(row);
      }
      if(!rows.length&&data.rows.length&&!confirm('Remove the published measurements for this listing?'))return;
      save.disabled=true;
      message.textContent='Saving…';
      try{
        const response=await fetch(url,{method:'PUT',headers,body:JSON.stringify({rows,revision:data.revision})});
        const json=await response.json();
        if(!current())return;
        if(!response.ok)throw Error(json.error?.message||'Could not save the chart.');
        panel.close();showToast('Size chart saved');
      }catch(error){if(current()){message.textContent=error.message;save.disabled=false;}}
    };
  }catch(error){if(current())message.textContent=error.message;}
}

let videoEditRequest=0;
async function editProductVideo(button){
  const panel=document.getElementById('seller-video');
  if(panel.open)return;
  const token=state.sellerToken,request=++videoEditRequest;
  const current=()=>token===state.sellerToken&&request===videoEditRequest&&panel.open&&panel.isConnected;
  const form=panel.querySelector('form'),save=form.querySelector('[type=submit]');
  const remove=panel.querySelector('#video-withdraw'),status=panel.querySelector('[role=status]');
  const url='/api/v1/seller/products/'+encodeURIComponent(button.dataset.video)+'/video';
  panel.querySelector('#video-product').textContent=button.dataset.title;
  form.reset();
  save.disabled=true;
  remove.hidden=true;
  form.onsubmit=e=>e.preventDefault();
  panel.onclose=()=>button.focus();
  status.textContent='Loading…';
  panel.showModal();
  try{
    const {data}=await inquiryFetch(url,'GET',undefined,token);
    if(!current())return;
    form.elements.videoId.value=data.videoId||'';
    status.textContent=data.status==='NONE'?'No submission yet.':'Review status · '+data.status;
    remove.hidden=!data.videoId||data.status==='WITHDRAWN';
    save.disabled=remove.disabled=false;
    const update=async payload=>{
      if(!current()||save.disabled)return;
      save.disabled=remove.disabled=true;
      status.textContent='Saving…';
      try{
        await inquiryFetch(url,'PUT',{revision:data.revision,...payload},token);
        if(current()){panel.close();showToast(payload.withdraw?'Video withdrawn':'Video sent for review');}
      }catch{
        if(current())status.textContent='Update unconfirmed. Reopen the editor to check the latest version.';
      }
    };
    form.onsubmit=e=>{
      e.preventDefault();
      update({videoId:form.elements.videoId.value.trim(),rightsConfirmed:form.elements.rights.checked});
    };
    remove.onclick=()=>{if(confirm('Withdraw this product video?'))update({withdraw:true});};
  }catch{if(current())status.textContent='Unable to open this listing.';}
}
