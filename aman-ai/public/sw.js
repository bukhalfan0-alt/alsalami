'use strict';
// Caches only the static app shell. API responses (family data) are never cached.
const CACHE = 'aman-shell-v46';
// relative to this worker's own folder, so it works at / and under a prefix such as /aman/
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'i18n.js', 'icons.js', 'icon.svg', 'icon-192.png', 'brand-hero.jpg', 'manifest.webmanifest', 'fonts/plex-arabic-arabic-400.woff2', 'fonts/plex-arabic-arabic-600.woff2', 'fonts/plex-arabic-arabic-700.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || /\/(api|download)\//.test(url.pathname)) return;
  // network-first so updates arrive immediately; cache as offline fallback
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => {
    // Only cache a successful, non-redirected same-origin response — never a 4xx/5xx error page,
    // which would otherwise become the offline fallback for a shell asset.
    if (res.ok && res.status === 200 && res.type === 'basic') {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
    }
    return res;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
