// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { HelpThreadPage, WriterAvatar } from './HelpPages'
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
  displayName: 'Ada Lovelace',
  pictureUrl: null,
  level: 'member',
  role: 'none',
  cwlTeam: false,
  recentLogin: true,
  discordTwoFactor: false,
  unreadNotifications: 0,
}

function setTextareaValue(el: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
  setter?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('HelpPages avatar recovery and thread state reset', () => {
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

  test('WriterAvatar falls back to initials on broken image and recovers when pictureUrl changes', async () => {
    await act(async () => {
      root.render(<WriterAvatar name="Ada Lovelace" pictureUrl="https://cdn.example/broken.png" />)
    })

    const brokenImg = container.querySelector('img')
    expect(brokenImg?.getAttribute('src')).toBe('https://cdn.example/broken.png')

    // Trigger image error -> falls back to initials.
    await act(async () => {
      brokenImg!.dispatchEvent(new Event('error'))
    })
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toBe('AL')

    // Updating pictureUrl to a different valid URL renders <img> again.
    await act(async () => {
      root.render(<WriterAvatar name="Ada Lovelace" pictureUrl="https://cdn.example/valid.png" />)
    })
    const recoveredImg = container.querySelector('img')
    expect(recoveredImg).toBeTruthy()
    expect(recoveredImg?.getAttribute('src')).toBe('https://cdn.example/valid.png')
  })

  test('HelpThreadPage resets comment draft and open edit state when navigating to another thread number', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === '/api/me') return jsonResponse(MEMBER_VIEWER)
      if (url === '/api/help/posts/1') {
        return jsonResponse({
          id: 'p1',
          number: 1,
          body: 'First thread body',
          state: 'open',
          createdAt: '2026-12-20T10:00:00.000Z',
          editedAt: null,
          level: 'member',
          canEdit: true,
          writer: { name: 'Ada Lovelace', pictureUrl: null },
          comments: [],
          events: [],
        })
      }
      if (url === '/api/help/posts/2') {
        return jsonResponse({
          id: 'p2',
          number: 2,
          body: 'Second thread body',
          state: 'open',
          createdAt: '2026-12-21T10:00:00.000Z',
          editedAt: null,
          level: 'member',
          canEdit: true,
          writer: { name: 'Ada Lovelace', pictureUrl: null },
          comments: [],
          events: [],
        })
      }
      return jsonResponse({}, 404)
    })

    await act(async () => {
      root.render(
        <SessionProvider>
          <MemoryRouter initialEntries={['/app/help/1']}>
            <Link to="/app/help/2" data-testid="go-thread-2">
              Go to thread 2
            </Link>
            <Routes>
              <Route path="/app/help/:number" element={<HelpThreadPage />} />
            </Routes>
          </MemoryRouter>
        </SessionProvider>,
      )
    })

    expect(container.textContent).toContain('First thread body')

    // Open post edit mode and type a draft comment on thread #1.
    const editButton = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Edit',
    )!
    await act(async () => {
      editButton.click()
    })
    expect(container.querySelector('#edit-help-post')).toBeTruthy()

    const commentBox = container.querySelector('#new-help-comment') as HTMLTextAreaElement
    await act(async () => {
      setTextareaValue(commentBox, 'Draft meant only for thread 1')
    })
    expect(commentBox.value).toBe('Draft meant only for thread 1')

    // Navigate directly to thread #2 -> both edit mode and comment draft must reset.
    const nextLink = container.querySelector('[data-testid="go-thread-2"]') as HTMLAnchorElement
    await act(async () => {
      nextLink.click()
    })

    expect(container.textContent).toContain('Second thread body')
    expect(container.querySelector('#edit-help-post')).toBeNull()
    expect((container.querySelector('#new-help-comment') as HTMLTextAreaElement).value).toBe('')
  })
})
