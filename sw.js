/* HomeShift HK service worker — caches the app shell only.
   Never caches provider API calls or user photos. */
var CACHE = 'homeshift-v1.0.0';
var SHELL = ['./', 'index.html', 'css/app.css', 'js/core.js', 'js/adapters.js',
  'js/i18n.js', 'js/app.js', 'manifest.webmanifest', 'icons/icon.svg',
  'assets/demo-room-before.svg', 'assets/demo-room-after.svg'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return; /* provider calls pass through */
  if (url.pathname.endsWith('version.json')) return; /* always fresh */
  e.respondWith(caches.match(e.request).then(function (hit) {
    return hit || fetch(e.request).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      return res;
    });
  }));
});
