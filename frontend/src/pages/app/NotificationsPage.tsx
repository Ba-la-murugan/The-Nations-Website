import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCheck } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { RequireSession } from '../../components/gates'
import { ErrorState, LoadingBlock, PageHeader } from '../../components/ui'
import { api, ApiFailure } from '../../lib/api'
import { useSession } from '../../lib/session'
import { useApi } from '../../lib/useApi'
import { formatDateTime, safeInternalPath } from '../../lib/format'
import type { NotificationItem, NotificationSettings, Notifications } from '../../lib/types'

const KINDS: Array<{ key: string; label: string }> = [
  { key: 'cwl-open', label: 'A CWL clan opened' },
  { key: 'announcement', label: 'New announcement' },
  { key: 'role', label: 'Your role changed' },
  { key: 'upgrade', label: 'Upgrade finished' },
  { key: 'help', label: 'Help Desk answers' },
]

// S21: the key the browser gives the push service is base64url, and the
// subscription wants bytes.
function decodeKey(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))

  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index)
  }

  return bytes
}

function pushSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window
}

type PushState = 'checking' | 'unsupported' | 'ready'

export function NotificationsPage() {
  return (
    <RequireSession>
      <NotificationsInner />
    </RequireSession>
  )
}

function NotificationsInner() {
  const { reload: reloadSession } = useSession()
  const [page, setPage] = useState(1)
  const [tab, setTab] = useState<'all' | 'unread'>('all')
  const [locallyRead, setLocallyRead] = useState<Set<string>>(() => new Set())
  const list = useApi<Notifications>(`/api/notifications?page=${page}`, [page])
  const settings = useApi<{ settings: NotificationSettings }>('/api/notifications/settings')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [push, setPush] = useState<PushState>('checking')
  const [pushOn, setPushOn] = useState(false)
  const [pushBusy, setPushBusy] = useState(false)

  useEffect(() => {
    if (!pushSupported()) {
      setPush('unsupported')
      return
    }

    let cancelled = false
    // In development the service worker is not registered, and `ready` would
    // wait forever. After four seconds the page says plainly that this browser
    // cannot show notifications yet, instead of leaving a dead button.
    const timeout = new Promise<null>((resolve) => {
      window.setTimeout(() => resolve(null), 4000)
    })

    void (async () => {
      try {
        const registration = await Promise.race([navigator.serviceWorker.ready, timeout])
        if (cancelled) return

        if (!registration) {
          setPush('unsupported')
          return
        }

        const existing = await registration.pushManager.getSubscription()
        if (cancelled) return

        setPushOn(existing !== null)
        setPush('ready')
      } catch {
        if (!cancelled) setPush('unsupported')
      }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  async function turnOnPush() {
    setPushBusy(true)
    setMessage(null)

    try {
      const permission = await Notification.requestPermission()

      if (permission !== 'granted') {
        setMessage('The browser did not allow notifications. You can allow them in its settings.')
        return
      }

      const { key } = await api<{ key: string }>('/api/push/key')
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeKey(key),
      })
      const json = subscription.toJSON()

      await api('/api/push/subscriptions', {
        method: 'POST',
        body: {
          endpoint: subscription.endpoint,
          keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
        },
      })

      setPushOn(true)
      setMessage('Notifications are on for this device.')
    } catch (error) {
      setMessage(error instanceof ApiFailure ? error.message : 'Notifications could not be turned on.')
    } finally {
      setPushBusy(false)
    }
  }

  async function turnOffPush() {
    setPushBusy(true)
    setMessage(null)

    try {
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.getSubscription()

      if (subscription) {
        await api('/api/push/subscriptions', {
          method: 'DELETE',
          body: { endpoint: subscription.endpoint },
        })
        await subscription.unsubscribe()
      }

      setPushOn(false)
      setMessage('Notifications are off for this device.')
    } catch (error) {
      setMessage(error instanceof ApiFailure ? error.message : 'Notifications could not be turned off.')
    } finally {
      setPushBusy(false)
    }
  }

  function markOneRead(item: NotificationItem) {
    if (item.read || locallyRead.has(item.id)) return
    setLocallyRead((prev) => {
      const next = new Set(prev)
      next.add(item.id)
      return next
    })
    void api('/api/notifications/read', { method: 'POST', body: { ids: [item.id] } })
      .then(() => reloadSession())
      .catch(() => undefined)
  }

  async function markAll() {
    setBusy(true)
    setMessage(null)
    try {
      await api('/api/notifications/read', { method: 'POST', body: { all: true } })
      setLocallyRead(new Set())
      list.reload()
      await reloadSession()
      setMessage('All notifications marked as read.')
    } catch (error) {
      setMessage(error instanceof ApiFailure ? error.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function toggle(kind: string, on: boolean) {
    setBusy(true)
    setMessage(null)
    try {
      await api('/api/notifications/settings', { method: 'PUT', body: { kind, on } })
      settings.reload()
    } catch (error) {
      setMessage(error instanceof ApiFailure ? error.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  const rawItems = list.data?.items ?? []
  const allItems = rawItems.map((item) =>
    locallyRead.has(item.id) ? { ...item, read: true } : item,
  )
  const shownItems = tab === 'unread' ? allItems.filter((item) => !item.read) : allItems
  const locallyMarkedOnPage = rawItems.filter(
    (item) => !item.read && locallyRead.has(item.id),
  ).length
  const unreadCount =
    list.data?.unread !== undefined
      ? Math.max(0, list.data.unread - locallyMarkedOnPage)
      : allItems.filter((item) => !item.read).length

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title="Notifications"
          lede="Recent alerts and per-category delivery settings. Kept for 30 days."
          action={
            <button
              type="button"
              className="button button--small"
              onClick={() => void markAll()}
              disabled={busy || unreadCount === 0}
            >
              <CheckCheck size={14} aria-hidden="true" />
              Mark all as read
            </button>
          }
        />

        {message ? <div className="ws-notice" role="status" style={{ marginBottom: '16px' }}>{message}</div> : null}

        <div className="ws-tabs" role="tablist" aria-label="Filter notifications">
          <button
            type="button"
            role="tab"
            className="ws-tab"
            aria-selected={tab === 'all'}
            onClick={() => setTab('all')}
          >
            All ({allItems.length})
          </button>
          <button
            type="button"
            role="tab"
            className="ws-tab"
            aria-selected={tab === 'unread'}
            onClick={() => setTab('unread')}
          >
            Unread ({unreadCount})
          </button>
        </div>

        {list.loading && !list.data ? <LoadingBlock label="Loading notifications" rows={3} /> : null}
        {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
        {list.data && shownItems.length === 0 ? (
          <div className="workspace-panel" style={{ textAlign: 'center', padding: '28px', color: 'var(--color-muted)' }}>
            {tab === 'unread' ? 'You are all caught up.' : 'No notifications yet.'}
          </div>
        ) : null}

        {shownItems.length > 0 ? (
          <div className="hairline-list">
            {shownItems.map((item) => (
              <article
                key={item.id}
                className="hairline-row"
                style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px' }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', minWidth: 0 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: '7px',
                      height: '7px',
                      borderRadius: '999px',
                      marginTop: '7px',
                      flexShrink: 0,
                      background: item.read ? 'transparent' : 'var(--color-accent)',
                    }}
                  />
                  <div>
                    <div style={{ fontWeight: item.read ? 500 : 600, color: 'var(--color-text)' }}>
                      {item.body}
                    </div>
                    {item.link ? (
                      <div style={{ fontSize: 'var(--text-small)', marginTop: '3px' }}>
                        <Link
                          to={safeInternalPath(item.link)}
                          onClick={() => markOneRead(item)}
                        >
                          Open →
                        </Link>
                      </div>
                    ) : null}
                  </div>
                </div>
                <span className="tabular" style={{ fontSize: 'var(--text-label)', color: 'var(--color-muted)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {formatDateTime(item.createdAt)}
                </span>
              </article>
            ))}
          </div>
        ) : null}

        {list.data && (page > 1 || list.data.hasMore) ? (
          <div className="row row--between" style={{ marginTop: '16px' }}>
            <button type="button" className="button button--small" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page === 1}>
              Newer
            </button>
            <span className="hint">Page {page}</span>
            <button type="button" className="button button--small" onClick={() => setPage((value) => value + 1)} disabled={!list.data.hasMore}>
              Older
            </button>
          </div>
        ) : null}

        <section className="section">
          <div className="section-head">
            <h2>Delivery preferences</h2>
          </div>

          <div className="workspace-panel" style={{ marginBottom: '14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <div>
              <strong style={{ color: 'var(--color-text)' }}>Browser push notifications</strong>
              <div style={{ fontSize: 'var(--text-small)', color: 'var(--color-muted)', marginTop: '2px' }}>
                {push === 'unsupported'
                  ? 'Not available in this browser right now. On iPhone and iPad, install the site on the Home Screen first.'
                  : pushOn
                    ? 'Receive alerts on this device even when the site tab is closed.'
                    : 'Turn on to receive alerts on this device when the site tab is closed.'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              className="ws-switch"
              aria-checked={pushOn}
              aria-label="Browser push notifications"
              disabled={pushBusy || (!pushOn && push !== 'ready')}
              onClick={() => void (pushOn ? turnOffPush() : turnOnPush())}
            />
          </div>

          <div className="hairline-list">
            {KINDS.map((kind) => {
              const on = settings.data?.settings[kind.key] ?? true
              return (
                <div key={kind.key} className="hairline-row row row--between">
                  <span style={{ fontWeight: 500, color: 'var(--color-text)' }}>{kind.label}</span>
                  <button
                    type="button"
                    role="switch"
                    className="ws-switch"
                    aria-checked={on}
                    aria-label={kind.label}
                    disabled={busy}
                    onClick={() => void toggle(kind.key, !on)}
                  />
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </AppLayout>
  )
}
