import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ApiFailure, api, isAbortError } from './api'

// GET /api/me (S19). It answers for a visitor too, so the shell always knows
// whether to show "Log in" or "Dashboard".
export type Viewer = {
  loggedIn: boolean
  displayName: string | null
  pictureUrl: string | null
  level: 'guest' | 'member' | 'co-leader' | 'rep' | 'admin' | 'owner'
  role: 'none' | 'rep' | 'admin' | 'owner'
  cwlTeam: boolean
  recentLogin: boolean
  discordTwoFactor: boolean
  unreadNotifications: number
}

type SessionContextValue = {
  viewer: Viewer | null
  loading: boolean
  error: ApiFailure | null
  reload: () => Promise<void>
}

const SessionContext = createContext<SessionContextValue | null>(null)

export const VISITOR: Viewer = {
  loggedIn: false,
  displayName: null,
  pictureUrl: null,
  level: 'guest',
  role: 'none',
  cwlTeam: false,
  recentLogin: false,
  discordTwoFactor: false,
  unreadNotifications: 0,
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [viewer, setViewer] = useState<Viewer | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ApiFailure | null>(null)
  const mounted = useRef(true)
  const controllerRef = useRef<AbortController | null>(null)

  const reload = useCallback(async (): Promise<void> => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setLoading(true)

    try {
      const result = await api<Viewer>('/api/me', { signal: controller.signal })
      if (!mounted.current || controller.signal.aborted) return
      setViewer(result)
      setError(null)
    } catch (caught) {
      if (!mounted.current || isAbortError(caught, controller.signal)) return
      setError(caught instanceof ApiFailure ? caught : new ApiFailure('Something went wrong.', 0))
      setViewer(VISITOR)
    } finally {
      if (mounted.current && !controller.signal.aborted) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    void reload()
    return () => {
      mounted.current = false
      controllerRef.current?.abort()
    }
  }, [reload])

  return (
    <SessionContext.Provider value={{ viewer, loading, error, reload }}>
      {children}
    </SessionContext.Provider>
  )
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession must be inside SessionProvider')
  return value
}

// Best-effort cleanup of this browser's Web Push subscription on logout so
// notifications for the signed-out account are not delivered to a shared browser.
export async function cleanupBrowserPushSubscription(): Promise<void> {
  if (
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    typeof navigator.serviceWorker.getRegistration !== 'function'
  ) {
    return
  }

  try {
    const registration = await navigator.serviceWorker.getRegistration()
    const subscription = await registration?.pushManager?.getSubscription()
    if (!subscription) return

    await api('/api/push/subscriptions', {
      method: 'DELETE',
      body: { endpoint: subscription.endpoint },
    }).catch(() => {})
    await subscription.unsubscribe().catch(() => {})
  } catch {
    // Logout must still proceed even if the browser blocks service worker access.
  }
}

export async function logoutSession(everywhere = false): Promise<void> {
  await cleanupBrowserPushSubscription()
  await api(everywhere ? '/api/auth/logout-everywhere' : '/api/auth/logout', { method: 'POST' })
}
