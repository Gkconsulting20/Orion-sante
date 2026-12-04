// Compta Santé — service worker PWA (cache 'sante-v1').
// - Navigations : network-first avec repli cache.
// - Statics même origine : cache-first.
// - /api (dont /api/__clerk) et autres origines : réseau uniquement, jamais en cache.
const CACHE_NAME = 'sante-v1';
const PRECACHE_URLS = ['/'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // API et authentification Clerk : réseau uniquement, jamais de cache.
  if (url.pathname.startsWith('/api')) return;
  // Autres origines : réseau uniquement.
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Navigations : network-first, repli cache.
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match('/'))),
    );
    return;
  }
  // Statics même origine : cache-first.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
