self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode !== 'navigate' ||
      url.origin !== self.location.origin || /^\/api(?:\/|$)/i.test(url.pathname)) return;

  // Only document navigation gets a fallback. Prices, private data and writes use the network.
  event.respondWith(fetch(request).catch(() => new Response(offlinePage, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })));
});

const offlinePage = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>IKIO | Connection unavailable</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
    background: #f7efe0; color: #18231d; font: 1rem/1.6 system-ui, sans-serif; }
  main { max-width: 25rem; padding: 2rem; }
  h1 { font: 2.1rem/1.2 Georgia, serif; margin: 0.5rem 0; }
  a { display: inline-block; padding: 0.65rem 1.2rem; background: #18231d;
    color: #fff; border-radius: 0.4rem; }
</style>
<main>
  <strong>IKIO</strong>
  <h1>Connection unavailable</h1>
  <p>Check your connection and reopen the store.</p>
  <a href="/">Reopen store</a>
</main>
</html>`;
