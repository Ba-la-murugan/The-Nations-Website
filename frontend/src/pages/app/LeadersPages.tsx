import { useEffect, useRef, useState } from 'react'
import { Megaphone, Pencil, Trash2 } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { InlineClanBadge } from '../../components/BrandIcons'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { RequireLevel } from '../../components/gates'
import { EmptyState, PageHeader, Pill } from '../../components/ui'
import { api, ApiFailure } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { clanLink, cleanText, formatDateTime, normaliseTag, plural } from '../../lib/format'
import type { Announcement, PublicClans, PulsePage } from '../../lib/types'

export function LeadersAnnouncementsPage() {
  return (
    <RequireLevel level="co-leader" notice="members">
      <LeadersAnnouncementsInner />
    </RequireLevel>
  )
}

function LeadersAnnouncementsInner() {
  const [page, setPage] = useState(1)
  const list = useApi<PulsePage>(`/api/public/pulse?page=${page}`, [page])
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
      <AppLayout>
        <div className="page">
          <PageHeader
            title="Announcements"
            lede="Publish family-wide announcements to Updates. HTTPS links open in a new tab."
          />

          <form className="workspace-panel stack" onSubmit={submit} style={{ marginBottom: '24px' }}>
            <div style={{ fontWeight: 600, fontSize: 'var(--text-body)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Megaphone size={15} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
              {editing ? `Editing “${editing.title}”` : 'New announcement'}
            </div>
            <div className="field">
              <label htmlFor="new-title">Title</label>
              <input id="new-title" className="input" placeholder="Announcement title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} required />
            </div>
            <div className="field">
              <label htmlFor="new-text">Message</label>
              <textarea id="new-text" className="textarea" placeholder="Write the update..." value={text} onChange={(event) => setText(event.target.value)} maxLength={4000} required />
            </div>
            {message ? <div className="ws-notice" role="status">{message}</div> : null}
            <div className="row" style={{ justifyContent: 'flex-end', gap: '8px' }}>
              {editing ? <button type="button" className="button button--small" onClick={() => { setEditing(null); setTitle(''); setText('') }}>Cancel</button> : null}
              <button type="submit" className="button button--primary button--small" disabled={busy || title.trim().length === 0 || text.trim().length === 0}>
                {editing ? 'Save changes' : 'Publish to Updates'}
              </button>
            </div>
          </form>

          <section className="section">
            <div className="section-head">
              <h2>Published updates</h2>
            </div>
            {list.loading && !list.data ? <p className="hint">Loading announcements.</p> : null}
            {list.data && list.data.items.length === 0 ? <EmptyState title="No news yet." /> : null}
            {(list.data?.items ?? []).length > 0 ? (
              <div className="hairline-list">
                {(list.data?.items ?? []).map((item) => (
                  <article key={item.id} className="hairline-row" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px' }}>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ color: 'var(--color-text)' }}>{item.title}</strong>
                      <div className="hint tabular" style={{ marginTop: '2px', fontSize: 'var(--text-label)' }}>{formatDateTime(item.createdAt)}</div>
                      <p style={{ margin: '6px 0 0', fontSize: 'var(--text-ui)', color: 'var(--color-text-secondary)', maxWidth: '68ch', whiteSpace: 'pre-wrap' }}>{item.text}</p>
                    </div>
                    <div className="row" style={{ gap: '6px', flexShrink: 0 }}>
                      <button type="button" className="button button--small" onClick={() => { setEditing(item); setTitle(item.title); setText(item.text) }}>
                        <Pencil size={13} aria-hidden="true" /> Edit
                      </button>
                      <button
                        type="button"
                        className="button button--ghost-danger button--small"
                        onClick={() => setConfirmRemove(item)}
                        disabled={busy}
                      >
                        <Trash2 size={13} aria-hidden="true" /> Remove
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : null}
            {list.data && (page > 1 || list.data.hasMore) ? (
              <div className="row row--between" style={{ marginTop: '16px' }}>
                <button
                  type="button"
                  className="button button--small"
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  disabled={page === 1}
                >
                  Newer
                </button>
                <span className="hint">Page {page}</span>
                <button
                  type="button"
                  className="button button--small"
                  onClick={() => setPage((value) => value + 1)}
                  disabled={!list.data.hasMore}
                >
                  Older
                </button>
              </div>
            ) : null}
          </section>
        </div>

        <ConfirmDialog
          open={confirmRemove !== null}
          title={confirmRemove ? `Remove announcement “${confirmRemove.title}”?` : ''}
          message="This removes the announcement from Updates."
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
  return (
    <RequireLevel level="co-leader" notice="members">
      <LeadersPlayersInner />
    </RequireLevel>
  )
}

function LeadersPlayersInner() {
  const [clanFilter, setClanFilter] = useState<string | null>(null)
  const [listFilter, setListFilter] = useState<ListChoice>('all')
  const [homeClans, setHomeClans] = useState<{ tag: string; name: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const path = clanFilter
    ? `/api/leaders/players?clan=${encodeURIComponent(clanFilter)}`
    : '/api/leaders/players'
  const { data, error, loading, reload } = useApi<PlayersPayload>(path)
  const { data: publicClans } = useApi<PublicClans>('/api/public/clans')
  const badgeByTag = new Map((publicClans?.clans ?? []).map((c) => [c.tag.toUpperCase(), c.badgeUrl ?? null]))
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
      <AppLayout>
        <div className="page">
          <PageHeader
            title="Players"
            lede="Lock a clan's roster, then review missing, flagged, new, and handled players."
            action={
              <button type="button" className="button button--primary button--small" onClick={() => void lock('all')} disabled={busy}>
                Lock all rosters
              </button>
            }
          />

          {message ? <div className="ws-notice" role="status" style={{ marginBottom: '16px' }}>{message}</div> : null}

          <div className="ws-tabs" role="tablist" aria-label="Choose a clan">
            <button
              type="button"
              role="tab"
              className="ws-tab"
              aria-selected={clanFilter === null}
              onClick={() => setClanFilter(null)}
            >
              All clans
            </button>
            {homeClans.map((clan) => {
              const label = cleanText(clan.name, 40).replace(/^The Nations\s+/i, '')
              return (
                <button
                  key={clan.tag}
                  type="button"
                  role="tab"
                  className="ws-tab"
                  aria-selected={clanFilter === clan.tag}
                  onClick={() => setClanFilter(clan.tag)}
                >
                  <span className="row" style={{ gap: '6px', alignItems: 'center' }}>
                    <InlineClanBadge name={label} badgeUrl={badgeByTag.get(clan.tag.toUpperCase())} size={18} />
                    {label}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="row" role="group" aria-label="Choose a list" style={{ marginBottom: '18px', gap: '6px' }}>
            <button
              type="button"
              className="button button--small"
              aria-pressed={listFilter === 'all'}
              style={
                listFilter === 'all'
                  ? { background: 'var(--accent-tint)', borderColor: 'var(--accent-border)', color: 'var(--color-accent-strong)' }
                  : undefined
              }
              onClick={() => setListFilter('all')}
            >
              Show all
            </button>
            {PLAYER_LISTS.map((list) => (
              <button
                key={list.key}
                type="button"
                className="button button--small"
                aria-pressed={listFilter === list.key}
                style={
                  listFilter === list.key
                    ? { background: 'var(--accent-tint)', borderColor: 'var(--accent-border)', color: 'var(--color-accent-strong)' }
                    : undefined
                }
                onClick={() => setListFilter(list.key)}
              >
                {list.title}
              </button>
            ))}
          </div>

          {loading && !data ? <p className="hint">Loading rosters.</p> : null}
          {error ? (
            <div className="ws-notice ws-notice--error" role="alert">
              <div>
                <strong>The rosters are not available right now.</strong>
                <div style={{ marginTop: '2px' }}>{error.status === 503 ? 'The game data could not be read.' : error.message}</div>
              </div>
              <button type="button" className="button button--small" onClick={reload}>Try again</button>
            </div>
          ) : null}

          <div className="stack" style={{ gap: '20px' }}>
            {shownClans.map((clan) => {
              const combinedRows = shownLists.flatMap((list) =>
                clan[list.key].map((row) => ({ ...row, list })),
              )
              return (
                <section key={clan.tag} className="workspace-panel">
                  <div className="row row--between" style={{ alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                    <div className="row" style={{ alignItems: 'center', gap: '12px' }}>
                      <ClanInitial name={clan.name} />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 'var(--text-subsection)', color: 'var(--color-text)' }}>{cleanText(clan.name, 40)}</div>
                        <div className="row" style={{ gap: '10px', marginTop: '2px', fontSize: 'var(--text-small)', color: 'var(--color-muted)' }}>
                          <span className="tag">{clan.tag}</span>
                          {clan.memberCount != null ? <span>{plural(clan.memberCount, 'member')}</span> : null}
                          <span>{clan.rosterSize === 0 ? 'No roster yet' : `${plural(clan.rosterSize, 'player')} on roster`}</span>
                          <span>{clan.lockedAt ? `Locked ${formatDateTime(clan.lockedAt)}` : 'Never locked'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="row" style={{ gap: '6px' }}>
                      <button type="button" className="button button--small" onClick={() => void lock(clan.tag)} disabled={busy}>Lock roster</button>
                      <a className="button button--small" href={clanLink(clan.tag)} rel="noopener noreferrer" target="_blank">Clan link</a>
                      <a className="button button--small" href={chocolateClashLink(clan.tag)} rel="noopener noreferrer" target="_blank">Chocolate Clash</a>
                      <a className="button button--small" href={fwaPointsLink(clan.tag)} rel="noopener noreferrer" target="_blank">Points</a>
                    </div>
                  </div>

                  {!clan.available ? (
                    <p className="hint" style={{ marginTop: '14px' }}>
                      The game did not answer for this clan, so the four lists are not shown. Try again in a minute.
                    </p>
                  ) : clan.rosterSize === 0 ? (
                    <p className="hint" style={{ marginTop: '14px' }}>Lock this clan&apos;s roster to start tracking.</p>
                  ) : combinedRows.length === 0 ? (
                    <p className="hint" style={{ marginTop: '14px' }}>No players in the selected list.</p>
                  ) : (
                    <div className="table-wrap" style={{ marginTop: '14px' }}>
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Player</th>
                            <th>Tag</th>
                            <th>Status</th>
                            <th>Note</th>
                          </tr>
                        </thead>
                        <tbody>
                          {combinedRows.map((row) => (
                            <tr key={`${row.list.key}-${row.tag}`}>
                              <td><strong>{cleanText(row.name, 40)}</strong></td>
                              <td className="tag">{row.tag}</td>
                              <td><Pill tone={row.list.tone}>{row.list.state}</Pill></td>
                              <td className="hint">{row.note ?? '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )
            })}
          </div>

          {data && data.clans.length === 0 ? <EmptyState title="No home clans are set up yet." /> : null}
        </div>
      </AppLayout>
  )
}
