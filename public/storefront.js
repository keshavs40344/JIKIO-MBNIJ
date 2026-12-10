const looks = [
  ['The saree edit', 'Explore tussar and Katan silk sarees.', 'Shop sarees', 'cat_ethnic', 'sarees'],
  ['The bridal edit', 'Explore lehengas and wedding wear.', 'Shop bridal', 'cat_wedding', 'bridal'],
  ['The menswear edit', 'Explore bandhgalas and occasion wear.', 'Shop menswear', 'cat_men', 'menswear'],
];
for (const button of document.querySelectorAll('[data-look]')) {
  button.addEventListener('click', () => {
    const [title, description, action, category, photo] = looks[Number(button.dataset.look)];
    const image = document.getElementById('look-photo');
    const base = '/assets/lookbook/' + photo;
    image.srcset = base + '-640.webp 640w, ' + base + '-896.webp 896w';
    image.src = base + '-640.webp';
    image.alt = title + ' campaign';
    document.getElementById('look-title').textContent = title;
    document.getElementById('look-description').textContent = description;
    const link = document.getElementById('look-link');
    link.textContent = action + ' ↗';
    link.href = '/category/' + category;
    for (const other of document.querySelectorAll('[data-look]')) {
      other.setAttribute('aria-pressed', String(other === button));
    }
    if (typeof image.animate === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      image.animate([{opacity: 0.65}, {opacity: 1}], {duration: 220});
    }
  });
}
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
      for (const value of [order.orderNumber, order.packages.map(p => p.seller).join(', '),
        order.packages.map(p => p.status).join(', '), formatPrice(order.totalAmount)]) {
        row.insertCell().textContent = value;
      }
    }
    if (!data.length) body.insertRow().insertCell().textContent = 'No orders yet.';
  } catch {
    body.insertRow().insertCell().textContent = 'Unable to load orders.';
  }
}
