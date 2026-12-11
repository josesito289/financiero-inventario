/* ============================================================
   sw.js — Service Worker: cachea el app shell para que la PWA
   funcione 100% offline tras la primera carga. Cache-first con
   actualización en segundo plano (stale-while-revalidate simple).
   ¡IMPORTANTE! Sube la versión de CACHE_NAME en cada release para
   forzar que los dispositivos descarguen los archivos nuevos.
   ============================================================ */

const CACHE_NAME = 'fininv-cache-v1.3.0';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/util.js',
  './js/db.js',
  './js/company.js',
  './js/letras.js',
  './js/products.js',
  './js/registros.js',
  './js/cuenta_cobro_doc.js',
  './js/principal.js',
  './js/libros.js',
  './js/app.js',
  './js/vendor/inflate-mini.js',
  './js/vendor/zip-mini.js',
  './js/vendor/xlsx-mini.js',
  './js/vendor/zip-writer-mini.js',
  './js/vendor/docx-mini.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/favicon.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(PRECACHE_URLS)).catch(err => console.warn('Precache falló:', err))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // no interceptar recursos externos

  event.respondWith(
    caches.match(req).then(cached => {
      const networkFetch = fetch(req).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
        }
        return res;
      }).catch(() => cached || caches.match('./index.html'));
      return cached || networkFetch;
    })
  );
});
