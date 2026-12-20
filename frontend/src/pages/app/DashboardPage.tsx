import { Link } from 'react-router-dom'
import { ArrowRight, Bell, ClipboardList, Hammer, LifeBuoy, Megaphone, UserRound } from 'lucide-react'
import { EmptyState, LoadingBlock, PageHeader, Pill } from '../../components/ui'
import { AppLayout } from '../../components/AppLayout'
import { RequireSession } from '../../components/gates'
import { InstallPrompt } from '../../components/InstallPrompt'
import { useSession } from '../../lib/session'
import { useApi } from '../../lib/useApi'
import { formatDateTime, levelLabel } from '../../lib/format'
import type { PulsePage } from '../../lib/types'
import { linkifyText } from '../PulsePage'

const PROFILE = { to: '/app/profile', label: 'Your profile', text: 'Logins and Clash accounts', icon: UserRound }
const UPGRADES = { to: '/app/upgrades', label: 'Upgrade tracker', text: 'Paste a village export', icon: Hammer }
const HELP = { to: '/app/help', label: 'Help Desk', text: 'Ask the leaders a question', icon: LifeBuoy }
const NOTIFICATIONS = { to: '/app/notifications', label: 'Notifications', text: 'Your bell, per kind', icon: Bell }
const CWL_BOARD = { to: '/cwl', label: 'CWL board', text: 'Which clans are open', icon: ClipboardList }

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

  const name = viewer?.displayName?.trim() || 'Clasher'
  const isMember = (viewer?.level ?? 'guest') !== 'guest'
  const quickLinks = isMember
    ? [PROFILE, UPGRADES, HELP, CWL_BOARD]
    : [PROFILE, UPGRADES, NOTIFICATIONS, HELP]

  return (
    <AppLayout>
      <div className="page">
        <PageHeader
          title={`Welcome back, ${name}`}
          lede="Your account, the family news, and the pages your level opens."
        >
          <div className="row">
            <Pill tone="accent">Level: {levelLabel(viewer?.level ?? 'guest')}</Pill>
            {viewer?.cwlTeam ? <Pill tone="green">CWL team</Pill> : null}
            {viewer?.role && viewer.role !== 'none' ? <Pill tone="muted">Role: {viewer.role}</Pill> : null}
          </div>
        </PageHeader>

        <div className="grid grid--2">
          {quickLinks.map((link) => {
            const Icon = link.icon
            return (
              <Link key={link.to} to={link.to} className="card card--interactive">
                <h2 className="card-title">
                  <Icon size={18} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
                  {link.label}
                </h2>
                <p className="card-text">{link.text}</p>
                <span className="row" style={{ marginTop: 'var(--space-3)', color: 'var(--color-accent-strong)', fontSize: 'var(--text-footer)' }}>
                  Open <ArrowRight size={14} aria-hidden="true" />
                </span>
              </Link>
            )
          })}
        </div>

        <section className="section">
          <div className="section-head">
            <h2>
              <Megaphone size={20} aria-hidden="true" style={{ display: 'inline', verticalAlign: '-0.15em', marginRight: 'var(--space-1)', color: 'var(--color-accent-strong)' }} />
              Latest from Pulse
            </h2>
            <Link to="/pulse" className="button button--small">All news</Link>
          </div>

          {pulse.loading && !pulse.data ? <LoadingBlock label="Loading news" rows={2} /> : null}
          {pulse.data && pulse.data.items.length === 0 ? <EmptyState title="No news yet." /> : null}
          {pulse.data && pulse.data.items.length > 0 ? (
            <div className="stack">
              {pulse.data.items.slice(0, 3).map((item) => (
                <article key={item.id} className="card">
                  <div className="row row--between" style={{ alignItems: 'baseline' }}>
                    <h3 className="card-title" style={{ margin: 0 }}>{item.title}</h3>
                    <span className="hint">{formatDateTime(item.createdAt)}</span>
                  </div>
                  <div className="card-text" style={{ marginTop: 'var(--space-2)' }}>{linkifyText(item.text)}</div>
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
