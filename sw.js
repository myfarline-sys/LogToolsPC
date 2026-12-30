const CACHE_PREFIX = 'logistics-dt-';
const CACHE_NAME = 'logistics-dt-v1-41';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

function isCacheableResponse(response) {
  return Boolean(
    response &&
    response.ok &&
    response.status === 200 &&
    response.type === 'basic'
  );
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => Promise.all(
        ASSETS.map(asset =>
          fetch(new Request(asset, { cache: 'no-cache' }))
            .then(resp => {
              if (!isCacheableResponse(resp)) throw new Error('Gagal cache: ' + asset);
              return cache.put(asset, resp);
            })
        )
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
          .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Abaikan semua panggilan luar / API (cth. script.google.com, Apps Script, CDN)
  if (url.origin !== self.location.origin) return;

  // Jangan cache permintaan dinamik bertanda masa (_t=...)
  if (url.searchParams.has('_t')) return;

  const isHtmlNav = req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('/index.html');

  if (isHtmlNav) {
    // Network-First dengan pengesahan pelayan supaya kemas kini GitHub Pages terus dikesan
    event.respondWith(
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
        .then(response => {
          if (isCacheableResponse(response)) {
            const copy = response.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then(cache => cache.put(req, copy)).catch(() => {})
            );
          }
          return response;
        })
        .catch(() =>
          caches.match(req)
            .then(hit => hit || caches.match('./index.html'))
            .then(hit => hit || Response.error())
        )
    );
    return;
  }

  // Stale-While-Revalidate untuk aset statik asal sama (manifest, ikon, dll.)
  event.respondWith(
    caches.match(req).then(cached => {
      const networkPromise = fetch(req)
        .then(response => {
          if (isCacheableResponse(response)) {
            const copy = response.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then(cache => cache.put(req, copy)).catch(() => {})
            );
          }
          return response;
        })
        .catch(() => cached || Response.error());

      if (cached) {
        event.waitUntil(networkPromise.catch(() => {}));
        return cached;
      }
      return networkPromise;
    })
  );
});
