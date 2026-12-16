const CACHE_NAME = 'pbz-analyzer-1.0.0-r5';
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
  './assets/banner-quests.png',
  './assets/banner-codex.png',
  './assets/banner-inventory.png',
  './assets/banner-achievements.png',
  './catalogs/translations.json',
  './catalogs/achievements.json',
  './catalogs/equipment.json',
  './catalogs/items.json',
  './catalogs/bossDifficulties.json',
  './catalogs/codexEnemies.json',
  './catalogs/codexBooks.json',
  './catalogs/codexMemories.json',
  './catalogs/codexMaps.json',
];

const IMMUTABLE_EXT_RE = /\.(wasm|png|jpe?g|webp|woff2?)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.pathname.startsWith('/api/') || url.origin !== self.location.origin) {
    return;
  }

  // Heavy binary / image assets: Cache-First with background refresh
  if (IMMUTABLE_EXT_RE.test(url.pathname)) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
          }
          return res;
        });
      }),
    );
    return;
  }

  // App shell, HTML, JS, CSS, JSON: Network-First so deploys take effect immediately
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request)),
  );
});
