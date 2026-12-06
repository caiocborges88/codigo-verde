/**
 * Código Verde — Service Worker (PWA)
 * Permite instalar o site como app nativo no Android/iOS e mantém
 * os dados sempre atualizados (network-first para páginas/API, cache-first para assets).
 */
const CACHE_NAME = 'cv-2026-v29';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest?v=7',
  './styles/main.css?v=24',
  './js/data-2026.js?v=7',
  './js/data-loader.js?v=8',
  './js/card-exporter.js?v=15',
  './js/awards-engine.js?v=7',
  './js/app.js?v=22',
  './js/tour.js?v=1',
  './js/card-studio.js?v=16',
  './js/admin-live.js?v=17',
  './js/admin-more.js?v=20',
  './js/admin-app.js?v=22',
  './assets/escudo-cv.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/cards/base.webp',
  './assets/cards/motm.webp',
  './assets/cards/tots.webp',
  './assets/cards/icon.webp',
  './data/seasons.json',
  './data/2026.json',
  './data/2025.json',
  './data/2024.json',
  './data/2023.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Nunca intercepta chamadas ao Google Apps Script / planilhas externas
  if (url.origin !== self.location.origin) return;

  // HTML, JSON, JS e CSS: sempre tenta rede primeiro para evitar conflito de versões em cache
  if (
    req.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.json') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css')
  ) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
    );
    return;
  }

  // Imagens locais: cache rápido com atualização em segundo plano
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
