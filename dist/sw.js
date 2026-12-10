const cacheName = 'shikaku-app-v0.3.3';
const appFiles = [
  './', './index.html', './manifest.webmanifest',
  './levels.js?v=0.3.3', './game.js?v=0.3.3', './cloud.js?v=0.3.3', './touch.js?v=0.3.3',
  './refresh.js?v=0.3.3',
  './vendor/supabase-2.86.0.min.js',
  './assets/favicon.ico', './assets/favicon-32.png', './assets/apple-touch-icon-180.png',
  './assets/pwa-icon-192.png', './assets/pwa-icon-512.png', './assets/pwa-maskable-512.png'
];
const appUrls = new Set(appFiles.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(appFiles)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('shikaku-app-') && key !== cacheName).map(key => caches.delete(key))
  )));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !appUrls.has(event.request.url)) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    try {
      const response = await fetch(event.request);
      if (response.ok) return response;
      return (await cache.match(event.request)) ?? response;
    } catch (error) {
      const saved = await cache.match(event.request);
      if (saved) return saved;
      throw error;
    }
  }));
});
