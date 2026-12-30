import { describe, expect, test } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import manifestText from '../../public/manifest.webmanifest?raw'
import serviceWorker from '../../public/sw.js?raw'
import offlinePage from '../../public/offline.html?raw'
import icon192 from '../../public/icons/icon-192.svg?raw'
import icon512 from '../../public/icons/icon-512.svg?raw'
import { InstallPrompt, iosDevice } from '../components/InstallPrompt'

// S22's checks: the manifest, the service worker, the offline page and the
// install prompt. The files are read from the frontend folder itself, so a
// broken manifest or a service worker that stores /api/ fails here.

const icons: Record<string, string> = {
  '/icons/icon-192.svg': icon192,
  '/icons/icon-512.svg': icon512,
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

  test('every icon it names exists and is the logo SVG', () => {
    const listed = manifest.icons as Array<{ src: string; sizes: string; type: string }>

    expect(listed.map((icon) => icon.sizes)).toEqual(['192x192', '512x512'])

    for (const icon of listed) {
      expect(icon.type).toBe('image/svg+xml')

      const svg = icons[icon.src]
      expect(svg).toBeTruthy()
      expect(svg).toContain('<svg')
      expect(svg).toContain('viewBox="0 0 64 64"')
      expect(svg).toContain('aria-label="The Nations"')
    }
  })
})

describe('the service worker', () => {
  test('installs the offline page and the icons, and removes an older release', () => {
    expect(serviceWorker).toContain("self.addEventListener('install'")
    expect(serviceWorker).toContain("'/offline.html'")
    expect(serviceWorker).toContain("'/offline.css'")
    expect(serviceWorker).toContain('/icons/icon-192.svg')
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
