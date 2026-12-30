// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { HomePage } from './HomePage'
import { ClansPage } from './ClansPage'
import { SessionProvider, VISITOR } from '../lib/session'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const SAMPLE_CLAN = {
  tag: '#QPGPQ0RP',
  name: 'The Nations Blast',
  members: 48,
  warState: 'inWar' as const,
  warStateLabel: 'Battle day',
  warEndTime: null,
  description: 'Official FWA clan.',
  badgeUrl: null,
  leader: 'Chief',
  coLeaders: ['Ada'],
}

describe('HomePage and ClansPage live vs stale clan data states', () => {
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

  test('shows stale / unavailable state instead of Live when cached data is older than 1 hour', async () => {
    const weekOld = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === '/api/me') return jsonResponse(VISITOR)
      if (url === '/api/public/overview') {
        return jsonResponse({ clans: 6, fetchedAt: weekOld, live: false })
      }
      if (url === '/api/public/clans') {
        // Even if a stale payload had live: true with a week-old timestamp, frontend guards against it.
        return jsonResponse({ clans: [SAMPLE_CLAN], fetchedAt: weekOld, live: true })
      }
      return jsonResponse({}, 404)
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route path="/" element={<HomePage />} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      'Live clan data is unavailable right now.',
    )
    expect(container.textContent).not.toContain('48/50')

    await act(async () => {
      root.render(
        <SessionProvider key="clans">
          <MemoryRouter key="clans" initialEntries={['/clans']}>
            <Routes>
              <Route path="/clans" element={<ClansPage />} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    const statusText = container.querySelector('[role="status"]')?.textContent ?? ''
    expect(statusText).toContain('Live data is unavailable right now.')
    expect(statusText).toContain('Showing cached clan data from')
    expect(statusText).not.toContain('Live data from the game.')
  })

  test('shows Live state and member counts when data is fresh within 1 hour', async () => {
    const fresh = new Date(Date.now() - 5 * 60 * 1000).toISOString()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === '/api/me') return jsonResponse(VISITOR)
      if (url === '/api/public/overview') {
        return jsonResponse({ clans: 6, members: 288, fetchedAt: fresh, live: true })
      }
      if (url === '/api/public/clans') {
        return jsonResponse({ clans: [SAMPLE_CLAN], fetchedAt: fresh, live: true })
      }
      return jsonResponse({}, 404)
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route path="/" element={<HomePage />} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    expect(container.querySelector('[role="status"]')).toBeNull()
    expect(container.textContent).toContain('288')
    expect(container.textContent).toContain('48/50')

    await act(async () => {
      root.render(
        <SessionProvider key="clans">
          <MemoryRouter key="clans" initialEntries={['/clans']}>
            <Routes>
              <Route path="/clans" element={<ClansPage />} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    expect(container.querySelector('[role="status"]')?.textContent).toBe('Live data from the game.')
  })
})
