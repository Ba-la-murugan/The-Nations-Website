// The Nations service worker (S22). It stores the offline page and the current
// release's built files. It never stores an /api/ answer. A new release
// replaces it and removes the old release's files.
const RELEASE = 'nations-2026-12-30'
const SHELL = [`${RELEASE}-shell`]
const CORE = [
  '/offline.html',
  '/offline.css',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.svg',
]

function safeSameOriginPath(raw) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 300) return '/app'
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/app'
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw)) return '/app'
  try {
    const parsed = new URL(raw, self.location.origin)
    return parsed.origin === self.location.origin
      ? `${parsed.pathname}${parsed.search}${parsed.hash}`
      : '/app'
  } catch {
    return '/app'
  }
}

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
      .then((keys) =>
        Promise.all(keys.filter((key) => !SHELL.includes(key)).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)

  if (request.method !== 'GET') return
  if (url.origin !== self.location.origin) return
  if (url.pathname === '/api' || url.pathname.startsWith('/api/') || url.pathname === '/band') {
    return
  }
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

  let payload = null
  try {
    const parsed = event.data.json()
    if (typeof parsed === 'object' && parsed !== null) payload = parsed
  } catch {
    payload = { title: 'The Nations', body: event.data.text(), link: '/app' }
  }
  if (!payload) return

  const title = typeof payload.title === 'string' ? payload.title.slice(0, 80) : 'The Nations'
  const body = typeof payload.body === 'string' ? payload.body.slice(0, 120) : ''
  const link = safeSameOriginPath(payload.link)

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
  const link = safeSameOriginPath(event.notification.data?.link)

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: false }).then((windows) => {
      for (const client of windows) {
        if ('focus' in client && 'navigate' in client) {
          return client.navigate(link).then(
            () => client.focus(),
            () => self.clients.openWindow(link),
          )
        }
      }
      return self.clients.openWindow(link)
    }),
  )
})
