const looks = [
  ['The saree edit', 'Explore tussar and Katan silk sarees.', 'Shop sarees', 'cat_ethnic', 'sarees'],
  ['The bridal edit', 'Explore lehengas and wedding wear.', 'Shop bridal', 'cat_wedding', 'bridal'],
  ['The menswear edit', 'Explore bandhgalas and occasion wear.', 'Shop menswear', 'cat_men', 'menswear'],
];
for (const button of document.querySelectorAll('[data-look]')) {
  button.addEventListener('click', () => {
    const [title, description, action, category, photo] = looks[Number(button.dataset.look)];
    const image = document.getElementById('look-photo');
    image.src = '/assets/campaigns/campaign-' + photo + '.jpg';
    image.alt = title + ' campaign';
    document.getElementById('look-title').textContent = title;
    document.getElementById('look-description').textContent = description;
    const link = document.getElementById('look-link');
    link.textContent = action + ' ↗';
    link.href = '/category/' + category;
    for (const other of document.querySelectorAll('[data-look]')) {
      other.setAttribute('aria-pressed', String(other === button));
    }
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      image.animate([{opacity: 0.65}, {opacity: 1}], {duration: 220});
    }
  });
}
const density = document.getElementById('catalog-density');
const grid = document.getElementById('homepage-new-arrivals-grid');
density.value = localStorage.getItem('jikio-large-photos') === 'true' ? 'large' : 'standard';
grid.dataset.density = density.value;
density.addEventListener('change', () => {
  grid.dataset.density = density.value;
  localStorage.setItem('jikio-large-photos', String(density.value === 'large'));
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
    media.replaceChildren(frame);
    frame.focus();
  }, { once: true });
}
