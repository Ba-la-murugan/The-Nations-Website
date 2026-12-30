// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { AdminRolesPage, AdminUsersPage } from './AdminPages'
import { SessionProvider, type Viewer } from '../../lib/session'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const ADMIN_VIEWER: Viewer = {
  loggedIn: true,
  displayName: 'Admin',
  pictureUrl: null,
  level: 'admin',
  role: 'admin',
  cwlTeam: true,
  recentLogin: true,
  discordTwoFactor: false,
  unreadNotifications: 0,
}

function setInputValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('AdminUsersPage and AdminRolesPage search and pagination', () => {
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

  test('AdminUsersPage does not fetch while typing, submits search, clears cleanly, and labels pager Previous/Next', async () => {
    const userUrls: string[] = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === '/api/me') return jsonResponse(ADMIN_VIEWER)
      if (url === '/api/cwl-team/weights-link' || url === '/api/reps/clan-weights-link') {
        return jsonResponse({ url: null })
      }
      if (url.startsWith('/api/admin/users?')) {
        userUrls.push(url)
        const page = Number(new URL(url, 'https://thenations.test').searchParams.get('page') ?? '1')
        return jsonResponse({
          users: [
            {
              id: `u-${page}`,
              displayName: `User ${page}`,
              role: 'none',
              cwlTeam: false,
              level: 'member',
              providers: ['discord'],
              accounts: ['#P0PYQ8R2'],
              lastSeenAt: null,
            },
          ],
          page,
          hasMore: page === 1,
        })
      }
      return jsonResponse({}, 404)
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={['/app/admin/users']}>
            <Routes>
              <Route path="/app/admin/users" element={<AdminUsersPage />} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    expect(userUrls).toEqual(['/api/admin/users?page=1'])

    // Typing key-by-key must NOT fire API requests.
    const input = container.querySelector('input[aria-label="Search users"]') as HTMLInputElement
    await act(async () => {
      setInputValue(input, 'a')
      setInputValue(input, 'ad')
      setInputValue(input, 'ada')
    })
    expect(userUrls).toEqual(['/api/admin/users?page=1'])

    // Submitting sends exactly one query with q=ada.
    const form = input.closest('form')!
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(userUrls).toEqual(['/api/admin/users?page=1', '/api/admin/users?page=1&q=ada'])

    // Pager uses Previous / Next (not Newer / Older) and navigates pages.
    const buttons = Array.from(container.querySelectorAll('button'))
    const prevButton = buttons.find((b) => b.textContent?.trim() === 'Previous')
    const nextButton = buttons.find((b) => b.textContent?.trim() === 'Next')
    expect(prevButton).toBeTruthy()
    expect(nextButton).toBeTruthy()
    expect(buttons.some((b) => b.textContent?.trim() === 'Newer')).toBe(false)
    expect(buttons.some((b) => b.textContent?.trim() === 'Older')).toBe(false)

    await act(async () => {
      nextButton!.click()
    })
    expect(userUrls).toEqual([
      '/api/admin/users?page=1',
      '/api/admin/users?page=1&q=ada',
      '/api/admin/users?page=2&q=ada',
    ])

    // Clicking Clear resets query and returns to page 1.
    const clearButton = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Clear',
    )
    expect(clearButton).toBeTruthy()
    await act(async () => {
      clearButton!.click()
    })
    expect(input.value).toBe('')
    expect(userUrls.at(-1)).toBe('/api/admin/users?page=1')
  })

  test('AdminRolesPage does not fetch while typing and labels pager Previous/Next', async () => {
    const roleUrls: string[] = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === '/api/me') return jsonResponse(ADMIN_VIEWER)
      if (url === '/api/cwl-team/weights-link' || url === '/api/reps/clan-weights-link') {
        return jsonResponse({ url: null })
      }
      if (url.startsWith('/api/admin/roles?')) {
        roleUrls.push(url)
        const page = Number(new URL(url, 'https://thenations.test').searchParams.get('page') ?? '1')
        return jsonResponse({
          people: [
            {
              id: `p-${page}`,
              displayName: `Person ${page}`,
              role: 'rep',
              cwlTeam: false,
              level: 'rep',
              accounts: [],
            },
          ],
          page,
          hasMore: page === 1,
        })
      }
      return jsonResponse({}, 404)
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={['/app/admin/roles']}>
            <Routes>
              <Route path="/app/admin/roles" element={<AdminRolesPage />} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    expect(roleUrls).toEqual(['/api/admin/roles?page=1'])

    const input = container.querySelector('input[aria-label="Search people"]') as HTMLInputElement
    await act(async () => {
      setInputValue(input, 'r')
      setInputValue(input, 're')
      setInputValue(input, 'rep')
    })
    expect(roleUrls).toEqual(['/api/admin/roles?page=1'])

    const form = input.closest('form')!
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(roleUrls).toEqual(['/api/admin/roles?page=1', '/api/admin/roles?page=1&q=rep'])

    const buttons = Array.from(container.querySelectorAll('button'))
    expect(buttons.some((b) => b.textContent?.trim() === 'Previous')).toBe(true)
    expect(buttons.some((b) => b.textContent?.trim() === 'Next')).toBe(true)
    expect(buttons.some((b) => b.textContent?.trim() === 'Newer')).toBe(false)
    expect(buttons.some((b) => b.textContent?.trim() === 'Older')).toBe(false)
  })
})
