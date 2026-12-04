const CACHE_PREFIX = 'schafferai-counter-';
const CACHE = CACHE_PREFIX + 'v1';
const HOME = '/mobileapp/';
const PROBE = '/mobileapp/offline-check';
const ASSETS = [HOME, '/mobileapp/manifest.webmanifest', '/mobileapp/icon-192.png', '/mobileapp/icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(CACHE_PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type !== 'COUNTER_OFFLINE_READY' || !event.ports[0]) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const ready = (await Promise.all(ASSETS.map(path => cache.match(path)))).every(Boolean);
    event.ports[0].postMessage({ready});
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = url.pathname;
  const cacheOnly = path === PROBE;
  const key = cacheOnly || path === '/mobileapp/index.html' ? HOME : path;
  if (!cacheOnly && !ASSETS.includes(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(key);
    if (saved) return saved;
    if (cacheOnly) return new Response('Offline copy unavailable. Reopen /mobileapp/ while online.', {status: 503, headers: {'Content-Type':'text/plain'}});
    return fetch(event.request);
  })());
});
