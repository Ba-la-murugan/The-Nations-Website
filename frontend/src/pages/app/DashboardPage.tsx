import { Link } from 'react-router-dom'
import { Bell, MessageSquare, Shield, Swords, User } from 'lucide-react'
import { EmptyState, LoadingBlock, PageHeader } from '../../components/ui'
import { AppLayout } from '../../components/AppLayout'
import { InlineClanBadge, LeagueIcon, TownHallBadge } from '../../components/BrandIcons'
import { RequireSession } from '../../components/gates'
import { InstallPrompt } from '../../components/InstallPrompt'
import { useSession } from '../../lib/session'
import { useApi } from '../../lib/useApi'
import { formatDateTime } from '../../lib/format'
import type { Board, PulsePage } from '../../lib/types'
import { linkifyText } from '../PulsePage'

type AccountsSummary = {
  accounts: {
    tag: string
    name: string | null
    townHall: number | null
    clanName?: string | null
    clanBadgeUrl?: string | null
    leagueName?: string | null
    leagueIconUrl?: string | null
    primary: boolean
  }[]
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
        { to: '/cwl', icon: Swords, title: 'CWL board', desc: 'See which monthly throwaway CWL clans are open', action: 'Open board' },
        { to: '/bases', icon: Shield, title: 'Base links', desc: 'Approved FWA war layouts grouped by Town Hall level', action: 'View bases' },
        { to: '/app/profile', icon: User, title: 'Profile & linked accounts', desc: 'Manage Clash tags, Google/BAND/Discord logins, and passkeys', action: 'Manage' },
        { to: '/app/help', icon: MessageSquare, title: 'Help Desk', desc: 'Private threads between you and the admins', action: 'Open' },
      ]
    : [
        { to: '/app/profile', icon: User, title: 'Link your Clash account', desc: 'Verify your player tag with an in-game API token to unlock member pages', action: 'Link now' },
        { to: '/app/notifications', icon: Bell, title: 'Notifications', desc: 'Configure browser push alerts and notification categories', action: 'Configure' },
        { to: '/app/help', icon: MessageSquare, title: 'Help Desk', desc: 'Ask a leader or admin a question in a private thread', action: 'Ask' },
      ]

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title={`Welcome back, ${name}`}
          lede={welcomeLede}
          action={
            <div className="row" style={{ gap: '8px' }}>
              {isMember ? (
                <Link to="/cwl" className="button button--primary">
                  Open CWL board
                </Link>
              ) : (
                <Link to="/app/profile" className="button button--primary">
                  Link Clash account
                </Link>
              )}
              <Link to="/app/help" className="button">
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
            <span className="stat-strip-v2__sub" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              {primaryAccount ? (
                <>
                  <LeagueIcon name={primaryAccount.leagueName} iconUrl={primaryAccount.leagueIconUrl} size={18} />
                  <InlineClanBadge name={primaryAccount.clanName} badgeUrl={primaryAccount.clanBadgeUrl} size={18} />
                  <span>{primaryAccount.name ?? primaryAccount.tag}</span>
                  <TownHallBadge level={primaryAccount.townHall} />
                </>
              ) : (
                'Link on Profile to verify'
              )}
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
          <div className="section-head">
            <h2>Quick access</h2>
          </div>
          <div className="hairline-list">
            {quickRows.map((row) => {
              const Icon = row.icon
              return (
                <Link key={row.to} to={row.to} className="hairline-row-link" style={{ alignItems: 'center' }}>
                  <div className="row" style={{ gap: '12px', alignItems: 'center', minWidth: 0 }}>
                    <span className="quick-row-icon" aria-hidden="true">
                      <Icon size={16} />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 'var(--text-body)', color: 'var(--color-text)' }}>
                        {row.title}
                      </div>
                      <div style={{ fontSize: 'var(--text-small)', color: 'var(--color-muted)', marginTop: '2px' }}>
                        {row.desc}
                      </div>
                    </div>
                  </div>
                  <span style={{ fontSize: 'var(--text-small)', fontWeight: 600, color: 'var(--color-accent-strong)', whiteSpace: 'nowrap' }}>
                    {row.action} →
                  </span>
                </Link>
              )
            })}
          </div>
        </section>

        <section className="section">
          <div className="section-head">
            <div>
              <h2>Latest Updates</h2>
              <p className="hint" style={{ marginTop: '2px' }}>Times shown in your local timezone.</p>
            </div>
            <Link to="/updates" className="button button--small">All updates</Link>
          </div>

          {pulse.loading && !pulse.data ? <LoadingBlock label="Loading updates" rows={2} /> : null}
          {pulse.data && pulse.data.items.length === 0 ? <EmptyState title="No updates yet." /> : null}
          {pulse.data && pulse.data.items.length > 0 ? (
            <div className="hairline-list">
              {pulse.data.items.slice(0, 3).map((item) => (
                <article
                  key={item.id}
                  className="hairline-row"
                  style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px' }}
                >
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ margin: 0, fontSize: 'var(--text-body)', fontWeight: 600, color: 'var(--color-text)' }}>
                      {item.title}
                    </h3>
                    <div style={{ marginTop: '4px', fontSize: 'var(--text-ui)', color: 'var(--color-muted)', maxWidth: '72ch' }}>
                      {linkifyText(item.text)}
                    </div>
                  </div>
                  <span className="hint tabular" style={{ whiteSpace: 'nowrap', fontSize: 'var(--text-label)', flexShrink: 0 }}>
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
