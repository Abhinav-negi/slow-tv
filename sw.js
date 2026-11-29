// Slow TV service worker: offline app shell, network-first TVmaze API, cache-first posters.
const VERSION = 'slowtv-v1';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/ui.js',
  './js/store.js',
  './js/session.js',
  './js/actions.js',
  './js/planner.js',
  './js/arcmap.js',
  './js/tvmaze.js',
  './js/views/watch.js',
  './js/views/lineup.js',
  './js/views/show.js',
  './js/views/add.js',
  './js/views/settings.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];
const SHELL_CACHE = `${VERSION}-shell`;
const API_CACHE = 'slowtv-api';
const IMG_CACHE = 'slowtv-img';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, API_CACHE, IMG_CACHE]);
    for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request).then((res) => {
    if (res && res.ok) cache.put(request, res.clone());
    return res;
  }).catch(() => null);
  return cached || (await network) || (await cache.match('./index.html'));
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (e) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw e;
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok || res.type === 'opaque') cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    const isNav = req.mode === 'navigate';
    event.respondWith(staleWhileRevalidate(isNav ? new Request('./index.html') : req, SHELL_CACHE));
  } else if (url.hostname === 'api.tvmaze.com') {
    event.respondWith(networkFirst(req, API_CACHE));
  } else if (url.hostname === 'static.tvmaze.com') {
    event.respondWith(cacheFirst(req, IMG_CACHE));
  }
});
