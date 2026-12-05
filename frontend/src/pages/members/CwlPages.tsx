import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, ExternalLink, RefreshCw, Shield, Swords } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { MembersNotice } from '../../components/gates'
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Pill } from '../../components/ui'
import { useApi, usePolling } from '../../lib/useApi'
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

function useMembersState(error: ApiFailure | null) {
  if (!error) return null
  if (error.status === 401 || error.status === 403) return 'members'
  if (error.status === 503 || error.status === 502) return 'bot'
  if (error.status === 404) return 'missing'
  return null
}

function Gate({ state, error, onRetry }: { state: 'members' | 'bot' | 'missing' | null; error: ApiFailure | null; onRetry: () => void }) {
  if (state === 'members') return <MembersNotice />
  if (state === 'bot') {
    return (
      <div className="page" style={{ maxWidth: '42rem' }}>
        <div className="card">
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
  const { data, error, loading, reload } = useApi<Board>('/api/members/board')
  usePolling(reload, 60_000, Boolean(data))
  const state = useMembersState(error)

  if (state) return <Gate state={state} error={error} onRetry={reload} />

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          eyebrow="Members"
          title="CWL board"
          lede="Which home clans are open right now, straight from the Nations bot."
        >
          <div className="row">
            <button type="button" className="button button--small" onClick={reload} disabled={loading}>
              <RefreshCw size={14} aria-hidden="true" />
              Refresh
            </button>
            {data?.checkedAt ? (
              <Pill tone="muted">
                <CalendarClock size={12} aria-hidden="true" />
                {timeAgo(data.checkedAt)}
              </Pill>
            ) : null}
          </div>
        </PageHeader>

        {loading && !data ? <LoadingBlock label="Loading the board" rows={4} /> : null}
        {data && data.rows.length === 0 ? <EmptyState title="No CWL clans are listed yet." /> : null}

        {data && data.rows.length > 0 ? (
          <div className="grid grid--2">
            {data.rows.map((row) => {
              const free = Math.max(0, row.spots - row.filled)
              return (
                <article key={`${row.tag}-${row.month}`} className="card card--glow">
                  <div className="row row--between" style={{ alignItems: 'baseline' }}>
                    <h2 style={{ fontSize: '1.125rem' }}>{row.name}</h2>
                    <Pill tone={STATE_TONE[row.state]}>{STATE_TEXT[row.state]}</Pill>
                  </div>
                  <p className="tag">{row.tag}</p>
                  <p className="hint" style={{ marginTop: 'var(--space-2)' }}>
                    {leagueName(row.league)} · {row.month}
                  </p>
                  <p className="card-text" style={{ marginTop: 'var(--space-2)' }}>
                    {row.state === 'open'
                      ? `${row.filled}/${row.spots} filled, ${free} spot${free === 1 ? '' : 's'} open`
                      : row.state === 'started'
                        ? 'CWL started. Join only for your attacks.'
                        : STATE_TEXT[row.state]}
                  </p>
                  {row.state === 'open' ? (
                    <a className="button button--primary" href={clanLink(row.tag)} rel="noopener noreferrer" target="_blank" style={{ marginTop: 'var(--space-4)' }}>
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
          {data?.checkedAt ? formatDateTime(data.checkedAt) : 'unknown'}.
        </p>
      </div>
    </AppLayout>
  )
}

export function WhichClanPage() {
  const [townHall, setTownHall] = useState(18)
  const { data, error, loading, reload } = useApi<WhichClan>(`/api/members/which-clan?th=${townHall}`, [townHall])
  const state = useMembersState(error)

  if (state) return <Gate state={state} error={error} onRetry={reload} />

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          eyebrow="Members"
          title="Which clan do I join?"
          lede="Pick your Town Hall. The page shows the leagues that run a clan for it, and the clans open now."
        />

        <div className="field" style={{ maxWidth: '18rem' }}>
          <label htmlFor="th">Town Hall level</label>
          <select id="th" className="select" value={townHall} onChange={(event) => setTownHall(Number(event.target.value))}>
            {Array.from({ length: 23 }, (_, index) => index + 8).map((level) => (
              <option key={level} value={level}>Town Hall {level}</option>
            ))}
          </select>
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
                <h2 style={{ fontSize: '1.125rem' }}>{leagueName(league.league)}</h2>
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
  const { data, error, loading, reload } = useApi<{ links: BaseLink[] }>('/api/members/bases')
  const state = useMembersState(error)
  const links = useMemo(() => data?.links ?? [], [data])

  if (state) return <Gate state={state} error={error} onRetry={reload} />

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          eyebrow="Members"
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
                <strong>Town Hall {link.level}</strong>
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
