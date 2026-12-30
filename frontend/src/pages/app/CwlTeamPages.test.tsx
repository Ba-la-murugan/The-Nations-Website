// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { CwlBotPage, CwlResultsPage, CwlRulePage } from './CwlTeamPages'
import { LeadersAnnouncementsPage, LeadersPlayersPage } from './LeadersPages'
import { RepsWarsPage } from './RepsPages'
import { SessionProvider, type Viewer } from '../../lib/session'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const CWL_VIEWER: Viewer = {
  loggedIn: true,
  displayName: 'Lead',
  pictureUrl: null,
  level: 'member',
  role: 'none',
  cwlTeam: true,
  recentLogin: true,
  discordTwoFactor: false,
  unreadNotifications: 0,
}

function setControlValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  setter?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('CwlBotPage draft save and reset behavior', () => {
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

  test('saves pre-filled text and base link without typing, and reset clears stale typed drafts', async () => {
    let savedText: string | null = 'Custom greeting'
    let savedLink: string | null = 'https://link.clashofclans.com/en?action=OpenLayout&id=saved'
    const requests: Array<{ method: string; url: string; body?: Record<string, unknown> }> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      const method = (init?.method ?? 'GET').toUpperCase()
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined
      requests.push({ method, url, body })

      if (url === '/api/me') return jsonResponse(CWL_VIEWER)
      if (url === '/api/cwl-team/weights-link') return jsonResponse({ url: null })
      if (url === '/api/cwl-team/bot' && method === 'GET') {
        return jsonResponse({
          writable: true,
          texts: [
            { name: 'welcome', saved: savedText, starting: 'Default welcome text', changedAt: null },
            { name: 'rules', saved: null, starting: 'Default rules text', changedAt: null },
          ],
          links: [
            {
              level: 17,
              saved: savedLink,
              starting: 'https://link.clashofclans.com/en?action=OpenLayout&id=default17',
              changedAt: null,
            },
            {
              level: 16,
              saved: null,
              starting: 'https://link.clashofclans.com/en?action=OpenLayout&id=default16',
              changedAt: null,
            },
          ],
          commands: [],
        })
      }
      if (url === '/api/cwl-team/bot/texts/rules' && method === 'PUT') {
        return jsonResponse({ ok: true })
      }
      if (url === '/api/cwl-team/bot/texts/welcome' && method === 'DELETE') {
        savedText = null
        return jsonResponse({ ok: true })
      }
      if (url === '/api/cwl-team/bot/links/16' && method === 'PUT') {
        return jsonResponse({ ok: true })
      }
      if (url === '/api/cwl-team/bot/links/17' && method === 'DELETE') {
        savedLink = null
        return jsonResponse({ ok: true })
      }
      return jsonResponse({}, 404)
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={['/app/cwl-team/bot']}>
            <Routes>
              <Route path="/app/cwl-team/bot" element={<CwlBotPage />} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    // Click Save text on !rules (pre-filled from starting) without typing first.
    const saveTextButtons = Array.from(container.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Save text'),
    )
    expect(saveTextButtons).toHaveLength(2)

    await act(async () => {
      saveTextButtons[1]!.click()
    })

    expect(requests).toContainEqual({
      method: 'PUT',
      url: '/api/cwl-team/bot/texts/rules',
      body: { text: 'Default rules text' },
    })

    // Type a draft into !welcome, then Reset default — draft must clear so starting text renders.
    const welcomeTextarea = container.querySelectorAll('textarea')[0] as HTMLTextAreaElement
    await act(async () => {
      setControlValue(welcomeTextarea, 'Stale unsaved edit')
    })
    expect(welcomeTextarea.value).toBe('Stale unsaved edit')

    const resetTextButtons = Array.from(container.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Reset default'),
    )
    await act(async () => {
      resetTextButtons[0]!.click()
    })

    const confirmReset = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Reset text',
    )
    expect(confirmReset).toBeTruthy()
    await act(async () => {
      confirmReset!.click()
    })

    expect((container.querySelectorAll('textarea')[0] as HTMLTextAreaElement).value).toBe(
      'Default welcome text',
    )

    // Switch to Base links tab.
    const linksTab = Array.from(container.querySelectorAll('[role="tab"]')).find((b) =>
      b.textContent?.includes('Base links'),
    ) as HTMLButtonElement
    await act(async () => {
      linksTab.click()
    })

    // Save TH16 link without typing first -> sends starting URL instead of "".
    const saveLinkButtons = Array.from(container.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Save link'),
    )
    expect(saveLinkButtons).toHaveLength(2)
    await act(async () => {
      saveLinkButtons[1]!.click()
    })

    expect(requests).toContainEqual({
      method: 'PUT',
      url: '/api/cwl-team/bot/links/16',
      body: { url: 'https://link.clashofclans.com/en?action=OpenLayout&id=default16' },
    })

    // Type a draft into TH17 link, then Reset default -> clears stale draft back to starting link.
    const th17Input = container.querySelector(
      'input[aria-label="Town Hall 17 base link"]',
    ) as HTMLInputElement
    await act(async () => {
      setControlValue(th17Input, 'https://link.clashofclans.com/en?action=OpenLayout&id=stale')
    })
    expect(th17Input.value).toBe('https://link.clashofclans.com/en?action=OpenLayout&id=stale')

    const resetLinkButtons = Array.from(container.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Reset default'),
    )
    await act(async () => {
      resetLinkButtons[0]!.click()
    })

    const confirmLinkReset = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Reset link',
    )
    expect(confirmLinkReset).toBeTruthy()
    await act(async () => {
      confirmLinkReset!.click()
    })

    expect(
      (container.querySelector('input[aria-label="Town Hall 17 base link"]') as HTMLInputElement).value,
    ).toBe('https://link.clashofclans.com/en?action=OpenLayout&id=default17')
  })

  test('keeps typed draft intact when saving text fails with an API error', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      const method = (init?.method ?? 'GET').toUpperCase()
      if (url === '/api/me') return jsonResponse(CWL_VIEWER)
      if (url === '/api/cwl-team/weights-link') return jsonResponse({ url: null })
      if (url === '/api/cwl-team/bot') {
        return jsonResponse({
          writable: true,
          texts: [{ name: 'welcome', saved: null, starting: 'Starting text', changedAt: null }],
          links: [],
          commands: [],
        })
      }
      if (url === '/api/cwl-team/bot/texts/welcome' && method === 'PUT') {
        return jsonResponse({ error: 'Too many changes. Try again later.' }, 429)
      }
      return jsonResponse({}, 404)
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={['/app/cwl-team/bot']}>
            <Routes>
              <Route path="/app/cwl-team/bot" element={<CwlBotPage />} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement
    await act(async () => {
      setControlValue(textarea, 'Keep this draft on failure')
    })

    const saveButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save text'),
    )!
    await act(async () => {
      saveButton.click()
    })

    expect(textarea.value).toBe('Keep this draft on failure')
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Too many changes')
  })

  test.each([
    { name: 'LeadersAnnouncementsPage', path: '/app/leaders/announcements', element: <LeadersAnnouncementsPage /> },
    { name: 'LeadersPlayersPage', path: '/app/leaders/players', element: <LeadersPlayersPage /> },
    { name: 'RepsWarsPage', path: '/app/reps/wars', element: <RepsWarsPage /> },
    { name: 'CwlBotPage', path: '/app/cwl-team/bot', element: <CwlBotPage /> },
    { name: 'CwlRulePage', path: '/app/cwl-team/which-clan', element: <CwlRulePage /> },
    { name: 'CwlResultsPage', path: '/app/cwl-team/results', element: <CwlResultsPage /> },
  ])('$name redirects a logged-in Guest to /404 instead of showing the Members notice', async ({ path, element }) => {
    const guestViewer: Viewer = {
      loggedIn: true,
      displayName: 'Guest',
      pictureUrl: null,
      level: 'guest',
      role: 'none',
      cwlTeam: false,
      recentLogin: true,
      discordTwoFactor: false,
      unreadNotifications: 0,
    }

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === '/api/me') return jsonResponse(guestViewer)
      return jsonResponse({}, 404)
    })

    function LocationProbe() {
      const location = useLocation()
      return <output data-testid="location">{location.pathname}</output>
    }

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={[path]}>
            <LocationProbe />
            <Routes>
              <Route path={path} element={element} />
              <Route path="/404" element={<div data-testid="not-found">404</div>} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    expect(container.querySelector('[data-testid="location"]')?.textContent).toBe('/404')
    expect(container.querySelector('[data-testid="not-found"]')).toBeTruthy()
    expect(container.textContent).not.toContain('Link your Clash of Clans account to unlock this page')
  })
})
