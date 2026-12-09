/* Service Worker - Prospection Lesquin
   Met en cache toute l'application pour un fonctionnement 100 % hors connexion.
   Pour publier une mise à jour : modifier les fichiers puis incrémenter CACHE_VERSION. */
const CACHE_VERSION = 'prospection-lesquin-v1.1.0';
const TILE_CACHE = 'prospection-lesquin-tuiles';
const TILE_HOST = 'tile.openstreetmap.org';
const ASSETS = [
  'index.html',
  'styles.css',
  'app.js',
  'db.js',
  'streets.js',
  'manifest.json',
  'vendor/leaflet.js',
  'vendor/leaflet.css',
  'google-apps-script.gs',
  'fonts/plus-jakarta-sans-latin-wght-normal.woff2',
  'fonts/plus-jakarta-sans-latin-ext-wght-normal.woff2',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/favicon-32.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(ASSETS.map((a) => new Request(a, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION && k !== TILE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Fond de carte OpenStreetMap : les zones consultées restent disponibles hors connexion
  if (url.hostname === TILE_HOST) {
    event.respondWith(
      caches.open(TILE_CACHE).then((cache) =>
        cache.match(req).then((cached) => cached || fetch(req).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
          return res;
        }).catch(() => new Response('', { status: 504 })))
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Navigation : toujours servir l'application en cache (hors connexion garanti)
  if (req.mode === 'navigate') {
    const indexUrl = new URL('index.html', self.registration.scope).href;
    event.respondWith(
      caches.match(indexUrl).then((cached) => cached || fetch(req))
    );
    return;
  }

  // Fichiers statiques : cache d'abord, réseau en secours
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && url.pathname.startsWith(new URL(self.registration.scope).pathname)) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
