/* الباجي ستور — service worker */
var VERSION = 'v1.19.1';
var CACHE = 'albagy-store-' + VERSION;

var ASSETS = [
  './',
  './index.html',
  './styles.css?v=1.19.1',
  './theme.css?v=1.19.1',
  './app.js?v=1.19.1',
  './assets/hero/phone-screen.jpg',
  './products.json',
  './manifest.json',
  './assets/icons/v2/icon-192.png',
  './assets/icons/v2/icon-512.png',
  './assets/icons/v2/maskable-192.png',
  './assets/icons/v2/maskable-512.png',
  './assets/icons/v2/apple-touch-180.png',
  './assets/placeholder.svg',
  './assets/logo.png',
  './assets/hero2.jpg',
  './assets/splash-top.png',
  './vendor/firebase-app-compat.js',
  './vendor/firebase-auth-compat.js',
  './vendor/firebase-firestore-compat.js',
  './fonts/cairo-arabic.woff2',
  './fonts/cairo-latin.woff2'
];
for (var i = 1; i <= 16; i++) {
  ASSETS.push('./assets/p' + (i < 10 ? '0' + i : i) + '.svg');
}
/* صور المنتجات الحقيقية */
for (var j = 1; j <= 22; j++) {
  ASSETS.push('./assets/photos/p' + (j < 10 ? '0' + j : j) + '.jpg');
}
/* صور المنتجات المستعملة */
for (var u = 1; u <= 3; u++) {
  ASSETS.push('./assets/photos/u0' + u + '.jpg');
}

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(ASSETS.map(function (url) {
        return c.add(new Request(url, { cache: 'reload' })).catch(function () { /* الملف اللي مش موجود ميعطلش التنزيل */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

/* لو الصفحة طلبت تحديث فوري */
self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* الصفحات: الشبكة الأول (عشان التحديثات تبان)، ولو مفيش نت نستخدم الكاش */
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put('./index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match('./index.html').then(function (r) { return r || caches.match('./'); });
      })
    );
    return;
  }

  /* الملفات: من الكاش فورًا مع تحديث في الخلفية */
  e.respondWith(
    caches.match(req).then(function (cached) {
      var network = fetch(req).then(function (res) {
        if (res && res.status === 200) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return cached; });
      return cached || network;
    })
  );
});
