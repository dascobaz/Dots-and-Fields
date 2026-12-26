// Service worker: lets Dots & Fields install as an app and work offline.
//
// Network first: when online you always get the latest version; the copy
// kept here is used only when the network is unavailable.

const CACHE = 'dots-and-fields-v1';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/main.js',
  'js/config.js',
  'js/colors.js',
  'js/rng.js',
  'js/input.js',
  'js/app.js',
  'js/render/canvas2d.js',
  'js/sim/world.js',
  'js/sim/classic.js',
  'js/sim/common.js',
  'js/sim/forces.js',
  'js/sim/motion.js',
  'js/scene/events.js',
  'js/scene/export.js',
  'js/scene/runner.js',
  'js/scene/scene.js',
  'js/scene/spawners.js',
  'js/scene/templates.js',
  'js/ui/panel.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (evt) => {
  evt.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (evt) => {
  evt.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (evt) => {
  const req = evt.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  evt.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html')))
  );
});
