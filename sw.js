/* 夜唱手记 · Service Worker
 * 目的：添加到主屏幕后完全离线可用
 * 策略：install 时预缓存全部静态资源；fetch 时缓存优先，网络更新
 */

const CACHE_NAME = 'yechang-v1';

const ASSETS = [
    './',
    './index.html',
    './app.js',
    './manifest.json',
    './icon-180.png',
    './icon-192.png',
    './icon-512.png',
];

self.addEventListener('install', function (event) {
    event.waitUntil(
        caches.open(CACHE_NAME).then(function (cache) {
            // 单个失败不影响整体安装
            return Promise.all(
                ASSETS.map(function (url) {
                    return cache.add(url).catch(function () { return null; });
                })
            );
        }).then(function () {
            return self.skipWaiting();
        })
    );
});

self.addEventListener('activate', function (event) {
    event.waitUntil(
        caches.keys().then(function (keys) {
            return Promise.all(
                keys.filter(function (key) { return key !== CACHE_NAME; })
                    .map(function (key) { return caches.delete(key); })
            );
        }).then(function () {
            return self.clients.claim();
        })
    );
});

self.addEventListener('fetch', function (event) {
    const req = event.request;

    // 只处理 GET
    if (req.method !== 'GET') { return; }

    // 页面导航：网络优先，失败回退到缓存首页
    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req).then(function (res) {
                const copy = res.clone();
                caches.open(CACHE_NAME).then(function (cache) { cache.put('./index.html', copy); });
                return res;
            }).catch(function () {
                return caches.match('./index.html').then(function (hit) {
                    return hit || caches.match('./');
                });
            })
        );
        return;
    }

    // 静态资源：缓存优先
    event.respondWith(
        caches.match(req).then(function (hit) {
            if (hit) { return hit; }
            return fetch(req).then(function (res) {
                if (res && res.status === 200 && res.type === 'basic') {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
                }
                return res;
            }).catch(function () {
                return caches.match('./index.html');
            });
        })
    );
});
