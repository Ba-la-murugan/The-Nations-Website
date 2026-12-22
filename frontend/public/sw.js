// The Nations service worker (S22). It stores the offline page and the current
// release's built files. It never stores an /api/ answer. A new release
// replaces it and removes the old release's files.
const RELEASE = 'nations-2026-12-22'
const SHELL = [`${RELEASE}-shell`]
const CORE = ['/offline.html', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.svg']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL[0])
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !SHELL.includes(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)

  if (request.method !== 'GET') return
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return
  if (
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/node_modules/')
  ) {
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match(request).then((hit) => hit || caches.match('/offline.html')),
      ),
    )
    return
  }

  const cacheable =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/images/') ||
    url.pathname.startsWith('/fonts/') ||
    CORE.includes(url.pathname)

  if (!cacheable) return

  event.respondWith(
    caches.match(request).then(
      (hit) =>
        hit ||
        fetch(request).then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone()
            caches.open(SHELL[0]).then((cache) => cache.put(request, copy))
          }
          return response
        }),
    ),
  )
})

// S22: show push notifications and open their page when tapped.
self.addEventListener('push', (event) => {
  if (!event.data) return
  const payload = event.data.json()
  const title = typeof payload.title === 'string' ? payload.title.slice(0, 80) : 'The Nations'
  const body = typeof payload.body === 'string' ? payload.body.slice(0, 120) : ''
  const link =
    typeof payload.link === 'string' && payload.link.startsWith('/') && !payload.link.startsWith('//')
      ? payload.link
      : '/app'

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icons/icon-192.svg',
      badge: '/icons/icon-192.svg',
      data: { link },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const link = event.notification.data?.link ?? '/app'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if ('focus' in client) {
          client.navigate(link)
          return client.focus()
        }
      }
      return self.clients.openWindow(link)
    }),
  )
})
