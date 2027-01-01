import { describe, expect, test } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
// @ts-expect-error -- frontend types are browser-only; this test runs in Node under Vitest
import { readFileSync } from 'node:fs'
import manifestText from '../../public/manifest.webmanifest?raw'
import serviceWorker from '../../public/sw.js?raw'
import offlinePage from '../../public/offline.html?raw'
import { InstallPrompt, iosDevice } from '../components/InstallPrompt'

// S22's checks: the manifest, the service worker, the offline page and the
// install prompt. The files are read from the frontend folder itself, so a
// broken manifest or a service worker that stores /api/ fails here.

function readManifestIcon(src: string): Uint8Array {
  return readFileSync(new URL(`../../public${src}`, import.meta.url))
}

function pngDimensions(png: Uint8Array): [number, number] {
  const width = ((png[16] << 24) | (png[17] << 16) | (png[18] << 8) | png[19]) >>> 0
  const height = ((png[20] << 24) | (png[21] << 16) | (png[22] << 8) | png[23]) >>> 0
  return [width, height]
}

describe('the manifest', () => {
  const manifest = JSON.parse(manifestText) as Record<string, unknown>

  test('names the site, starts at the dashboard and runs standalone', () => {
    expect(manifest.name).toBe('The Nations')
    expect(manifest.short_name).toBe('Nations')
    expect(manifest.start_url).toBe('/app')
    expect(manifest.scope).toBe('/')
    expect(manifest.display).toBe('standalone')
  })

  test('the colours are the dark theme\'s page colour', () => {
    // tokens.css's dark --color-page (DESIGN.md, T-P0-10). The manifest cannot
    // use a CSS variable, so the value is repeated here on purpose.
    expect(manifest.theme_color).toBe('#000000')
    expect(manifest.background_color).toBe('#000000')
  })

  test('every icon it names exists and is a brand PNG at the declared size', () => {
    const listed = manifest.icons as Array<{ src: string; sizes: string; type: string }>

    expect(listed.map((icon) => icon.sizes)).toEqual(['192x192', '512x512'])

    for (const icon of listed) {
      expect(icon.type).toBe('image/png')

      const png = readManifestIcon(icon.src)
      expect(Array.from(png.subarray(0, 4))).toEqual([137, 80, 78, 71])
      expect(pngDimensions(png)).toEqual(icon.sizes.split('x').map(Number))
    }
  })
})

describe('the service worker', () => {
  test('installs the offline page and the icons, and removes an older release', () => {
    expect(serviceWorker).toContain("self.addEventListener('install'")
    expect(serviceWorker).toContain("'/offline.html'")
    expect(serviceWorker).toContain("'/offline.css'")
    expect(serviceWorker).toContain('/icons/icon-192.png')
    expect(serviceWorker).toContain('caches.delete')
    expect(serviceWorker).toContain('self.skipWaiting()')
    expect(serviceWorker).toContain('self.clients.claim()')
  })

  test('never stores an /api/ answer', () => {
    expect(serviceWorker).toContain("url.pathname.startsWith('/api/')")
    // The check comes before any cache work.
    expect(serviceWorker.indexOf("url.pathname.startsWith('/api/')")).toBeLessThan(
      serviceWorker.indexOf('caches.match'),
    )
  })

  test('an unvisited page without a connection gets the offline page', () => {
    expect(serviceWorker).toContain("request.mode === 'navigate'")
    expect(serviceWorker).toContain("caches.match('/offline.html')")
  })

  test('shows a push notification and opens only safe same-origin pages when tapped', async () => {
    const listeners = new Map<string, (event: Record<string, unknown>) => void>()
    const shown: Array<{ title: string; options: { body: string; data: { link: string } } }> = []
    const opened: string[] = []

    const selfMock = {
      location: new URL('https://thenations.justvolpe.dev/sw.js'),
      skipWaiting: () => Promise.resolve(),
      clients: {
        claim: () => Promise.resolve(),
        matchAll: () => Promise.resolve([]),
        openWindow: (url: string) => {
          opened.push(url)
          return Promise.resolve()
        },
      },
      registration: {
        showNotification: (
          title: string,
          options: { body: string; data: { link: string } },
        ) => {
          shown.push({ title, options })
          return Promise.resolve()
        },
      },
      addEventListener: (type: string, handler: (event: Record<string, unknown>) => void) => {
        listeners.set(type, handler)
      },
    }

    const runSw = Function('self', 'caches', 'fetch', serviceWorker) as (
      selfArg: unknown,
      cachesArg: unknown,
      fetchArg: unknown,
    ) => void
    runSw(
      selfMock,
      {
        open: () => Promise.resolve(),
        keys: () => Promise.resolve([]),
        match: () => Promise.resolve(null),
      },
      () => Promise.reject(new Error('offline')),
    )

    const pushHandler = listeners.get('push')
    const clickHandler = listeners.get('notificationclick')
    expect(pushHandler).toBeTypeOf('function')
    expect(clickHandler).toBeTypeOf('function')

    const firePush = async (rawData: { json: () => unknown; text: () => string }) => {
      let pending: Promise<unknown> = Promise.resolve()
      pushHandler!({
        data: rawData,
        waitUntil: (p: Promise<unknown>) => {
          pending = p
        },
      })
      await pending
      return shown[shown.length - 1]!
    }

    const safePush = await firePush({
      json: () => ({ title: 'Help Desk', body: 'New reply', link: '/app/help/42?tab=1#top' }),
      text: () => '',
    })
    expect(safePush.options.data.link).toBe('/app/help/42?tab=1#top')

    for (const unsafeLink of [
      '//evil.test/phish',
      '/\\evil.test/phish',
      'https://evil.test/phish',
      'javascript:alert(1)',
      '/app\u0000/bad',
      '',
    ]) {
      const blocked = await firePush({
        json: () => ({ title: 'Alert', body: 'Tap', link: unsafeLink }),
        text: () => '',
      })
      expect(blocked.options.data.link).toBe('/app')

      let clickPending: Promise<unknown> = Promise.resolve()
      clickHandler!({
        notification: { close: () => {}, data: { link: unsafeLink } },
        waitUntil: (p: Promise<unknown>) => {
          clickPending = p
        },
      })
      await clickPending
      expect(opened[opened.length - 1]).toBe('/app')
    }

    // Malformed non-JSON push payloads fall back cleanly instead of throwing.
    const fallbackPush = await firePush({
      json: () => {
        throw new SyntaxError('invalid json')
      },
      text: () => 'Plain text alert',
    })
    expect(fallbackPush.title).toBe('The Nations')
    expect(fallbackPush.options.body).toBe('Plain text alert')
    expect(fallbackPush.options.data.link).toBe('/app')
  })

  test('fetch routing never intercepts /api/, serves offline fallback on navigation failure, and caches only ok basic assets', async () => {
    const listeners = new Map<string, (event: Record<string, unknown>) => void>()
    const cacheStore = new Map<string, Response>()
    const putCalls: string[] = []

    const cacheMock = {
      addAll: () => Promise.resolve(),
      put: (req: { url: string }, res: Response) => {
        putCalls.push(req.url)
        cacheStore.set(req.url, res)
        return Promise.resolve()
      },
    }

    const cachesMock = {
      open: () => Promise.resolve(cacheMock),
      keys: () => Promise.resolve([]),
      delete: () => Promise.resolve(true),
      match: (req: string | { url: string }) => {
        const key = typeof req === 'string' ? req : req.url
        return Promise.resolve(cacheStore.get(key) ?? null)
      },
    }

    const offlineResponse = new Response('<html>offline</html>', { status: 200 })
    cacheStore.set('/offline.html', offlineResponse)

    let fetchImpl: (req: { url: string }) => Promise<Response> = () =>
      Promise.reject(new Error('offline'))

    const selfMock = {
      location: new URL('https://thenations.justvolpe.dev/sw.js'),
      skipWaiting: () => Promise.resolve(),
      clients: {
        claim: () => Promise.resolve(),
        matchAll: () => Promise.resolve([]),
        openWindow: () => Promise.resolve(),
      },
      registration: {
        showNotification: () => Promise.resolve(),
      },
      addEventListener: (type: string, handler: (event: Record<string, unknown>) => void) => {
        listeners.set(type, handler)
      },
    }

    const runSw = Function('self', 'caches', 'fetch', serviceWorker) as (
      selfArg: unknown,
      cachesArg: unknown,
      fetchArg: unknown,
    ) => void
    runSw(selfMock, cachesMock, (req: { url: string }) => fetchImpl(req))

    const fetchHandler = listeners.get('fetch')
    expect(fetchHandler).toBeTypeOf('function')

    function dispatchFetch(request: { url: string; method?: string; mode?: string }) {
      let responded: Promise<Response | null> | null = null
      fetchHandler!({
        request: { method: 'GET', mode: 'cors', ...request },
        respondWith: (p: Promise<Response | null>) => {
          responded = p
        },
      })
      return responded
    }

    // Never intercepts /api/, /api, /band, non-GET, or cross-origin requests.
    for (const bypass of [
      { url: 'https://thenations.justvolpe.dev/api/me' },
      { url: 'https://thenations.justvolpe.dev/api' },
      { url: 'https://thenations.justvolpe.dev/band' },
      { url: 'https://thenations.justvolpe.dev/assets/app.js', method: 'POST' },
      { url: 'https://evil.test/assets/app.js' },
    ]) {
      expect(dispatchFetch(bypass)).toBeNull()
    }

    // Navigation failure falls back to cached /offline.html.
    const offlineNav = dispatchFetch({
      url: 'https://thenations.justvolpe.dev/app/help',
      mode: 'navigate',
    })
    expect(offlineNav).not.toBeNull()
    expect(await offlineNav).toBe(offlineResponse)

    // Navigation success returns live network response without hitting offline fallback.
    const liveNav = new Response('<html>live</html>', { status: 200 })
    fetchImpl = () => Promise.resolve(liveNav)
    const onlineNav = dispatchFetch({
      url: 'https://thenations.justvolpe.dev/app/help',
      mode: 'navigate',
    })
    expect(await onlineNav).toBe(liveNav)

    // Cacheable static asset with ok + basic response is cached and served from cache next time.
    const assetResponse = {
      ok: true,
      type: 'basic',
      clone: () => new Response('console.log(1)', { status: 200 }),
    } as unknown as Response
    fetchImpl = () => Promise.resolve(assetResponse)
    const firstAsset = await dispatchFetch({
      url: 'https://thenations.justvolpe.dev/assets/app.js',
    })
    expect(firstAsset).toBe(assetResponse)
    await Promise.resolve()
    expect(putCalls).toContain('https://thenations.justvolpe.dev/assets/app.js')

    // Non-ok asset response is never stored in cache.
    const errorAsset = {
      ok: false,
      type: 'basic',
      clone: () => new Response('err', { status: 500 }),
    } as unknown as Response
    fetchImpl = () => Promise.resolve(errorAsset)
    await dispatchFetch({
      url: 'https://thenations.justvolpe.dev/assets/broken.js',
    })
    await Promise.resolve()
    expect(putCalls).not.toContain('https://thenations.justvolpe.dev/assets/broken.js')
  })

  test('notificationclick navigates and focuses an existing open window instead of opening a new tab', async () => {
    const listeners = new Map<string, (event: Record<string, unknown>) => void>()
    const opened: string[] = []
    const navigated: string[] = []
    const focused: number[] = []
    let shouldFailNavigate = false

    const existingClient = {
      navigate: (url: string) => {
        navigated.push(url)
        return shouldFailNavigate ? Promise.reject(new Error('cannot navigate')) : Promise.resolve()
      },
      focus: () => {
        focused.push(1)
        return Promise.resolve()
      },
    }

    const selfMock = {
      location: new URL('https://thenations.justvolpe.dev/sw.js'),
      skipWaiting: () => Promise.resolve(),
      clients: {
        claim: () => Promise.resolve(),
        matchAll: () => Promise.resolve([existingClient]),
        openWindow: (url: string) => {
          opened.push(url)
          return Promise.resolve()
        },
      },
      registration: {
        showNotification: () => Promise.resolve(),
      },
      addEventListener: (type: string, handler: (event: Record<string, unknown>) => void) => {
        listeners.set(type, handler)
      },
    }

    const runSw = Function('self', 'caches', 'fetch', serviceWorker) as (
      selfArg: unknown,
      cachesArg: unknown,
      fetchArg: unknown,
    ) => void
    runSw(
      selfMock,
      {
        open: () => Promise.resolve(),
        keys: () => Promise.resolve([]),
        match: () => Promise.resolve(null),
      },
      () => Promise.reject(new Error('offline')),
    )

    const clickHandler = listeners.get('notificationclick')!

    let closedCount = 0
    const fireClick = async (link: string) => {
      let pending: Promise<unknown> = Promise.resolve()
      clickHandler({
        notification: {
          close: () => {
            closedCount += 1
          },
          data: { link },
        },
        waitUntil: (p: Promise<unknown>) => {
          pending = p
        },
      })
      await pending
    }

    await fireClick('/app/help/9')
    expect(closedCount).toBe(1)
    expect(navigated).toEqual(['/app/help/9'])
    expect(focused).toHaveLength(1)
    expect(opened).toEqual([])

    // Unsafe links are sanitized to /app before navigating the existing tab.
    await fireClick('https://evil.test/phish')
    expect(navigated).toEqual(['/app/help/9', '/app'])
    expect(focused).toHaveLength(2)
    expect(opened).toEqual([])

    // If navigate() rejects on the existing client, falls back to openWindow().
    shouldFailNavigate = true
    await fireClick('/cwl')
    expect(opened).toEqual(['/cwl'])
  })
})

test('the offline page says what S22 asks, in plain words', () => {
  expect(offlinePage).toContain('offline')
  expect(offlinePage).toContain('The Nations needs a connection for this page.')
  expect(offlinePage).toContain('lang="en"')
})

describe('the install prompt', () => {
  test('only iPhone and iPad Safari get the Share steps', () => {
    expect(iosDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1')).toBe(true)
    expect(iosDevice('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Safari/604.1')).toBe(true)
    expect(iosDevice('Mozilla/5.0 (iPhone) CriOS/120.0')).toBe(false)
    expect(iosDevice('Mozilla/5.0 (Linux; Android 14) Chrome/120.0')).toBe(false)
  })

  test('a browser that has not offered the install shows nothing', () => {
    // The node test run has no `window`, so the prompt has nothing to show.
    expect(renderToStaticMarkup(<InstallPrompt />)).toBe('')
  })
})
