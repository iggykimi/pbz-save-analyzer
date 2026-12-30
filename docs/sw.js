const CACHE_NAME = 'pbz-analyzer-1.0.0-r14';
const CORE_ASSETS = [
  './',
  './index.html',
  './es.html',
  './styles.css',
  './app.js',
  './ui/state.js',
  './ui/dom.js',
  './ui/drawers.js',
  './ui/render-summary.js',
  './ui/render-skills.js',
  './ui/render-map.js',
  './ui/render-bosses.js',
  './ui/render-arsenal.js',
  './ui/render-quests.js',
  './ui/render-codex.js',
  './ui/render-inventory.js',
  './ui/render-achievements.js',
  './ui/render-raw.js',
  './manifest.json',
  './lib/analyzer.js',
  './lib/i18n.js',
  './lib/pbzs-browser.js',
  './vendor/oozextract/oozextract.js',
  './vendor/oozextract/oozextract_bg.wasm',
  './assets/fonts/plus-jakarta-sans-latin.woff2',
  './assets/favicon.svg',
  './assets/favicon-32.png',
  './assets/apple-touch-icon.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/preview-achievements-540.webp',
  './assets/preview-bosses-540.webp',
  './assets/preview-mist-1600.webp',
  './assets/preview-mist-720.webp',
  './assets/preview-quests-540.webp',
  './assets/logo-en.svg',
  './assets/banner-overview-720.webp',
  './assets/banner-overview-1280.webp',
  './assets/banner-bosses-720.webp',
  './assets/banner-bosses-1280.webp',
  './assets/banner-arsenal-720.webp',
  './assets/banner-arsenal-1280.webp',
  './assets/banner-quests-720.webp',
  './assets/banner-quests-1280.webp',
  './assets/banner-codex-720.webp',
  './assets/banner-codex-1280.webp',
  './assets/banner-inventory-720.webp',
  './assets/banner-inventory-1280.webp',
  './assets/banner-achievements-720.webp',
  './assets/banner-achievements-1280.webp',
  './assets/share-bg.webp',
  './catalogs/translations.json',
  './catalogs/achievements.json',
  './catalogs/equipment.json',
  './catalogs/items.json',
  './catalogs/bossDifficulties.json',
  './catalogs/codexEnemies.json',
  './catalogs/codexBooks.json',
  './catalogs/codexMemories.json',
  './catalogs/codexMaps.json',
  './catalogs/skills.json',
  './catalogs/worldMap.json',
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
      .catch(() => caches.match(event.request, { ignoreSearch: event.request.mode === 'navigate' })),
  );
});
