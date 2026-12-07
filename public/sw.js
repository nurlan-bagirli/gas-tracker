const CACHE = 'gas-tracker-shell-v1'
const SHELL = ['./', './manifest.webmanifest', './icon.svg']
self.addEventListener('install', event => { event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL))); self.skipWaiting() })
self.addEventListener('activate', event => { event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))); self.clients.claim() })
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return
  // Cache only the app shell. Never cache authenticated API or private receipt data.
  if (/\/rest\/|\/auth\/|\/storage\//.test(url.pathname)) return
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request).then(hit => hit || caches.match('./'))))
})