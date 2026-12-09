// 離線快取：第一次開啟後，沒有網路也能辨識
const CACHE = 'banana-ripeness-v8';
const FILES = [
  './', './index.html', './manifest.json', './css/style.css',
  './js/i18n.js', './js/features.js', './js/classifiers.js', './js/app.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// 網路優先（拿到新版就更新快取），離線時用快取。
// cache: 'no-cache' 讓瀏覽器每次都向伺服器確認，避免 GitHub Pages 的 10 分鐘 HTTP 快取
// 造成新舊 JS 檔混在一起。
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
