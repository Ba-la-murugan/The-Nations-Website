import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiFailure, isAbortError } from './api'

export type QueryState<T> = {
  data: T | null
  error: ApiFailure | null
  loading: boolean
  reload: () => void
}

// One small loader for every page (S2): it keeps the last good data while a
// reload runs, and it never leaves the page without a state to show.
export function useApi<T>(path: string | null, deps: unknown[] = []): QueryState<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<ApiFailure | null>(null)
  const [loading, setLoading] = useState(path !== null)
  const [nonce, setNonce] = useState(0)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (path === null) {
      setLoading(false)
      return
    }

    const controller = new AbortController()
    setLoading(true)

    api<T>(path, { signal: controller.signal })
      .then((result) => {
        if (!mounted.current || controller.signal.aborted) return
        setData(result)
        setError(null)
      })
      .catch((caught) => {
        if (!mounted.current || isAbortError(caught, controller.signal)) return
        setError(caught instanceof ApiFailure ? caught : new ApiFailure('Something went wrong.', 0))
      })
      .finally(() => {
        if (!mounted.current || controller.signal.aborted) return
        setLoading(false)
      })

    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, nonce, ...deps])

  const reload = useCallback(() => setNonce((value) => value + 1), [])

  return { data, error, loading, reload }
}

// A page that changes every minute while it is open (S11).
export function usePolling(callback: () => void, everyMs: number, active = true) {
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(callback, everyMs)
    return () => window.clearInterval(timer)
  }, [callback, everyMs, active])
}
