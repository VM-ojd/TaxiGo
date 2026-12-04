const CACHE_NAME = 'taxigo-ojeda-v11';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './privacidad.html'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(APP_SHELL).catch(() => {});
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = req.url;

  // No cachear peticiones dinámicas de Firebase, APIs de mapas ni rutas
  if (
    url.includes('firebaseio.com') ||
    url.includes('googleapis.com') ||
    url.includes('nominatim.openstreetmap.org') ||
    url.includes('router.project-osrm.org') ||
    url.includes('tile.openstreetmap.org')
  ) {
    return;
  }

  // Estrategia Network-First para archivos locales (siempre trae la última versión si hay internet)
  event.respondWith(
    fetch(req)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && url.startsWith(self.location.origin)) {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, responseClone));
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(req).then((cached) => cached || caches.match('./index.html'));
      })
  );
});
