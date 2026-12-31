// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { CwlBoardPage } from './CwlPages'
import { SessionProvider, type Viewer } from '../../lib/session'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const MEMBER_VIEWER: Viewer = {
  loggedIn: true,
  displayName: 'Ada',
  pictureUrl: null,
  level: 'member',
  role: 'none',
  cwlTeam: false,
  recentLogin: true,
  discordTwoFactor: false,
  unreadNotifications: 0,
}

const OPEN_ROW = {
  tag: '#2PP8Q9V0',
  name: 'Nations M1',
  league: 'Master 1',
  position: 1,
  state: 'open' as const,
  spots: 30,
  filled: 26,
  month: '2026-12',
  savedAt: new Date().toISOString(),
  badgeUrl: 'https://api-assets.clashofclans.com/badges/70/nations-m1.png',
}

describe('CwlBoardPage checkedAt freshness handling', () => {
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

  test.each([null, 'not-a-timestamp'])(
    'treats missing or unparseable checkedAt (%s) as unavailable and hides spots and join links',
    async (checkedAt) => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
        if (url === '/api/me') return jsonResponse(MEMBER_VIEWER)
        if (url === '/api/members/board') {
          return jsonResponse({ rows: [OPEN_ROW], checkedAt })
        }
        return jsonResponse({}, 404)
      })

      await act(async () => {
        root.render(
          <SessionProvider>
            <MemoryRouter initialEntries={['/cwl']}>
              <Routes>
                <Route path="/cwl" element={<CwlBoardPage />} />
              </Routes>
            </MemoryRouter>
          </SessionProvider>,
        )
      })

      expect(container.querySelector('[role="status"]')?.textContent).toContain(
        'The bot is not answering right now.',
      )
      expect(container.textContent).not.toContain('4 open')
      expect(container.textContent).not.toContain('Open in game')
      expect(container.textContent).toContain('Last check: unknown')
    },
  )

  test('shows open spots and join link when checkedAt is fresh', async () => {
    const freshCheckedAt = new Date(Date.now() - 60 * 1000).toISOString()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === '/api/me') return jsonResponse(MEMBER_VIEWER)
      if (url === '/api/members/board') {
        return jsonResponse({ rows: [OPEN_ROW], checkedAt: freshCheckedAt })
      }
      return jsonResponse({}, 404)
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={['/cwl']}>
            <Routes>
              <Route path="/cwl" element={<CwlBoardPage />} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    expect(container.querySelector('[role="status"]')).toBeNull()
    expect(container.textContent).toContain('4 open')
    expect(container.textContent).toContain('Open in game')
    expect(container.querySelector('img.clash-inline-icon')?.getAttribute('src')).toContain(
      'api-assets.clashofclans.com/badges/70/nations-m1.png',
    )
  })
})
