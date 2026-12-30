// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { NotificationsPage } from './NotificationsPage'
import { SessionProvider, useSession, type Viewer } from '../../lib/session'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function BellProbe() {
  const { viewer } = useSession()
  return <span data-testid="bell-count">{viewer?.unreadNotifications ?? 0}</span>
}

describe('NotificationsPage mark-read and header bell sync', () => {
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

  test('opening an unread notification marks it read and syncs header bell; already-read does not re-POST', async () => {
    let items = [
      {
        id: 'n-unread',
        kind: 'announcement',
        body: 'New CWL announcement',
        link: '/updates',
        read: false,
        createdAt: '2026-12-10T10:00:00.000Z',
      },
      {
        id: 'n-read',
        kind: 'help',
        body: 'Old help reply',
        link: '/app/help/1',
        read: true,
        createdAt: '2026-12-09T10:00:00.000Z',
      },
    ]
    const readPosts: Array<Record<string, unknown>> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      const method = (init?.method ?? 'GET').toUpperCase()

      if (url === '/api/me') {
        const unread = items.filter((item) => !item.read).length
        return jsonResponse({
          loggedIn: true,
          displayName: 'Ada',
          pictureUrl: null,
          level: 'member',
          role: 'none',
          cwlTeam: false,
          recentLogin: true,
          discordTwoFactor: false,
          unreadNotifications: unread,
        } satisfies Viewer)
      }
      if (url.startsWith('/api/notifications?page=')) {
        const unread = items.filter((item) => !item.read).length
        return jsonResponse({ items, unread, page: 1, hasMore: false })
      }
      if (url === '/api/notifications/settings') {
        return jsonResponse({ settings: {} })
      }
      if (url === '/api/notifications/read' && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { ids?: string[]; all?: boolean }
        readPosts.push(body)
        if (body.ids) {
          items = items.map((item) => (body.ids!.includes(item.id) ? { ...item, read: true } : item))
        }
        return jsonResponse({ ok: true })
      }
      return jsonResponse({}, 404)
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={['/app/notifications']}>
            <BellProbe />
            <Routes>
              <Route path="/app/notifications" element={<NotificationsPage />} />
              <Route path="/updates" element={<div data-testid="updates-page">Updates</div>} />
              <Route path="/app/help/1" element={<div data-testid="help-page">Help</div>} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    expect(container.querySelector('[data-testid="bell-count"]')?.textContent).toBe('1')

    // Click already-read notification first? Let's test unread click navigates and marks read.
    const openLinks = Array.from(container.querySelectorAll('a')).filter((a) =>
      a.textContent?.includes('Open'),
    )
    expect(openLinks).toHaveLength(2)

    // Clicking the already-read link (second item) must not fire POST /api/notifications/read.
    await act(async () => {
      openLinks[1]!.click()
    })
    expect(readPosts).toHaveLength(0)

    // Render notifications page fresh and click the unread link (first item).
    await act(async () => {
      root.render(
        <SessionProvider key="unread-click">
          <MemoryRouter key="unread-click" initialEntries={['/app/notifications']}>
            <BellProbe />
            <Routes>
              <Route path="/app/notifications" element={<NotificationsPage />} />
              <Route path="/updates" element={<div data-testid="updates-page">Updates</div>} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    const unreadLink = Array.from(container.querySelectorAll('a')).find(
      (a) => a.getAttribute('href') === '/updates',
    )!
    await act(async () => {
      unreadLink.click()
    })

    expect(readPosts).toEqual([{ ids: ['n-unread'] }])
    expect(container.querySelector('[data-testid="updates-page"]')).toBeTruthy()
    expect(container.querySelector('[data-testid="bell-count"]')?.textContent).toBe('0')
  })

  test('Mark all as read reloads session so header bell drops to 0 immediately', async () => {
    let unread = 3

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      const method = (init?.method ?? 'GET').toUpperCase()

      if (url === '/api/me') {
        return jsonResponse({
          loggedIn: true,
          displayName: 'Ada',
          pictureUrl: null,
          level: 'member',
          role: 'none',
          cwlTeam: false,
          recentLogin: true,
          discordTwoFactor: false,
          unreadNotifications: unread,
        } satisfies Viewer)
      }
      if (url.startsWith('/api/notifications?page=')) {
        return jsonResponse({
          items: [
            {
              id: 'n-1',
              kind: 'announcement',
              body: 'Alert 1',
              link: '/updates',
              read: unread === 0,
              createdAt: '2026-12-10T10:00:00.000Z',
            },
          ],
          unread,
          page: 1,
          hasMore: false,
        })
      }
      if (url === '/api/notifications/settings') {
        return jsonResponse({ settings: {} })
      }
      if (url === '/api/notifications/read' && method === 'POST') {
        unread = 0
        return jsonResponse({ ok: true })
      }
      return jsonResponse({}, 404)
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={['/app/notifications']}>
            <BellProbe />
            <Routes>
              <Route path="/app/notifications" element={<NotificationsPage />} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    expect(container.querySelector('[data-testid="bell-count"]')?.textContent).toBe('3')

    const markAllButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mark all as read'),
    ) as HTMLButtonElement
    expect(markAllButton.disabled).toBe(false)

    await act(async () => {
      markAllButton.click()
    })

    expect(container.querySelector('[data-testid="bell-count"]')?.textContent).toBe('0')
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      'All notifications marked as read.',
    )
  })
})
