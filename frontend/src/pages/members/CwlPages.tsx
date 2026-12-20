import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, ExternalLink, RefreshCw, Shield, Swords } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { MembersNotice } from '../../components/gates'
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Pill } from '../../components/ui'
import { useApi, usePolling } from '../../lib/useApi'
import { useSession } from '../../lib/session'
import { clanLink, formatDateTime, leagueName, timeAgo } from '../../lib/format'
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
          <h1 style={{ fontSize: '1.5rem' }}>The bot&apos;s data is not available right now.</h1>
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
  usePolling(reload, 60_000, Boolean(data))
  const state = useMembersState(error)

  const memberGate = MemberGate(access)
  if (memberGate) return memberGate

  const checkedAt = data?.checkedAt ?? null
  const age = ageInMs(checkedAt)
  const stale = age !== null && age > STALE_AFTER_MS
  const dead = age !== null && age > DEAD_AFTER_MS

  if (state) {
    const gate = <Gate state={state} error={error} onRetry={reload} />
    return state === 'members' && !access.loggedIn ? gate : <AppLayout>{gate}</AppLayout>
  }

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title="CWL board"
          lede="Which home clans are open right now, straight from the Nations bot."
        >
          <div className="row">
            <button type="button" className="button button--small" onClick={reload} disabled={loading}>
              <RefreshCw size={14} aria-hidden="true" />
              Refresh
            </button>
            {checkedAt ? (
              <Pill tone={dead ? 'red' : 'muted'}>
                <CalendarClock size={12} aria-hidden="true" />
                {stale ? `Data from ${formatDateTime(checkedAt)}` : `Checked ${timeAgo(checkedAt)}`}
              </Pill>
            ) : null}
          </div>
        </PageHeader>

        {dead ? (
          <div className="card" role="status" style={{ marginBottom: 'var(--space-6)' }}>
            <h2 className="card-title">The bot is not answering right now.</h2>
            <p className="card-text">
              The spots and join links are hidden until the bot answers again.
            </p>
          </div>
        ) : null}

        {loading && !data ? <LoadingBlock label="Loading the board" rows={4} /> : null}
        {data && data.rows.length === 0 ? <EmptyState title="No CWL clans are listed yet." /> : null}

        {data && data.rows.length > 0 ? (
          <div className="grid grid--2">
            {data.rows.map((row) => {
              const free = Math.max(0, row.spots - row.filled)
              const showSpots = row.state === 'open' && !dead

              return (
                <article
                  key={`${row.tag}-${row.month}`}
                  className="card card--glow"
                  style={{ height: '100%', display: 'flex', flexDirection: 'column' }}
                >
                  <div className="row row--between">
                    <h2 className="card-title" style={{ margin: 0 }}>{row.name}</h2>
                    <Pill tone={STATE_TONE[row.state]}>{STATE_TEXT[row.state]}</Pill>
                  </div>
                  <p className="tag" style={{ marginTop: 'var(--space-2)' }}>{row.tag}</p>
                  <p className="hint" style={{ marginTop: 'var(--space-2)' }}>
                    {leagueName(row.league)} · {row.month}
                  </p>
                  {showSpots ? (
                    <p className="card-text" style={{ marginTop: 'var(--space-2)' }}>
                      {row.filled}/{row.spots} filled, {free} spot{free === 1 ? '' : 's'} open
                    </p>
                  ) : null}
                  {row.state === 'started' ? (
                    <p className="card-text" style={{ marginTop: 'var(--space-2)' }}>
                      CWL started. Join only for your attacks.
                    </p>
                  ) : null}
                  {showSpots ? (
                    <a
                      className="button button--primary"
                      href={clanLink(row.tag)}
                      rel="noopener noreferrer"
                      target="_blank"
                      style={{ marginTop: 'auto', alignSelf: 'flex-start' }}
                    >
                      <Shield size={15} aria-hidden="true" />
                      Join
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  ) : null}
                </article>
              )
            })}
          </div>
        ) : null}

        <p className="hint" style={{ marginTop: 'var(--space-6)' }}>
          The board asks for fresh data every minute while this page is open. Last check:{' '}
          {checkedAt ? formatDateTime(checkedAt) : 'unknown'}.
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

  const memberGate = MemberGate(access)
  if (memberGate) return memberGate

  const accounts = accountsQuery.data?.accounts ?? []
  const highestTownHall = highestRuleTownHall(data)
  // The chosen level stays in the list so the picker never shows a blank value.
  const topLevel = Math.max(highestTownHall, townHall)
  const levels = useMemo(
    () => Array.from({ length: topLevel - MIN_TOWN_HALL + 1 }, (_, index) => MIN_TOWN_HALL + index),
    [topLevel],
  )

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
          title="Which clan do I join?"
          lede="Pick your Town Hall or one of your linked accounts. The page shows the leagues that run a clan for it, and the clans open now."
        />

        <div className="row" style={{ alignItems: 'flex-end' }}>
          {accounts.length > 0 ? (
            <div className="field" style={{ maxWidth: '18rem' }}>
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

          <div className="field" style={{ maxWidth: '18rem' }}>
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

        {loading && !data ? <LoadingBlock label="Loading clans" rows={3} /> : null}

        {data && !data.hasRule ? (
          <div className="state" style={{ marginTop: 'var(--space-6)' }}>
            <h2>The CWL team has not set this up yet.</h2>
            <p>Ask in BAND and a leader will help you pick a clan.</p>
          </div>
        ) : null}

        {data && data.hasRule && data.leagues.length === 0 ? (
          <div className="state" style={{ marginTop: 'var(--space-6)' }}>
            <h2>There is no CWL clan for Town Hall {townHall} right now.</h2>
            <p>Ask in BAND.</p>
          </div>
        ) : null}

        {data && data.leagues.length > 0 ? (
          <div className="stack" style={{ marginTop: 'var(--space-6)' }}>
            {data.leagues.map((league) => (
              <section key={league.league} className="card">
                <h2 className="card-title">{leagueName(league.league)}</h2>
                {league.clans.length === 0 ? (
                  <p className="card-text">
                    No {leagueName(league.league)} clan is open right now. Check back soon, or ask in
                    BAND.
                  </p>
                ) : (
                  <div className="stack" style={{ marginTop: 'var(--space-3)' }}>
                    {league.clans.map((clan) => {
                      const free = Math.max(0, clan.spots - clan.filled)
                      return (
                        <div key={clan.tag} className="row row--between">
                          <div>
                            <strong>{clan.name}</strong> <span className="tag">{clan.tag}</span>
                            <p className="hint">{clan.filled}/{clan.spots} filled, {free} open</p>
                          </div>
                          <a className="button button--small button--primary" href={clanLink(clan.tag)} rel="noopener noreferrer" target="_blank">
                            Join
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
  const state = useMembersState(error)
  const links = useMemo(() => data?.links ?? [], [data])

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
          lede="Base layouts for each Town Hall, highest first. Only links that open in Clash of Clans are shown."
        />

        {loading && !data ? <LoadingBlock label="Loading base links" rows={4} /> : null}
        {data && links.length === 0 ? <EmptyState title="No base links are set up yet." /> : null}

        <div className="stack">
          {links.map((link) => (
            <div key={link.level} className="card row row--between">
              <div className="row">
                <Swords size={18} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
                <strong className="tabular">TH{link.level}</strong>
              </div>
              <a className="button button--small" href={link.url} rel="noopener noreferrer" target="_blank">
                Open in game
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            </div>
          ))}
        </div>
      </div>
    </AppLayout>
  )
}
