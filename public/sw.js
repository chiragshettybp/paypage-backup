// PayPage service worker.
//
// The previous version cached every response and served `/index.html` from the
// cache forever. After a new deploy the browser kept loading the OLD shell,
// which referenced hashed JS files that no longer existed — the app never
// booted and the page looked blank.
//
// Strategy now:
//   - App-shell navigations: network-first (so a fresh deploy is picked up
//     immediately), falling back to the cached shell only when offline.
//   - Everything else same-origin: stale-while-revalidate (fast, self-updating).
//   - Cross-origin (Supabase, fonts, etc.) is never intercepted.
const CACHE_NAME = 'paypage-cache-v2'
const APP_SHELL = '/index.html'
const PRECACHE_URLS = ['/', APP_SHELL, '/manifest.json', '/favicon.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

function putInCache(request, response) {
  const copy = response.clone()
  caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {})
}

self.addEventListener('fetch', (event) => {
  const { request } = event

  if (request.method !== 'GET') return
  if (new URL(request.url).origin !== self.location.origin) return

  // Navigations always try the network first so deploys are never stuck behind
  // a stale cache. Offline (or a network failure) falls back to the shell.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) putInCache(APP_SHELL, response)
          return response
        })
        .catch(() =>
          caches.match(APP_SHELL).then((cached) => cached ?? caches.match('/').then((root) => root ?? Response.error())),
        ),
    )
    return
  }

  // Static assets: serve cached instantly, refresh in the background.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') putInCache(request, response)
          return response
        })
        .catch(() => cached ?? Response.error())
      return cached ?? network
    }),
  )
})
