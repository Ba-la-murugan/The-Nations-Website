// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { ErrorBoundary } from './App'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function BrokenChild({ crash }: { crash: boolean }) {
  if (crash) throw new Error('internal secret boom')
  return <div data-testid="healthy">Recovered content</div>
}

describe('ErrorBoundary', () => {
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

  test('catches render errors with a plain recovery UI and resets when resetKey changes', async () => {
    // Silence expected React error-boundary console output during this test.
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    await act(async () => {
      root.render(
        <ErrorBoundary resetKey="/broken">
          <BrokenChild crash />
        </ErrorBoundary>,
      )
    })

    const alert = container.querySelector('[role="alert"]')
    expect(alert).toBeTruthy()
    expect(alert?.textContent).toContain('Something went wrong')
    expect(alert?.textContent).toContain('Reload page')
    expect(alert?.querySelector('a[href="/"]')?.textContent).toBe('Back to home')
    // Must never leak raw error messages to the user.
    expect(alert?.textContent).not.toContain('internal secret boom')

    // Navigating to a new route (resetKey change) clears the boundary state.
    await act(async () => {
      root.render(
        <ErrorBoundary resetKey="/ok">
          <BrokenChild crash={false} />
        </ErrorBoundary>,
      )
    })

    expect(container.querySelector('[data-testid="healthy"]')?.textContent).toBe('Recovered content')
  })
})
