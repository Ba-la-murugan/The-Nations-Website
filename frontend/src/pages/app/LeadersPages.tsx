import { useEffect, useRef, useState } from 'react'
import { Megaphone, Pencil, Trash2 } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { RequireLevel } from '../../components/gates'
import { EmptyState, PageHeader, Pill, Section } from '../../components/ui'
import { api, ApiFailure } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { clanLink, cleanText, formatDateTime, normaliseTag, plural } from '../../lib/format'
import type { Announcement, PulsePage } from '../../lib/types'

export function LeadersAnnouncementsPage() {
  const list = useApi<PulsePage>('/api/public/pulse?page=1')
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<Announcement | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState<Announcement | null>(null)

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
        <div className="page">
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
                    <button
                      type="button"
                      className="button button--danger button--small"
                      onClick={() => setConfirmRemove(item)}
                      disabled={busy}
                    >
                      <Trash2 size={14} aria-hidden="true" /> Remove
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </Section>
        </div>

        <ConfirmDialog
          open={confirmRemove !== null}
          title={confirmRemove ? `Remove announcement “${confirmRemove.title}”?` : ''}
          message="This removes the announcement from Pulse."
          confirmLabel="Remove"
          tone="danger"
          busy={busy}
          onConfirm={() => {
            if (!confirmRemove) return
            const target = confirmRemove
            void remove(target.id).finally(() => setConfirmRemove(null))
          }}
          onCancel={() => setConfirmRemove(null)}
        />
      </AppLayout>
    </RequireLevel>
  )
}

type PlayerRow = { name: string; tag: string; note?: string | null }

type PlayersPayload = {
  clans: {
    tag: string
    name: string
    memberCount: number | null
    available: boolean
    rosterSize: number
    lockedAt: string | null
    missing: PlayerRow[]
    newArrivals: PlayerRow[]
    flagged: PlayerRow[]
    handled: PlayerRow[]
  }[]
}

type ListKey = 'missing' | 'flagged' | 'newArrivals' | 'handled'
type ListChoice = 'all' | ListKey

const PLAYER_LISTS: {
  key: ListKey
  title: string
  state: string
  tone: 'red' | 'green' | 'accent' | 'muted'
}[] = [
  { key: 'missing', title: 'Missing', state: 'Missing', tone: 'red' },
  { key: 'flagged', title: 'Flagged', state: 'Flagged', tone: 'accent' },
  { key: 'newArrivals', title: 'New arrivals', state: 'New', tone: 'green' },
  { key: 'handled', title: 'Handled exits', state: 'Handled', tone: 'muted' },
]

// The old Farm X hub's two FWA links (S23, T-P5-06). The hosts are fixed in
// the code; the clan tag is the only part that becomes part of an address.
function chocolateClashLink(tag: string): string {
  return `https://cc.fwafarm.com/cc_n/clan.php?tag=${encodeURIComponent(tag.replace(/^#/, ''))}`
}

function fwaPointsLink(tag: string): string {
  return `https://points.fwafarm.com/clan?tag=${encodeURIComponent(tag.replace(/^#/, ''))}`
}

function tabStyle(active: boolean) {
  return {
    background: active ? 'var(--color-card-hover)' : 'transparent',
    borderColor: active ? 'var(--color-accent)' : 'var(--color-border-strong)',
    color: active ? 'var(--color-accent-strong)' : 'var(--color-muted)',
    fontWeight: active ? 600 : 500,
  }
}

// `ClanBadge` is private to the clans page, so the Leaders page uses a simple
// token-coloured initial instead (DESIGN.md, 15 November).
function ClanInitial({ name }: { name: string }) {
  const initial = cleanText(name, 1).toUpperCase() || '?'

  return (
    <span
      aria-hidden="true"
      className="pill"
      style={{
        width: 'var(--space-10)',
        height: 'var(--space-10)',
        justifyContent: 'center',
        padding: 0,
        color: 'var(--color-accent-strong)',
        borderColor: 'var(--color-accent)',
        fontSize: 'var(--text-card-title)',
        fontWeight: 600,
      }}
    >
      {initial}
    </span>
  )
}

export function LeadersPlayersPage() {
  const [clanFilter, setClanFilter] = useState<string | null>(null)
  const [listFilter, setListFilter] = useState<ListChoice>('all')
  const [homeClans, setHomeClans] = useState<{ tag: string; name: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const path = clanFilter
    ? `/api/leaders/players?clan=${encodeURIComponent(clanFilter)}`
    : '/api/leaders/players'
  const { data, error, loading, reload } = useApi<PlayersPayload>(path)
  const keptHomeClans = useRef(false)

  // The clan tabs need the six home clans even while one clan is selected, so
  // the first "all clans" answer is kept. Later (possibly stale) answers for
  // one clan never replace it.
  useEffect(() => {
    if (!clanFilter && data && !keptHomeClans.current) {
      setHomeClans(data.clans.map((clan) => ({ tag: clan.tag, name: clan.name })))
      keptHomeClans.current = true
    }
  }, [clanFilter, data])

  const shownClans = clanFilter
    ? (data?.clans ?? []).filter((clan) => clan.tag === clanFilter)
    : (data?.clans ?? [])
  const shownLists = listFilter === 'all' ? PLAYER_LISTS : PLAYER_LISTS.filter((list) => list.key === listFilter)

  async function lock(tag: string | 'all') {
    setBusy(true)
    setMessage(null)
    try {
      if (tag === 'all') {
        const result = await api<{ ok: boolean; locked: number; failed: string[] }>(
          '/api/leaders/rosters/lock-all',
          { method: 'POST' },
        )
        if (result.failed.length > 0) {
          setMessage(
            `Locked ${result.locked} of ${result.locked + result.failed.length} rosters. Not locked: ${result.failed.join(', ')}.`,
          )
        } else {
          setMessage('All rosters locked.')
        }
      } else {
        const clean = normaliseTag(tag)
        if (!clean) throw new ApiFailure('That clan tag is not valid.', 400)
        await api(`/api/leaders/rosters/${encodeURIComponent(clean)}/lock`, { method: 'POST' })
        setMessage('Roster locked.')
      }
      reload()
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

          <div className="row" role="group" aria-label="Choose a clan" style={{ marginBottom: 'var(--space-3)' }}>
            <button
              type="button"
              className="pill"
              aria-pressed={clanFilter === null}
              style={tabStyle(clanFilter === null)}
              onClick={() => setClanFilter(null)}
            >
              All clans
            </button>
            {homeClans.map((clan) => (
              <button
                key={clan.tag}
                type="button"
                className="pill"
                aria-pressed={clanFilter === clan.tag}
                style={tabStyle(clanFilter === clan.tag)}
                onClick={() => setClanFilter(clan.tag)}
              >
                {cleanText(clan.name, 40)}
              </button>
            ))}
          </div>

          <div className="row" role="group" aria-label="Choose a list" style={{ marginBottom: 'var(--space-6)' }}>
            <button
              type="button"
              className="pill"
              aria-pressed={listFilter === 'all'}
              style={tabStyle(listFilter === 'all')}
              onClick={() => setListFilter('all')}
            >
              Show all
            </button>
            {PLAYER_LISTS.map((list) => (
              <button
                key={list.key}
                type="button"
                className="pill"
                aria-pressed={listFilter === list.key}
                style={tabStyle(listFilter === list.key)}
                onClick={() => setListFilter(list.key)}
              >
                {list.title}
              </button>
            ))}
          </div>

          {loading && !data ? <p className="hint">Loading rosters.</p> : null}
          {error ? (
            <div className="state">
              <h2>The rosters are not available right now.</h2>
              <p>{error.status === 503 ? 'The game data could not be read.' : error.message}</p>
              <button type="button" className="button" onClick={reload}>Try again</button>
            </div>
          ) : null}

          <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 'var(--space-6)' }}>
            {shownClans.map((clan) => (
              <section key={clan.tag} className="card">
                <div className="row" style={{ alignItems: 'flex-start', gap: 'var(--space-4)' }}>
                  <ClanInitial name={clan.name} />
                  <div className="row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 'var(--space-1)', flexGrow: 1 }}>
                    <h2 className="card-title">{cleanText(clan.name, 40)}</h2>
                    <div className="row" style={{ gap: 'var(--space-3)' }}>
                      <span className="tag">{clan.tag}</span>
                      {clan.memberCount != null ? <span className="card-text">{plural(clan.memberCount, 'member')}</span> : null}
                      <span className="card-text">
                        {clan.rosterSize === 0 ? 'No roster yet' : `${plural(clan.rosterSize, 'player')} on the roster`}
                      </span>
                      <span className="card-text">{clan.lockedAt ? `Locked ${formatDateTime(clan.lockedAt)}` : 'Never locked'}</span>
                    </div>
                  </div>
                </div>

                <div className="row" style={{ marginTop: 'var(--space-4)' }}>
                  <a className="button button--small" href={clanLink(clan.tag)} rel="noopener noreferrer" target="_blank">Clan link</a>
                  <button type="button" className="button button--small" onClick={() => void lock(clan.tag)} disabled={busy}>Lock roster</button>
                  <a className="button button--small" href={chocolateClashLink(clan.tag)} rel="noopener noreferrer" target="_blank">Chocolate Clash</a>
                  <a className="button button--small" href={fwaPointsLink(clan.tag)} rel="noopener noreferrer" target="_blank">Points</a>
                </div>

                {!clan.available ? (
                  <p className="hint" style={{ marginTop: 'var(--space-4)' }}>
                    The game did not answer for this clan, so the four lists are not shown.
                    Try again in a minute.
                  </p>
                ) : clan.rosterSize === 0 ? (
                  <p className="hint" style={{ marginTop: 'var(--space-4)' }}>Lock this clan&apos;s roster to start tracking.</p>
                ) : (
                  shownLists.map((list) => {
                    const rows = clan[list.key]

                    return (
                      <div key={list.key}>
                        <div className="divider" style={{ margin: 'var(--space-4) 0' }} />
                        <h3 className="card-title">{list.title} <Pill>{rows.length}</Pill></h3>
                        {rows.length === 0 ? (
                          <p className="hint">Nobody here.</p>
                        ) : (
                          <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 'var(--space-2)' }}>
                            {rows.map((row) => (
                              <div key={`${list.key}-${row.tag}`} className="row">
                                <span>{cleanText(row.name, 40)}</span>
                                <span className="tag">{row.tag}</span>
                                <Pill tone={list.tone}>{list.state}</Pill>
                                {row.note ? <span className="hint">{row.note}</span> : null}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </section>
            ))}
          </div>

          {data && data.clans.length === 0 ? <EmptyState title="No home clans are set up yet." /> : null}
        </div>
      </AppLayout>
    </RequireLevel>
  )
}
