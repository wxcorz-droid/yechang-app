/* 夜唱手记 · Service Worker
 *
 * 设计目标：
 * 1. 离线可用 —— 断网也能打开、能记录
 * 2. 自动更新 —— 你更新了代码，手机下次联网打开就会拿到新版，不用手动清缓存
 * 3. 绝不碰数据 —— 只缓存页面文件（HTML/JS/图标），localStorage 里的记录与服务无关
 *
 * 策略：
 * - 页面导航（HTML）：网络优先，拿到就更新缓存；离线才用缓存
 * - 其他静态资源：先看缓存，同时后台向网络要一份新的并存起来（stale-while-revalidate）
 *   这样既能秒开，又能在下一次打开时用上最新代码
 */

const CACHE_NAME = 'studio-yechang-v20261221';

const ASSETS = [
    './',
    './index.html',
    './app.js?v=1220',
    './manifest.json',
    './icon-180.png',
    './icon-192.png',
    './icon-512.png',
];

self.addEventListener('install', function (event) {
    event.waitUntil(
        caches.open(CACHE_NAME).then(function (cache) {
            return Promise.all(
                ASSETS.map(function (url) {
                    // 加 cache: reload 绕过 HTTP 缓存，确保拿到真正的最新文件
                    return cache.add(new Request(url, { cache: 'reload' })).catch(function () { return null; });
                })
            );
        }).then(function () {
            // 新版本立即接管，不等旧页面关闭
            return self.skipWaiting();
        })
    );
});

self.addEventListener('activate', function (event) {
    event.waitUntil(
        caches.keys().then(function (keys) {
            // 清掉所有旧版本缓存
            return Promise.all(
                keys.filter(function (key) { return key.startsWith('studio-yechang-v') && key !== CACHE_NAME; })
                    .map(function (key) { return caches.delete(key); })
            );
        }).then(function () {
            return self.clients.claim();
        })
    );
});

self.addEventListener('fetch', function (event) {
    const req = event.request;

    if (req.method !== 'GET') { return; }

    const url = new URL(req.url);
    // 只处理同源请求，外部资源直接放过
    if (url.origin !== self.location.origin) { return; }

    // ---------- 页面导航：网络优先 ----------
    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req)
                .then(function (res) {
                    if (res && res.status === 200) {
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then(function (cache) {
                            cache.put('./index.html', copy);
                        });
                    }
                    return res;
                })
                .catch(function () {
                    // 离线：用缓存的首页
                    return caches.match('./index.html').then(function (hit) {
                        return hit || caches.match('./');
                    });
                })
        );
        return;
    }

    // ---------- 静态资源：缓存优先 + 后台更新 ----------
    event.respondWith(
        caches.match(req).then(function (hit) {
            const networkUpdate = fetch(req)
                .then(function (res) {
                    if (res && res.status === 200) {
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then(function (cache) {
                            cache.put(req, copy);
                        });
                    }
                    return res;
                })
                .catch(function () { return null; });

            if (hit) {
                // 有缓存就立刻返回，同时后台静默更新
                event.waitUntil(networkUpdate);
                return hit;
            }

            return networkUpdate.then(function (res) {
                if (res) { return res; }
                // 离线且没缓存：退回首页
                return caches.match('./index.html');
            });
        })
    );
});

// 收到页面发来的「立即更新」指令时，跳过等待
self.addEventListener('message', function (event) {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

