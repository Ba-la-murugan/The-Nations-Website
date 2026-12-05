import { useState } from 'react'
import { Megaphone, Pencil, Trash2 } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { RequireLevel } from '../../components/gates'
import { EmptyState, PageHeader, Pill, Section } from '../../components/ui'
import { api, ApiFailure } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { clanLink, formatDateTime } from '../../lib/format'
import type { Announcement, PulsePage } from '../../lib/types'
import { normaliseTag } from '../../lib/format'

export function LeadersAnnouncementsPage() {
  const list = useApi<PulsePage>('/api/public/pulse?page=1')
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<Announcement | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      if (editing) {
        await api(`/api/leaders/announcements/${editing.id}`, { method: 'PUT', body: { title, text } })
      } else {
        await api('/api/leaders/announcements', { method: 'POST', body: { title, text } })
      }
      setTitle('')
      setText('')
      setEditing(null)
      list.reload()
      setMessage('Saved.')
    } catch (error) {
      setMessage(error instanceof ApiFailure ? error.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    setBusy(true)
    setMessage(null)
    try {
      await api(`/api/leaders/announcements/${id}`, { method: 'DELETE' })
      list.reload()
      setMessage('Removed.')
    } catch (error) {
      setMessage(error instanceof ApiFailure ? error.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <RequireLevel level="co-leader" notice="members">
      <AppLayout>
        <div className="page" style={{ maxWidth: '52rem' }}>
          <PageHeader eyebrow="Leaders" title="Announcements" lede="Post news to Pulse. An https link in the text opens in a new tab.">
            <div className="row"><Pill tone="accent">Co-Leader and above</Pill></div>
          </PageHeader>

          <form className="card stack" onSubmit={submit}>
            <h2 className="card-title"><Megaphone size={16} aria-hidden="true" />{editing ? `Editing “${editing.title}”` : 'New announcement'}</h2>
            <div className="field">
              <label htmlFor="new-title">Title</label>
              <input id="new-title" className="input" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} required />
            </div>
            <div className="field">
              <label htmlFor="new-text">Text</label>
              <textarea id="new-text" className="textarea" value={text} onChange={(event) => setText(event.target.value)} maxLength={4000} required />
            </div>
            {message ? <p className="hint" role="status">{message}</p> : null}
            <div className="row">
              <button type="submit" className="button button--primary" disabled={busy || title.trim().length === 0 || text.trim().length === 0}>
                {editing ? 'Save changes' : 'Post'}
              </button>
              {editing ? <button type="button" className="button" onClick={() => { setEditing(null); setTitle(''); setText('') }}>Cancel</button> : null}
            </div>
          </form>

          <Section title="Posted">
            {list.loading && !list.data ? <p className="hint">Loading announcements.</p> : null}
            {list.data && list.data.items.length === 0 ? <EmptyState title="No news yet." /> : null}
            <div className="stack">
              {(list.data?.items ?? []).map((item) => (
                <article key={item.id} className="card">
                  <div className="row row--between" style={{ alignItems: 'baseline' }}>
                    <strong>{item.title}</strong>
                    <span className="hint">{formatDateTime(item.createdAt)}</span>
                  </div>
                  <p className="card-text" style={{ marginTop: 'var(--space-2)', whiteSpace: 'pre-wrap' }}>{item.text}</p>
                  <div className="row" style={{ marginTop: 'var(--space-3)' }}>
                    <button type="button" className="button button--small" onClick={() => { setEditing(item); setTitle(item.title); setText(item.text) }}>
                      <Pencil size={14} aria-hidden="true" /> Edit
                    </button>
                    <button type="button" className="button button--danger button--small" onClick={() => void remove(item.id)} disabled={busy}>
                      <Trash2 size={14} aria-hidden="true" /> Remove
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </Section>
        </div>
      </AppLayout>
    </RequireLevel>
  )
}

type PlayersPayload = {
  clans: {
    tag: string
    name: string
    available: boolean
    rosterSize: number
    lockedAt: string | null
    missing: { name: string; tag: string; note: string | null }[]
    newArrivals: { name: string; tag: string }[]
    flagged: { name: string; tag: string; note: string | null }[]
    handled: { name: string; tag: string; note: string | null }[]
  }[]
}

export function LeadersPlayersPage() {
  const { data, error, loading, reload } = useApi<PlayersPayload>('/api/leaders/players')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function lock(tag: string | 'all') {
    setBusy(true)
    setMessage(null)
    try {
      const clean = tag === 'all' ? null : normaliseTag(tag)
      if (tag !== 'all' && !clean) throw new ApiFailure('That clan tag is not valid.', 400)
      await api(tag === 'all' ? '/api/leaders/rosters/lock-all' : `/api/leaders/rosters/${encodeURIComponent(clean!)}/lock`, { method: 'POST' })
      reload()
      setMessage(tag === 'all' ? 'All rosters locked.' : 'Roster locked.')
    } catch (caught) {
      setMessage(caught instanceof ApiFailure ? caught.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <RequireLevel level="co-leader" notice="members">
      <AppLayout>
        <div className="page">
          <PageHeader eyebrow="Leaders" title="Players" lede="Lock a clan's roster, then review the four lists. Members who left are flagged until handled.">
            <div className="row">
              <button type="button" className="button" onClick={() => void lock('all')} disabled={busy}>Lock all rosters</button>
              {message ? <span className="hint" role="status">{message}</span> : null}
            </div>
          </PageHeader>

          {loading && !data ? <p className="hint">Loading rosters.</p> : null}
          {error ? (
            <div className="state">
              <h2>The rosters are not available right now.</h2>
              <p>{error.status === 503 ? 'The game data could not be read.' : error.message}</p>
              <button type="button" className="button" onClick={reload}>Try again</button>
            </div>
          ) : null}

          <div className="stack">
            {(data?.clans ?? []).map((clan) => (
              <section key={clan.tag} className="card">
                <div className="row row--between">
                  <div>
                    <h2 style={{ fontSize: '1.125rem' }}>{clan.name}</h2>
                    <p className="hint">{clan.tag} · roster {clan.rosterSize} · {clan.lockedAt ? `locked ${formatDateTime(clan.lockedAt)}` : 'never locked'}</p>
                  </div>
                  <div className="row">
                    <a className="button button--small" href={clanLink(clan.tag)} rel="noopener noreferrer" target="_blank">Clan link</a>
                    <button type="button" className="button button--small" onClick={() => void lock(clan.tag)} disabled={busy}>Lock roster</button>
                  </div>
                </div>

                <div className="grid grid--2" style={{ marginTop: 'var(--space-4)' }}>
                  {clan.available ? [
                    ['Missing', clan.missing, 'red'],
                    ['New arrivals', clan.newArrivals, 'green'],
                    ['Flagged', clan.flagged, 'accent'],
                    ['Handled exits', clan.handled, 'muted'],
                  ].map(([title, rows, tone]) => (
                    <div key={String(title)} className="card">
                      <h3 className="card-title">{String(title)} <Pill tone={tone as 'red' | 'green' | 'accent' | 'muted'}>{(rows as unknown[]).length}</Pill></h3>
                      {(rows as { name: string; tag: string; note?: string | null }[]).length === 0 ? (
                        <p className="hint">Nobody here.</p>
                      ) : (
                        <ul style={{ margin: 0, paddingLeft: '1rem' }}>
                          {(rows as { name: string; tag: string; note?: string | null }[]).map((row) => (
                            <li key={row.tag}><span>{row.name}</span> <span className="tag">{row.tag}</span>{row.note ? <span className="hint"> · {row.note}</span> : null}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )) : (
                    <p className="hint" style={{ gridColumn: '1 / -1' }}>
                      The game did not answer for this clan, so the four lists are not shown.
                      Try again in a minute.
                    </p>
                  )}
                </div>
              </section>
            ))}
          </div>

          {data && data.clans.length === 0 ? <EmptyState title="No home clans are set up yet." /> : null}
        </div>
      </AppLayout>
    </RequireLevel>
  )
}
