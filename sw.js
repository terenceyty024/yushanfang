/* 独家御膳房 · Service Worker
 * 应用外壳离线缓存；菜谱数据网络优先，保证更新后可见。
 */
var CACHE = 'yushanfang-v10';
// 排序模块加入应用外壳

var SHELL = [
  './',
  './index.html',
  './admin.html',
  './manifest.webmanifest',
  './css/common.css',
  './css/app.css',
  './css/admin.css',
  './js/store.js',
  './js/github.js',
  './js/sort.js',
  './js/app.js',
  './js/github.js',
  './js/admin.js',
  './js/sw-register.js',
  './data/recipes.json',
  './assets/icon.svg'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(SHELL.map(function (url) {
        return cache.add(url).catch(function () { return null; });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 跨域（GitHub API）交给浏览器

  var isData = url.pathname.indexOf('data/recipes.json') >= 0;

  if (isData) {
    e.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
        return res;
      }).catch(function () { return caches.match(req); })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(function (cached) {
      var network = fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return cached; });
      return cached || network;
    })
  );
});
