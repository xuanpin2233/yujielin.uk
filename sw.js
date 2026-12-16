// 只在旧版 BA 主页的 Service Worker 升级时清理它自己的缓存。
const legacyCaches = new Set([
  'music-api-cache', 'cdn-cache', 'l2d-meta-cache',
  'static-assets-cache', 'static-assets-cache-v2'
])
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys()
      const owned = keys.filter((key) => legacyCaches.has(key) ||
        (key.startsWith('workbox-precache-') && key.endsWith('-' + self.registration.scope)))
      await Promise.all(owned.map((key) => caches.delete(key)))
    } finally {
      await self.registration.unregister()
    }
  })())
})
