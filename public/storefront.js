const looks = [
  ['The saree edit', 'Tussar textures, rich Katan silk and the drapes you’ll wear again.', 'Shop sarees', 'cat_ethnic', 'sarees', 'Sarees'],
  ['The bridal edit', 'Wedding lehengas and occasionwear, gathered in one collection.', 'Shop bridal', 'cat_wedding', 'bridal', 'Bridal'],
  ['The menswear edit', 'Bandhgalas and tailored pieces for the occasions you dress up for.', 'Shop menswear', 'cat_men', 'menswear', 'Menswear'],
];
const lookButtons = [...document.querySelectorAll('[data-look]')];
let currentLook = 0;
let lookMotion = [];
function selectLook(index) {
  if (!Number.isInteger(index) || index < 0 || index >= looks.length || index === currentLook) return;
  currentLook = index;
  const [title, description, action, category, photo, label] = looks[index];
  const image = document.getElementById('look-photo');
  const frame = image.closest('.ik-hero-frame');
  const message = document.getElementById('look-copy-content');
  const base = '/assets/lookbook/' + photo;
  const number = String(index + 1).padStart(2, '0');
  image.srcset = base + '-640.webp 640w, ' + base + '-896.webp 896w';
  image.src = base + '-640.webp';
  image.alt = label + ' campaign';
  document.getElementById('look-title').textContent = title;
  document.getElementById('look-description').textContent = description;
  document.getElementById('ik-look-progress').textContent = number + ' / 03';
  document.getElementById('ik-look-caption').textContent = number + ' / ' + label.toUpperCase();
  const link = document.getElementById('look-link');
  link.firstChild.nodeValue = action + ' ';
  link.href = '/category/' + category;
  for (const button of lookButtons) button.setAttribute('aria-pressed', String(Number(button.dataset.look) === index));
  lookMotion.forEach(animation => animation.cancel());
  lookMotion = [];
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && typeof image.animate === 'function') {
    lookMotion.push(frame.animate([{opacity: .76}, {opacity: 1}], {duration: 260, easing: 'ease-out'}));
    lookMotion.push(message.animate([{opacity: .72, transform: 'translateY(5px)'}, {opacity: 1, transform: 'translateY(0)'}], {duration: 220, easing: 'ease-out'}));
  }
}
for (const button of lookButtons) button.addEventListener('click', () => selectLook(Number(button.dataset.look)));
for (const button of document.querySelectorAll('[data-look-step]')) {
  button.addEventListener('click', () => selectLook((currentLook + Number(button.dataset.lookStep) + looks.length) % looks.length));
}

const sellerGrid = document.getElementById('ik-seller-grid');
async function loadHomepageShops() {
  try {
    const response = await fetch('/api/v1/sellers', {signal: AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error('Seller directory unavailable');
    const result = await response.json();
    if (!Array.isArray(result.data)) throw new Error('Seller directory unavailable');
    const shops = result.data.filter(seller => typeof seller.storeName === 'string' && typeof seller.storefrontPath === 'string' &&
      /^\/shops\/[a-z0-9_-]+$/i.test(seller.storefrontPath)).slice(0, 4);
    if (!shops.length) { sellerGrid.textContent = 'No seller shops are listed yet.'; return; }
    const cards = shops.map((seller, index) => {
      const link = document.createElement('a');
      link.className = 'ik-store-card';
      link.href = seller.storefrontPath;
      const number = document.createElement('span');
      number.className = 'ik-store-number';
      number.textContent = String(index + 1).padStart(2, '0');
      number.setAttribute('aria-hidden', 'true');
      const title = document.createElement('strong');
      title.textContent = seller.storeName;
      const action = document.createElement('span');
      action.className = 'ik-store-action';
      action.textContent = 'Visit shop';
      const arrow = document.createElement('b');
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '↗';
      link.append(number, title, action, arrow);
      return link;
    });
    sellerGrid.replaceChildren(...cards);
  } catch {
    sellerGrid.textContent = 'Could not load seller shops. Open the seller directory or try again.';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Retry seller shops';
    button.addEventListener('click', async () => {
      button.disabled = true;
      await loadHomepageShops();
      sellerGrid.querySelector('a,button')?.focus();
    });
    sellerGrid.append(button);
  }
}

if (sellerGrid && 'IntersectionObserver' in window) {
  const shopObserver = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    shopObserver.disconnect();
    loadHomepageShops();
  }, {rootMargin: '160px 0px'});
  shopObserver.observe(sellerGrid);
} else if (sellerGrid) loadHomepageShops();

const density = document.getElementById('catalog-density');
const grid = document.getElementById('homepage-new-arrivals-grid');
try {
  density.value = localStorage.getItem('jikio-large-photos') === 'true' ? 'large' : 'standard';
} catch {
  density.value = 'standard';
}
grid.dataset.density = density.value;
density.addEventListener('change', () => {
  grid.dataset.density = density.value;
  try { localStorage.setItem('jikio-large-photos', String(density.value === 'large')); }
  catch { /* The grid still updates when persistent storage is unavailable. */ }
});

async function loadOwnerOrders() {
  const body = document.getElementById('owner-order-rows');
  body.replaceChildren();
  try {
    const response = await fetch('/api/v1/admin/orders', {headers: {Authorization: 'Bearer ' + state.adminToken}});
    if (!response.ok) throw new Error();
    const { data } = await response.json();
    for (const order of data) {
      const row = body.insertRow();
      for (const value of [order.orderNumber, order.storeSellerId ? 'Storefront' : 'Marketplace', order.packages.map(p => p.seller).join(', '),
        order.packages.map(p => p.status).join(', '), formatPrice(order.totalAmount)]) {
        row.insertCell().textContent = value;
      }
    }
    if (!data.length) body.insertRow().insertCell().textContent = 'No orders yet.';
  } catch {
    body.insertRow().insertCell().textContent = 'Unable to load orders.';
  }
}


fetch('/api/v1/runtime-mode').then(response => response.ok ? response.json() : null).then(runtime => {
  if (runtime?.mode === 'demo') document.getElementById('ikio-demo-banner').hidden = false;
}).catch(() => { /* This banner is supplemental, not a checkout control. */ });

function initOwnerModeView() {
  document.getElementById('ikio-mode-open')?.addEventListener('click', async () => {
  const dialog = document.getElementById('ikio-mode-dialog');
  const options = document.getElementById('ikio-mode-options');
  options.textContent = 'Checking environment connections…';
  dialog.showModal();
  try {
    const response = await fetch('/api/v1/admin/environments', {
      headers: { Authorization: 'Bearer ' + state.adminToken },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Unable to load your environment choices.');
    const runtime = await response.json();
    options.replaceChildren();
    for (const [mode, title, description] of [
      ['demo', 'Demo', 'Sample data and simulated checkout only.'],
      ['live', 'Live', 'Real catalog and accounts. Live checkout is not yet activated.'],
    ]) {
      const card = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = title;
      const details = document.createElement('p');
      details.textContent = description;
      card.append(heading, details);
      if (runtime.mode === mode) {
        const active = document.createElement('strong');
        active.textContent = 'Current environment';
        card.append(active);
      } else if (runtime.links?.[mode]) {
        const link = document.createElement('a');
        link.href = runtime.links[mode];
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.className = 'btn btn-outline-gold';
        link.textContent = 'Open ' + title;
        card.append(link);
      } else {
        const blocked = document.createElement('span');
        blocked.textContent = 'Not connected';
        card.append(blocked);
      }
      options.append(card);
    }
  } catch (error) {
    options.textContent = error.message || 'Unable to load environment choices.';
  }
});
}

let editorialRequest;
function loadEditorialVideo() {
  editorialRequest ??= configureEditorialVideo().catch(() => { editorialRequest = undefined; });
  return editorialRequest;
}

async function configureEditorialVideo() {
  const response = await fetch('/api/v1/editorial/video');
  if (!response.ok) throw Error('Editorial video unavailable');
  const { data: video } = await response.json();
  if (!video || !/^[A-Za-z0-9_-]{11}$/.test(video.id)) return;

  const play = document.getElementById('ikio-watch-play');
  document.getElementById('ikio-watch-title').textContent = video.title;
  document.getElementById('ikio-watch-youtube').href = 'https://www.youtube.com/watch?v=' + video.id;
  if (video.category) document.getElementById('ikio-watch-collection').href = '/category/' + encodeURIComponent(video.category);
  document.getElementById('ikio-watch').hidden = false;
  play.addEventListener('click', () => {
    const frame = document.createElement('iframe');
    frame.title = video.title;
    frame.allowFullscreen = true;
    frame.allow = 'autoplay; encrypted-media; picture-in-picture';
    frame.src = 'https://www.youtube-nocookie.com/embed/' + video.id + '?autoplay=1';
    const media = document.getElementById('ikio-watch-media');
    for (const item of media.children) item.hidden = true;
    media.append(frame);
    frame.focus();
  });
}

function stopEditorialVideo() {
  const media = document.getElementById('ikio-watch-media');
  const frame = media?.querySelector('iframe');
  if (!frame) return;
  frame.remove();
  for (const item of media.children) item.hidden = false;
}
