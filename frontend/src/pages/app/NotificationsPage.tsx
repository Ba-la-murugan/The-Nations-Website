import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, BellRing, CheckCheck, Smartphone } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Pill } from '../../components/ui'
import { api, ApiFailure } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { timeAgo } from '../../lib/format'
import type { NotificationSettings, Notifications } from '../../lib/types'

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
  const [page, setPage] = useState(1)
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

  async function markAll() {
    setBusy(true)
    setMessage(null)
    try {
      await api('/api/notifications/read', { method: 'POST', body: { all: true } })
      list.reload()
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

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title="Notifications"
          lede="Newest first, kept for 30 days."
          action={
            <button
              type="button"
              className="button button--small"
              onClick={() => void markAll()}
              disabled={busy || !list.data?.unread}
            >
              <CheckCheck size={15} aria-hidden="true" />
              Mark all as read
            </button>
          }
        />

        {message ? <p className="hint" role="status" style={{ marginBottom: '16px' }}>{message}</p> : null}

        {list.loading && !list.data ? <LoadingBlock label="Loading notifications" rows={3} /> : null}
        {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
        {list.data && list.data.items.length === 0 ? <EmptyState title="Nothing here yet.">Notifications arrive when something happens.</EmptyState> : null}

        {(list.data?.items ?? []).length > 0 ? (
          <div className="hairline-list">
            {(list.data?.items ?? []).map((item) => (
              <article key={item.id} className="hairline-row" style={{ opacity: item.read ? 0.72 : 1 }}>
                <div className="row row--between" style={{ alignItems: 'baseline', gap: '12px' }}>
                  <div className="row" style={{ gap: '8px' }}>
                    <Bell size={15} aria-hidden="true" style={{ color: item.read ? 'var(--color-muted)' : 'var(--color-accent-strong)', flexShrink: 0 }} />
                    <span style={{ fontWeight: item.read ? 400 : 600 }}>{item.body}</span>
                  </div>
                  {item.read ? <Pill tone="muted">Read</Pill> : <Pill tone="accent">New</Pill>}
                </div>
                <p className="hint" style={{ marginTop: '6px' }}>
                  {timeAgo(item.createdAt)}
                  {item.link ? <> · <Link to={item.link}>Open</Link></> : null}
                </p>
              </article>
            ))}
          </div>
        ) : null}

        {list.data ? (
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
          <div className="section-head" style={{ marginBottom: '10px' }}>
            <div>
              <h2 style={{ fontSize: '1.05rem' }}>This device</h2>
              <p className="hint" style={{ marginTop: '2px' }}>
                Notifications also arrive on this device, even when the site is closed. On iPhone and iPad, install the site on the Home Screen first.
              </p>
            </div>
          </div>
          <div className="workspace-panel row row--between" style={{ flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <strong>Browser push alerts</strong>
              <div className="hint" style={{ marginTop: '2px' }}>
                {push === 'unsupported'
                  ? 'Not available in this browser right now.'
                  : pushOn
                    ? 'Enabled on this device.'
                    : 'Currently off for this device.'}
              </div>
            </div>
            {pushOn ? (
              <button type="button" className="button button--small" onClick={() => void turnOffPush()} disabled={pushBusy}>
                <BellRing size={15} aria-hidden="true" />
                Turn off
              </button>
            ) : (
              <button
                type="button"
                className="button button--primary button--small"
                onClick={() => void turnOnPush()}
                disabled={pushBusy || push !== 'ready'}
              >
                <Smartphone size={15} aria-hidden="true" />
                Turn on
              </button>
            )}
          </div>
        </section>

        <section className="section">
          <div className="section-head" style={{ marginBottom: '10px' }}>
            <div>
              <h2 style={{ fontSize: '1.05rem' }}>Notification categories</h2>
              <p className="hint" style={{ marginTop: '2px' }}>
                Every category is on by default. Turn off any category you do not want to receive.
              </p>
            </div>
          </div>
          <div className="hairline-list">
            {KINDS.map((kind) => {
              const on = settings.data?.settings[kind.key] ?? true
              return (
                <label key={kind.key} className="hairline-row row row--between" style={{ cursor: 'pointer' }}>
                  <span>{kind.label}</span>
                  <input type="checkbox" checked={on} disabled={busy} onChange={(event) => void toggle(kind.key, event.target.checked)} />
                </label>
              )
            })}
          </div>
        </section>
      </div>
    </AppLayout>
  )
}
