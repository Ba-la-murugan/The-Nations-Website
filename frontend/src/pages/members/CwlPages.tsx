import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, ExternalLink, RefreshCw, Shield, Swords } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { InlineClanBadge } from '../../components/BrandIcons'
import { MembersNotice } from '../../components/gates'
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Pill } from '../../components/ui'
import { useApi, usePolling } from '../../lib/useApi'
import { useSession } from '../../lib/session'
import { clanLink, formatDateTime, leagueName, safeHttpsUrl, timeAgo } from '../../lib/format'
import type { BaseLink, Board, BoardRow, WhichClan } from '../../lib/types'
import { ApiFailure } from '../../lib/api'

const STATE_TONE: Record<BoardRow['state'], 'accent' | 'red' | 'green' | 'muted'> = {
  open: 'green',
  full: 'red',
  started: 'accent',
  finished: 'muted',
  not_open: 'muted',
  no_data: 'muted',
}

const STATE_TEXT: Record<BoardRow['state'], string> = {
  open: 'Open',
  full: 'Full',
  started: 'CWL started',
  finished: 'CWL finished',
  not_open: 'Not open yet',
  no_data: 'No data right now',
}

// S11: data older than five minutes shows its time; older than an hour, the
// bot is taken as down and the spots and join links are hidden.
const STALE_AFTER_MS = 5 * 60 * 1000
const DEAD_AFTER_MS = 60 * 60 * 1000

const MIN_TOWN_HALL = 8
const MAX_TOWN_HALL = 30

const DEFAULT_TOWN_HALL = 18

type LinkedAccount = {
  tag: string
  name: string | null
  townHall: number | null
}

type AccountsPayload = { accounts: LinkedAccount[] }

// The rule's highest Town Hall is meant to bound the picker. The members' API
// does not send it yet, so the field stays optional and the picker keeps the
// API's own 8 to 30 range until it does.
type WhichClanPayload = WhichClan & {
  maxTownHall?: number | null
  rule?: { maxTownHall?: number | null } | null
}

function highestRuleTownHall(payload: WhichClanPayload | null): number {
  const value = payload?.maxTownHall ?? payload?.rule?.maxTownHall ?? MAX_TOWN_HALL
  if (!Number.isFinite(value)) return MAX_TOWN_HALL
  return Math.min(MAX_TOWN_HALL, Math.max(MIN_TOWN_HALL, value))
}

function ageInMs(iso: string | null): number | null {
  if (!iso) return null
  const saved = new Date(iso).getTime()
  if (Number.isNaN(saved)) return null
  return Date.now() - saved
}

function useMembersState(error: ApiFailure | null) {
  if (!error) return null
  if (error.status === 401 || error.status === 403) return 'members'
  if (error.status === 503 || error.status === 502) return 'bot'
  if (error.status === 404) return 'missing'
  return null
}

function useMemberAccess() {
  const { viewer, loading, error } = useSession()
  const loggedIn = Boolean(viewer?.loggedIn)
  const allowed = Boolean(viewer?.loggedIn && viewer.level !== 'guest')
  return { loggedIn, allowed, loading, error }
}

function MemberGate({
  loading,
  loggedIn,
  allowed,
  error,
}: {
  loading: boolean
  loggedIn: boolean
  allowed: boolean
  error: ApiFailure | null
}) {
  if (loading) {
    return (
      <div className="page">
        <LoadingBlock label="Checking your session" rows={2} />
      </div>
    )
  }
  if (!allowed && error) {
    const content = (
      <div className="page">
        <ErrorState error={error} />
      </div>
    )
    return loggedIn ? <AppLayout>{content}</AppLayout> : content
  }
  if (!allowed) {
    return loggedIn ? <AppLayout><MembersNotice /></AppLayout> : <MembersNotice />
  }
  return null
}

function Gate({ state, error, onRetry }: { state: 'members' | 'bot' | 'missing' | null; error: ApiFailure | null; onRetry: () => void }) {
  if (state === 'members') return <MembersNotice />
  if (state === 'bot') {
    return (
      <div className="page">
        <div className="card" style={{ maxWidth: '42rem' }}>
          <h1>The bot&apos;s data is not available right now.</h1>
          <p className="lede" style={{ marginTop: 'var(--space-3)' }}>
            The CWL board reads from the Nations bot. Try again in a few minutes, or ask in BAND.
          </p>
          <button type="button" className="button" onClick={onRetry}>Try again</button>
        </div>
      </div>
    )
  }
  if (state === 'missing') {
    return (
      <div className="page">
        <EmptyState title="That page does not exist.">
          <Link to="/cwl">Back to the CWL board</Link>
        </EmptyState>
      </div>
    )
  }
  return error ? <div className="page"><ErrorState error={error} onRetry={onRetry} /></div> : null
}

export function CwlBoardPage() {
  const access = useMemberAccess()
  const { data, error, loading, reload } = useApi<Board>(access.allowed ? '/api/members/board' : null)
  const [filter, setFilter] = useState<'all' | 'open' | 'full' | 'started'>('all')
  const [query, setQuery] = useState('')
  usePolling(reload, 60_000, Boolean(data))
  const state = useMembersState(error)

  const memberGate = MemberGate(access)
  if (memberGate) return memberGate

  const checkedAt = data?.checkedAt ?? null
  const age = ageInMs(checkedAt)
  const stale = Boolean(data) && (age === null || age > STALE_AFTER_MS)
  const dead = Boolean(data) && (age === null || age > DEAD_AFTER_MS)

  if (state) {
    const gate = <Gate state={state} error={error} onRetry={reload} />
    return state === 'members' && !access.loggedIn ? gate : <AppLayout>{gate}</AppLayout>
  }

  const filteredRows = (data?.rows ?? []).filter((row) => {
    if (filter !== 'all' && row.state !== filter) return false
    const needle = query.trim().toLowerCase()
    if (needle && !row.name.toLowerCase().includes(needle) && !row.tag.toLowerCase().includes(needle) && !leagueName(row.league).toLowerCase().includes(needle)) {
      return false
    }
    return true
  })

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title="CWL board"
          lede="Live roster openings across monthly throwaway CWL clans, straight from the Nations bot."
          action={
            <div className="row">
              <Link to="/cwl/which-clan" className="button button--small">
                Which clan fits me?
              </Link>
              <button type="button" className="button button--small" onClick={reload} disabled={loading}>
                <RefreshCw size={14} aria-hidden="true" />
                Refresh
              </button>
            </div>
          }
        />

        {dead ? (
          <div className="ws-notice ws-notice--warn" role="status" style={{ marginBottom: '20px' }}>
            <div>
              <strong>The bot is not answering right now.</strong>
              <div style={{ marginTop: '2px', opacity: 0.9 }}>
                Spots and join links are hidden until the bot answers again.
              </div>
            </div>
          </div>
        ) : null}

        {loading && !data ? <LoadingBlock label="Loading the board" rows={4} /> : null}
        {data && data.rows.length === 0 ? <EmptyState title="No CWL clans are listed yet." /> : null}

        {data && data.rows.length > 0 ? (
          <>
            <div className="row row--between" style={{ marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
              <div className="row" style={{ gap: '6px' }}>
                {(['all', 'open', 'full', 'started'] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    className="button button--small"
                    style={
                      filter === key
                        ? { background: 'var(--accent-tint)', borderColor: 'var(--accent-border)', color: 'var(--color-accent-strong)' }
                        : undefined
                    }
                    onClick={() => setFilter(key)}
                  >
                    {key === 'all' ? 'All' : key === 'open' ? 'Open' : key === 'full' ? 'Full' : 'Started'}
                  </button>
                ))}
              </div>
              <input
                type="search"
                className="input"
                style={{ maxWidth: '240px', padding: '6px 10px' }}
                placeholder="Filter by clan or league..."
                aria-label="Filter CWL clans"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Clan</th>
                    <th>League</th>
                    <th>Spots</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--color-muted)', padding: '24px' }}>
                        No clans match your filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => {
                      const free = Math.max(0, row.spots - row.filled)
                      const showSpots = row.state === 'open' && !dead

                      return (
                        <tr key={`${row.tag}-${row.month}`}>
                          <td>
                            <span className="row" style={{ gap: '8px', alignItems: 'center' }}>
                              <InlineClanBadge name={row.name} badgeUrl={row.badgeUrl} size={36} />
                              <span>
                                <strong>{row.name}</strong>
                                <div className="tag" style={{ fontSize: 'var(--text-label)' }}>{row.tag}</div>
                              </span>
                            </span>
                          </td>
                          <td>
                            {leagueName(row.league)}
                            <div className="hint" style={{ fontSize: 'var(--text-label)' }}>{row.month}</div>
                          </td>
                          <td className="tabular">
                            {showSpots ? (
                              <>
                                <strong style={{ color: 'var(--color-green-text)' }}>{free} open</strong> / {row.spots}
                              </>
                            ) : (
                              <span className="hint">{row.state === 'started' ? 'In progress' : '-'}</span>
                            )}
                          </td>
                          <td>
                            <Pill tone={STATE_TONE[row.state]}>{STATE_TEXT[row.state]}</Pill>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {showSpots ? (
                              <a
                                className="button button--primary button--small"
                                href={clanLink(row.tag)}
                                rel="noopener noreferrer"
                                target="_blank"
                              >
                                <Shield size={13} aria-hidden="true" />
                                Open in game
                                <ExternalLink size={12} aria-hidden="true" />
                              </a>
                            ) : (
                              <span className="hint">{row.state === 'started' ? 'Join for hits only' : '-'}</span>
                            )}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : null}

        <p className="hint" style={{ marginTop: '16px' }}>
          Refreshes every minute while open.{' '}
          {checkedAt && age !== null
            ? stale
              ? `Data from ${formatDateTime(checkedAt)}`
              : `Checked ${timeAgo(checkedAt)}`
            : 'Last check: unknown'}
          .
        </p>
      </div>
    </AppLayout>
  )
}

export function WhichClanPage() {
  const access = useMemberAccess()
  const [townHall, setTownHall] = useState(DEFAULT_TOWN_HALL)
  const [accountTag, setAccountTag] = useState('')
  const { data, error, loading, reload } = useApi<WhichClanPayload>(
    access.allowed ? `/api/members/which-clan?th=${townHall}` : null,
    [townHall],
  )
  const accountsQuery = useApi<AccountsPayload>(access.allowed ? '/api/me/accounts' : null)
  const state = useMembersState(error)

  const accounts = accountsQuery.data?.accounts ?? []
  const highestTownHall = highestRuleTownHall(data)
  // The chosen level stays in the list so the picker never shows a blank value.
  const topLevel = Math.max(highestTownHall, townHall)
  const levels = useMemo(
    () => Array.from({ length: topLevel - MIN_TOWN_HALL + 1 }, (_, index) => MIN_TOWN_HALL + index),
    [topLevel],
  )

  const memberGate = MemberGate(access)
  if (memberGate) return memberGate

  if (state) {
    const gate = <Gate state={state} error={error} onRetry={reload} />
    return state === 'members' && !access.loggedIn ? gate : <AppLayout>{gate}</AppLayout>
  }

  function chooseAccount(value: string) {
    setAccountTag(value)
    const account = accounts.find((item) => item.tag === value)
    const level = account?.townHall ?? null
    if (level && level >= MIN_TOWN_HALL && level <= MAX_TOWN_HALL) setTownHall(level)
  }

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title="Which CWL clan?"
          lede="Pick your Town Hall level or a linked account to see which monthly throwaway clans fit you."
          action={
            <Link to="/cwl" className="button button--small">
              View full CWL board
            </Link>
          }
        />

        <div className="workspace-panel" style={{ maxWidth: '680px', marginBottom: '24px' }}>
          <div className="field-row-2">
            {accounts.length > 0 ? (
              <div className="field">
                <label htmlFor="account">Your linked account</label>
                <select
                  id="account"
                  className="select"
                  value={accountTag}
                  onChange={(event) => chooseAccount(event.target.value)}
                >
                  <option value="">Pick an account</option>
                  {accounts.map((account) => (
                    <option key={account.tag} value={account.tag}>
                      {account.name ?? account.tag}
                      {account.townHall ? ` · TH${account.townHall}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="field">
              <label htmlFor="th">Town Hall level</label>
              <select
                id="th"
                className="select"
                value={townHall}
                onChange={(event) => {
                  setTownHall(Number(event.target.value))
                  setAccountTag('')
                }}
              >
                {levels.map((level) => (
                  <option key={level} value={level}>Town Hall {level}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {loading && !data ? <LoadingBlock label="Loading clans" rows={3} /> : null}

        {data && !data.hasRule ? (
          <div className="ws-notice" style={{ maxWidth: '680px' }}>
            <div>
              <strong>The CWL team has not set this up yet.</strong>
              <div style={{ marginTop: '2px', color: 'var(--color-muted)' }}>Ask in BAND and a leader will help you pick a clan.</div>
            </div>
          </div>
        ) : null}

        {data && data.hasRule && data.leagues.length === 0 ? (
          <div className="ws-notice" style={{ maxWidth: '680px' }}>
            <div>
              <strong>There is no CWL clan for Town Hall {townHall} right now.</strong>
              <div style={{ marginTop: '2px', color: 'var(--color-muted)' }}>Ask in BAND.</div>
            </div>
          </div>
        ) : null}

        {data && data.leagues.length > 0 ? (
          <div className="stack" style={{ maxWidth: '680px' }}>
            {data.leagues.map((league) => (
              <section key={league.league} className="workspace-panel">
                <div style={{ fontWeight: 600, fontSize: 'var(--text-body)', marginBottom: '10px' }}>
                  {leagueName(league.league)}
                </div>
                {league.clans.length === 0 ? (
                  <p className="hint" style={{ margin: 0 }}>
                    No {leagueName(league.league)} clan is open right now. Check back soon, or ask in BAND.
                  </p>
                ) : (
                  <div className="hairline-list">
                    {league.clans.map((clan) => {
                      const free = Math.max(0, clan.spots - clan.filled)
                      return (
                        <div key={clan.tag} className="hairline-row row row--between">
                          <div>
                            <strong>{clan.name}</strong> <span className="tag">{clan.tag}</span>
                            <div className="hint" style={{ marginTop: '2px' }}>
                              <strong style={{ color: 'var(--ok-text)' }}>{free} open</strong> · {clan.filled}/{clan.spots} filled
                            </div>
                          </div>
                          <a className="button button--small button--primary" href={clanLink(clan.tag)} rel="noopener noreferrer" target="_blank">
                            Open in game
                            <ExternalLink size={12} aria-hidden="true" />
                          </a>
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            ))}
          </div>
        ) : null}
      </div>
    </AppLayout>
  )
}

export function BasesPage() {
  const access = useMemberAccess()
  const { data, error, loading, reload } = useApi<{ links: BaseLink[] }>(access.allowed ? '/api/members/bases' : null)
  const [copiedLevel, setCopiedLevel] = useState<number | null>(null)
  const state = useMembersState(error)
  const links = useMemo(
    () =>
      (data?.links ?? []).flatMap((item) => {
        const safe = safeHttpsUrl(item.url)
        return safe ? [{ level: item.level, url: safe }] : []
      }),
    [data],
  )

  const memberGate = MemberGate(access)
  if (memberGate) return memberGate
  if (state) {
    const gate = <Gate state={state} error={error} onRetry={reload} />
    return state === 'members' && !access.loggedIn ? gate : <AppLayout>{gate}</AppLayout>
  }

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title="FWA base links"
          lede="Approved Farm War Alliance layouts for each Town Hall, highest first."
        />

        {loading && !data ? <LoadingBlock label="Loading base links" rows={4} /> : null}
        {data && links.length === 0 ? <EmptyState title="No base links are set up yet." /> : null}

        <div className="hairline-list">
          {links.map((link) => (
            <div key={link.level} className="hairline-row row row--between">
              <div className="row" style={{ gap: '10px' }}>
                <Swords size={15} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
                <strong className="tabular">Town Hall {link.level}</strong>
              </div>
              <div className="row" style={{ gap: '8px' }}>
                <button
                  type="button"
                  className="button button--small"
                  onClick={() => {
                    void navigator.clipboard?.writeText(link.url).then(() => {
                      setCopiedLevel(link.level)
                      window.setTimeout(() => setCopiedLevel((prev) => (prev === link.level ? null : prev)), 1800)
                    })
                  }}
                >
                  {copiedLevel === link.level ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                  {copiedLevel === link.level ? 'Copied' : 'Copy'}
                </button>
                <a className="button button--primary button--small" href={link.url} rel="noopener noreferrer" target="_blank">
                  Open in game
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppLayout>
  )
}
