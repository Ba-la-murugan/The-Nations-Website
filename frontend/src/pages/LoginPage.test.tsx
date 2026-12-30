// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { RequireSession } from '../components/gates'
import { LoginPage } from './LoginPage'
import { ProfilePage } from './app/ProfilePage'
import { SessionProvider, VISITOR, type Viewer } from '../lib/session'

const webAuthnMocks = vi.hoisted(() => ({
  browserSupportsWebAuthn: vi.fn(() => false),
  startAuthentication: vi.fn(),
}))

vi.mock('@simplewebauthn/browser', () => ({
  browserSupportsWebAuthn: webAuthnMocks.browserSupportsWebAuthn,
  startAuthentication: webAuthnMocks.startAuthentication,
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('LoginPage and ProfilePage OAuth linking flow', () => {
  let container: HTMLDivElement
  let root: Root
  const originalLocation = window.location
  const assignSpy = vi.fn()

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    assignSpy.mockReset()
    webAuthnMocks.browserSupportsWebAuthn.mockReset().mockReturnValue(false)
    webAuthnMocks.startAuthentication.mockReset()

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        ...originalLocation,
        assign: assignSpy,
      },
    })
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    vi.restoreAllMocks()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    })
  })

  test('transitions out of /login?link=1 on recent-login 401 so user can re-authenticate and return to linking', async () => {
    const startCalls: Array<{ url: string; body: Record<string, unknown> }> = []

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === '/api/me') {
        return jsonResponse({
          loggedIn: true,
          displayName: 'Ada',
          pictureUrl: null,
          level: 'member',
          role: 'none',
          cwlTeam: false,
          recentLogin: false,
          discordTwoFactor: false,
          unreadNotifications: 0,
        } satisfies Viewer)
      }
      if (url === '/api/auth/google/start') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        startCalls.push({ url, body })
        if (body.link === true) {
          return jsonResponse(
            { error: 'Log in again to do this.', reason: 'recent-login', requestId: 'req-1' },
            401,
          )
        }
        return jsonResponse({ url: 'https://accounts.google.com/o/oauth2/v2/auth?state=fresh' })
      }
      return jsonResponse({}, 404)
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={['/login?link=1&return=%2Fapp%2Fprofile']}>
            <Routes>
              <Route
                path="/login"
                element={
                  <>
                    <LoginPage />
                    <LocationProbe />
                  </>
                }
              />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    expect(container.querySelector('h1')?.textContent).toBe('Log in to link a login')

    const googleButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Log in with Google'),
    )
    expect(googleButton).toBeTruthy()

    await act(async () => {
      googleButton!.click()
    })

    // First attempt sent link: true and received 401 recent-login, transitioning
    // out of ?link=1 to a normal re-login flow targeting /login?link=1&return=...
    expect(startCalls).toEqual([
      { url: '/api/auth/google/start', body: { return: '/app/profile', link: true } },
    ])
    expect(assignSpy).not.toHaveBeenCalled()

    const currentLocation = container.querySelector('[data-testid="location"]')?.textContent ?? ''
    const parsed = new URL(currentLocation, 'https://thenations.test')
    expect(parsed.pathname).toBe('/login')
    expect(parsed.searchParams.get('reason')).toBe('recent-login')
    expect(parsed.searchParams.get('link')).toBeNull()
    expect(parsed.searchParams.get('return')).toBe('/login?link=1&return=%2Fapp%2Fprofile')
    expect(container.querySelector('h1')?.textContent).toBe('Log in')
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Log in again to do this.')

    // Clicking Google now performs a normal sign-in (link: false) returning to the link page.
    const reloginButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Log in with Google'),
    )
    await act(async () => {
      reloginButton!.click()
    })

    expect(startCalls[1]).toEqual({
      url: '/api/auth/google/start',
      body: { return: '/login?link=1&return=%2Fapp%2Fprofile', link: false },
    })
    expect(assignSpy).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?state=fresh')
    expect(fetchMock).toHaveBeenCalled()
  })

  test.each([
    'javascript:alert(1)',
    'http://accounts.google.com/o/oauth2/v2/auth',
    '//evil.test/phish',
    'data:text/html,<script>alert(1)</script>',
    '',
  ])('rejects unsafe OAuth redirect URL %s without calling window.location.assign', async (unsafeUrl) => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === '/api/me') {
        return jsonResponse({
          loggedIn: false,
          displayName: null,
          pictureUrl: null,
          level: 'guest',
          role: 'none',
          cwlTeam: false,
          recentLogin: false,
          discordTwoFactor: false,
          unreadNotifications: 0,
        } satisfies Viewer)
      }
      if (url === '/api/auth/discord/start') {
        return jsonResponse({ url: unsafeUrl })
      }
      return jsonResponse({}, 404)
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={['/login']}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    const discordButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Log in with Discord'),
    )
    expect(discordButton).toBeTruthy()

    await act(async () => {
      discordButton!.click()
    })

    expect(assignSpy).not.toHaveBeenCalled()
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Log in could not be started. Try again.',
    )
  })

  test.each([
    {
      recentLogin: false,
      expectedHref: `/login?reason=recent-login&return=${encodeURIComponent('/login?link=1&return=%2Fapp%2Fprofile')}`,
    },
    {
      recentLogin: true,
      expectedHref: '/login?link=1&return=%2Fapp%2Fprofile',
    },
  ])(
    'ProfilePage Link another login href routes via re-auth when recentLogin=$recentLogin',
    async ({ recentLogin, expectedHref }) => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
        if (url === '/api/me') {
          return jsonResponse({
            loggedIn: true,
            displayName: 'Ada',
            pictureUrl: null,
            level: 'member',
            role: 'none',
            cwlTeam: false,
            recentLogin,
            discordTwoFactor: false,
            unreadNotifications: 0,
          } satisfies Viewer)
        }
        if (url === '/api/me/accounts') return jsonResponse({ accounts: [] })
        if (url === '/api/me/logins') return jsonResponse({ logins: [] })
        if (url === '/api/me/passkeys') return jsonResponse({ passkeys: [] })
        return jsonResponse({}, 404)
      })

      await act(async () => {
        root.render(
          <SessionProvider>
            <MemoryRouter initialEntries={['/app/profile']}>
              <Routes>
                <Route path="/app/profile" element={<ProfilePage />} />
              </Routes>
            </MemoryRouter>
          </SessionProvider>,
        )
      })

      const linkAnchor = Array.from(container.querySelectorAll('a')).find((a) =>
        a.textContent?.includes('Link another login'),
      )
      expect(linkAnchor).toBeTruthy()
      expect(linkAnchor!.getAttribute('href')).toBe(expectedHref)
    },
  )

  test('awaits session reload before navigating after passkey login so protected routes do not bounce back to /login', async () => {
    webAuthnMocks.browserSupportsWebAuthn.mockReturnValue(true)
    webAuthnMocks.startAuthentication.mockResolvedValue({ id: 'cred-1', response: {} })

    let resolveReloadMe!: (response: Response) => void
    let meCalls = 0

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === '/api/me') {
        meCalls += 1
        if (meCalls === 1) return Promise.resolve(jsonResponse(VISITOR))
        return new Promise<Response>((resolve) => {
          resolveReloadMe = resolve
        })
      }
      if (url === '/api/auth/passkey/start') {
        return Promise.resolve(jsonResponse({ options: { challenge: 'abc' } }))
      }
      if (url === '/api/auth/passkey/finish') {
        return Promise.resolve(jsonResponse({ ok: true, redirect: '/app' }))
      }
      return Promise.resolve(jsonResponse({}, 404))
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={['/login']}>
            <LocationProbe />
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/app"
                element={
                  <RequireSession>
                    <div data-testid="protected-app">Welcome home</div>
                  </RequireSession>
                }
              />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    const passkeyButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Log in with a passkey'),
    ) as HTMLButtonElement
    expect(passkeyButton).toBeTruthy()

    await act(async () => {
      passkeyButton.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    // While the post-passkey /api/me reload is still in flight, LoginPage must not navigate yet.
    expect(meCalls).toBe(2)
    expect(container.querySelector('[data-testid="location"]')?.textContent).toBe('/login')

    await act(async () => {
      resolveReloadMe(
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
      await Promise.resolve()
    })

    expect(container.querySelector('[data-testid="location"]')?.textContent).toBe('/app')
    expect(container.querySelector('[data-testid="protected-app"]')?.textContent).toBe('Welcome home')
  })
})
