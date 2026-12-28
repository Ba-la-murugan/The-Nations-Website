import { Link } from 'react-router-dom'
import { EmptyState, LoadingBlock, PageHeader } from '../../components/ui'
import { AppLayout } from '../../components/AppLayout'
import { RequireSession } from '../../components/gates'
import { InstallPrompt } from '../../components/InstallPrompt'
import { useSession } from '../../lib/session'
import { useApi } from '../../lib/useApi'
import { formatDateTime } from '../../lib/format'
import type { Board, PulsePage } from '../../lib/types'
import { linkifyText } from '../PulsePage'

type AccountsSummary = {
  accounts: { tag: string; name: string | null; townHall: number | null; primary: boolean }[]
}

export function DashboardPage() {
  return (
    <RequireSession>
      <DashboardContent />
    </RequireSession>
  )
}

function DashboardContent() {
  const { viewer } = useSession()
  const pulse = useApi<PulsePage>('/api/public/pulse?page=1')
  const accounts = useApi<AccountsSummary>('/api/me/accounts')
  const isMember = (viewer?.level ?? 'guest') !== 'guest'
  const board = useApi<Board>(isMember ? '/api/members/board' : null)

  const name = viewer?.displayName?.trim() || 'Clasher'
  const unread = viewer?.unreadNotifications ?? 0
  const linkedList = accounts.data?.accounts ?? []
  const primaryAccount = linkedList.find((item) => item.primary) ?? linkedList[0] ?? null
  const openCwlCount = (board.data?.rows ?? []).filter((r) => r.state === 'open').length

  const welcomeLede = primaryAccount
    ? `Playing as ${primaryAccount.name ?? primaryAccount.tag}${primaryAccount.townHall ? ` (TH${primaryAccount.townHall})` : ''} · Your family overview and latest updates.`
    : isMember
      ? 'Your family overview, CWL tools, and latest updates from The Nations.'
      : 'Link your Clash of Clans account on your profile to unlock the CWL board and FWA base links.'

  const quickRows = isMember
    ? [
        { to: '/cwl', title: 'CWL board', desc: 'See which monthly throwaway CWL clans are open', action: 'Open board' },
        { to: '/bases', title: 'Base links', desc: 'Approved FWA war layouts grouped by Town Hall level', action: 'View bases' },
        { to: '/app/profile', title: 'Profile & linked accounts', desc: 'Manage Clash tags, Google/BAND/Discord logins, and passkeys', action: 'Manage' },
        { to: '/app/help', title: 'Help Desk', desc: 'Private threads between you and the admins', action: 'Open' },
      ]
    : [
        { to: '/app/profile', title: 'Link your Clash account', desc: 'Verify your player tag with an in-game API token to unlock member pages', action: 'Link now' },
        { to: '/app/notifications', title: 'Notifications', desc: 'Configure browser push alerts and notification categories', action: 'Configure' },
        { to: '/app/help', title: 'Help Desk', desc: 'Ask a leader or admin a question in a private thread', action: 'Ask' },
      ]

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title={`Welcome back, ${name}`}
          lede={welcomeLede}
          action={
            <div className="row">
              {isMember ? (
                <Link to="/cwl" className="button button--primary button--small">
                  Open CWL board
                </Link>
              ) : (
                <Link to="/app/profile" className="button button--primary button--small">
                  Link Clash account
                </Link>
              )}
              <Link to="/app/help" className="button button--small">
                New Help post
              </Link>
            </div>
          }
        />

        <div className="stat-strip-v2">
          <Link to="/app/profile" className="stat-strip-v2__cell">
            <span className="stat-strip-v2__label">Linked Clash accounts</span>
            <span className="stat-strip-v2__val">
              {accounts.loading && !accounts.data ? '…' : linkedList.length}
            </span>
            <span className="stat-strip-v2__sub">
              {primaryAccount
                ? `Primary: ${primaryAccount.name ?? primaryAccount.tag}${primaryAccount.townHall ? ` (TH${primaryAccount.townHall})` : ''}`
                : 'Link on Profile to verify'}
            </span>
          </Link>

          <Link to="/app/notifications" className="stat-strip-v2__cell">
            <span className="stat-strip-v2__label">Unread notifications</span>
            <span className="stat-strip-v2__val">{unread}</span>
            <span className="stat-strip-v2__sub">
              {unread > 0 ? 'Open notifications to review' : 'All caught up'}
            </span>
          </Link>

          <Link to={isMember ? '/cwl' : '/app/help'} className="stat-strip-v2__cell">
            <span className="stat-strip-v2__label">{isMember ? 'Open CWL clans' : 'Private support'}</span>
            <span className="stat-strip-v2__val">
              {isMember ? (board.loading && !board.data ? '…' : openCwlCount) : 'Help Desk'}
            </span>
            <span className="stat-strip-v2__sub">
              {isMember ? 'Updated live from the bot' : 'Visible only to you and admins'}
            </span>
          </Link>
        </div>

        <section className="section" style={{ marginTop: 0 }}>
          <div className="section-head" style={{ marginBottom: '10px' }}>
            <h2 style={{ fontSize: '1.05rem' }}>Quick access</h2>
          </div>
          <div className="hairline-list">
            {quickRows.map((row) => (
              <Link key={row.to} to={row.to} className="hairline-row-link">
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.92rem', color: 'var(--color-text)' }}>
                    {row.title}
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--color-muted)', marginTop: '2px' }}>
                    {row.desc}
                  </div>
                </div>
                <span style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--color-accent-strong)', whiteSpace: 'nowrap' }}>
                  {row.action} →
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section className="section">
          <div className="section-head" style={{ marginBottom: '10px' }}>
            <div>
              <h2 style={{ fontSize: '1.05rem' }}>Latest from The Pulse</h2>
              <p className="hint" style={{ marginTop: '2px' }}>Times shown in your local timezone.</p>
            </div>
            <Link to="/pulse" className="button button--small">All news</Link>
          </div>

          {pulse.loading && !pulse.data ? <LoadingBlock label="Loading news" rows={2} /> : null}
          {pulse.data && pulse.data.items.length === 0 ? <EmptyState title="No news yet." /> : null}
          {pulse.data && pulse.data.items.length > 0 ? (
            <div className="hairline-list">
              {pulse.data.items.slice(0, 3).map((item) => (
                <article
                  key={item.id}
                  className="hairline-row"
                  style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px' }}
                >
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 600, color: 'var(--color-text)' }}>
                      {item.title}
                    </h3>
                    <div style={{ marginTop: '4px', fontSize: '0.845rem', color: 'var(--color-muted)', maxWidth: '72ch' }}>
                      {linkifyText(item.text)}
                    </div>
                  </div>
                  <span className="hint tabular" style={{ whiteSpace: 'nowrap', fontSize: '0.75rem', flexShrink: 0 }}>
                    {formatDateTime(item.createdAt)}
                  </span>
                </article>
              ))}
            </div>
          ) : null}
        </section>

        <InstallPrompt />
      </div>
    </AppLayout>
  )
}
