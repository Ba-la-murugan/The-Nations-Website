// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { useApi } from './useApi'
import {
  SessionProvider,
  VISITOR,
  logoutSession,
  useSession,
  type Viewer,
} from './session'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function ApiProbe({ path }: { path: string | null }) {
  const { data, error, loading, reload } = useApi<{ label: string }>(path)
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="data">{data?.label ?? ''}</span>
      <span data-testid="error">{error?.message ?? ''}</span>
      <button type="button" onClick={reload}>
        Reload
      </button>
    </div>
  )
}

function SessionProbe() {
  const { viewer, loading, error, reload } = useSession()
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="logged-in">{String(viewer?.loggedIn ?? false)}</span>
      <span data-testid="name">{viewer?.displayName ?? ''}</span>
      <span data-testid="error">{error?.message ?? ''}</span>
      <button type="button" onClick={reload}>
        Reload session
      </button>
    </div>
  )
}

describe('useApi and SessionProvider lifecycle', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    vi.restoreAllMocks()
  })

  test('useApi skips fetching when path is null and aborts stale in-flight requests on path change or unmount', async () => {
    const signals: AbortSignal[] = []
    const first = deferred<Response>()
    const second = deferred<Response>()

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (init?.signal) signals.push(init.signal)
      if (url === '/api/slow') return first.promise
      if (url === '/api/fast') return second.promise
      return Promise.resolve(jsonResponse({}, 404))
    })

    // Null path does not fetch.
    await act(async () => {
      root.render(<ApiProbe path={null} />)
    })
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(container.querySelector('[data-testid="loading"]')?.textContent).toBe('false')

    // Start /api/slow, then switch to /api/fast before /api/slow resolves.
    await act(async () => {
      root.render(<ApiProbe path="/api/slow" />)
    })
    expect(signals).toHaveLength(1)
    expect(signals[0]!.aborted).toBe(false)

    await act(async () => {
      root.render(<ApiProbe path="/api/fast" />)
    })
    expect(signals[0]!.aborted).toBe(true)
    expect(signals).toHaveLength(2)

    await act(async () => {
      second.resolve(jsonResponse({ label: 'fresh' }))
      await second.promise
    })
    expect(container.querySelector('[data-testid="data"]')?.textContent).toBe('fresh')

    // Late resolution from the aborted request must never overwrite newer state.
    await act(async () => {
      first.resolve(jsonResponse({ label: 'stale' }))
      await first.promise
    })
    expect(container.querySelector('[data-testid="data"]')?.textContent).toBe('fresh')

    // Reloading starts a new request that aborts cleanly on unmount.
    const third = deferred<Response>()
    fetchSpy.mockImplementationOnce((_input, init) => {
      if (init?.signal) signals.push(init.signal)
      return third.promise
    })
    await act(async () => {
      ;(container.querySelector('button') as HTMLButtonElement).click()
    })
    expect(signals[2]!.aborted).toBe(false)

    await act(async () => {
      root.unmount()
    })
    expect(signals[2]!.aborted).toBe(true)
    // Re-create root so afterEach unmount stays harmless.
    root = createRoot(container)
  })

  test('SessionProvider transitions from loaded viewer to error fallback VISITOR and reloads cleanly', async () => {
    let calls = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url !== '/api/me') return jsonResponse({}, 404)
      calls += 1
      if (calls === 1) {
        return jsonResponse({
          loggedIn: true,
          displayName: 'Ada',
          pictureUrl: null,
          level: 'member',
          role: 'none',
          cwlTeam: false,
          recentLogin: true,
          discordTwoFactor: false,
          unreadNotifications: 2,
        } satisfies Viewer)
      }
      return jsonResponse({ error: 'Database offline.' }, 503)
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <SessionProbe />
        </SessionProvider>,
      )
    })

    expect(container.querySelector('[data-testid="loading"]')?.textContent).toBe('false')
    expect(container.querySelector('[data-testid="logged-in"]')?.textContent).toBe('true')
    expect(container.querySelector('[data-testid="name"]')?.textContent).toBe('Ada')

    await act(async () => {
      ;(container.querySelector('button') as HTMLButtonElement).click()
    })

    expect(container.querySelector('[data-testid="logged-in"]')?.textContent).toBe(
      String(VISITOR.loggedIn),
    )
    expect(container.querySelector('[data-testid="error"]')?.textContent).toBe('Database offline.')
  })

  test('SessionProvider reload() returns a Promise that resolves only after /api/me finishes updating state', async () => {
    let latestReload: (() => Promise<void>) | null = null
    const secondMe = deferred<Response>()
    let calls = 0

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url !== '/api/me') return Promise.resolve(jsonResponse({}, 404))
      calls += 1
      if (calls === 1) return Promise.resolve(jsonResponse(VISITOR))
      return secondMe.promise
    })

    function ReloadCapture() {
      const { viewer, reload } = useSession()
      latestReload = reload
      return <span data-testid="logged-in">{String(viewer?.loggedIn ?? false)}</span>
    }

    await act(async () => {
      root.render(
        <SessionProvider>
          <ReloadCapture />
        </SessionProvider>,
      )
    })

    expect(container.querySelector('[data-testid="logged-in"]')?.textContent).toBe('false')

    let settled = false
    let reloadPromise!: Promise<void>
    await act(async () => {
      reloadPromise = latestReload!().then(() => {
        settled = true
      })
    })
    expect(settled).toBe(false)

    await act(async () => {
      secondMe.resolve(
        jsonResponse({
          loggedIn: true,
          displayName: 'Ada',
          pictureUrl: null,
          level: 'member',
          role: 'none',
          cwlTeam: false,
          recentLogin: true,
          discordTwoFactor: false,
          unreadNotifications: 0,
        } satisfies Viewer),
      )
      await reloadPromise
    })

    expect(settled).toBe(true)
    expect(container.querySelector('[data-testid="logged-in"]')?.textContent).toBe('true')
  })

  test('logoutSession cleans up active browser push subscription before calling /api/auth/logout', async () => {
    const events: string[] = []
    const unsubscribe = vi.fn(async () => {
      events.push('unsubscribe')
      return true
    })

    const originalSw = navigator.serviceWorker
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: async () => ({
          pushManager: {
            getSubscription: async () => ({
              endpoint: 'https://fcm.googleapis.com/fcm/send/shared-browser',
              unsubscribe,
            }),
          },
        }),
      },
    })

    try {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
        const method = (init?.method ?? 'GET').toUpperCase()
        events.push(`${method} ${url}`)
        return jsonResponse({ ok: true })
      })

      await logoutSession(false)

      expect(events).toEqual([
        'DELETE /api/push/subscriptions',
        'unsubscribe',
        'POST /api/auth/logout',
      ])
      expect(unsubscribe).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: originalSw,
      })
    }
  })

  test('logoutSession still completes logout even if browser service worker lookup throws', async () => {
    const originalSw = navigator.serviceWorker
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: async () => {
          throw new Error('blocked by browser')
        },
      },
    })

    try {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(jsonResponse({ ok: true }))

      await logoutSession(true)

      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/auth/logout-everywhere',
        expect.objectContaining({ method: 'POST' }),
      )
    } finally {
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: originalSw,
      })
    }
  })
})
