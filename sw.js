const CACHE_NAME = 'glitch-cam-v2';
const ASSETS = [
  '/glitch-cam/',
  '/glitch-cam/index.html',
  '/glitch-cam/css/style.css',
  '/glitch-cam/js/app.js',
  '/glitch-cam/js/camera.js',
  '/glitch-cam/js/recorder.js',
  '/glitch-cam/js/webgl-utils.js',
  '/glitch-cam/js/effects/binarize.js',
  '/glitch-cam/js/effects/pixel-sort.js',
  '/glitch-cam/js/effects/quadtree.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
