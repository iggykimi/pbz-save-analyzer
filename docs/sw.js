const CACHE_NAME = 'pbz-analyzer-1.0.0-r3';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './lib/analyzer.js',
  './lib/i18n.js',
  './lib/pbzs-browser.js',
  './vendor/oozextract/oozextract.js',
  './vendor/oozextract/oozextract_bg.wasm',
  './assets/favicon.png',
  './assets/hero-wuxia.png',
  './assets/banner-bosses.png',
  './assets/banner-arsenal.png',
  './catalogs/translations.json',
  './catalogs/equipment.json',
  './catalogs/items.json',
  './catalogs/bossDifficulties.json',
  './catalogs/codexEnemies.json',
  './catalogs/codexBooks.json',
  './catalogs/codexMemories.json',
  './catalogs/codexMaps.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.pathname.startsWith('/api/')) {
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((res) => {
          if (res.ok && url.origin === self.location.origin) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    }),
  );
});
