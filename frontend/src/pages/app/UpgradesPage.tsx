import { Link } from 'react-router-dom'
import { AppLayout } from '../../components/AppLayout'
import { RequireSession } from '../../components/gates'
import { PageHeader, Pill } from '../../components/ui'

// T-P9-01 waits on one real village export and the owner's approval of a game
// data source. Until then the page explains the wait rather than pretending the
// tracker works (dev docs/user leftover.md).
export function UpgradesPage() {
  return (
    <RequireSession>
      <AppLayout>
        <div className="page">
          <PageHeader
            title="Upgrade tracker"
            lede="Paste a village export to plan builder schedules and remaining upgrades."
            action={<Pill tone="muted">Coming soon</Pill>}
          />

          <div className="workspace-panel" style={{ maxWidth: '640px' }}>
            <div style={{ fontSize: 'var(--text-body)', fontWeight: 600, color: 'var(--color-text)', marginBottom: '6px' }}>
              Tracker is waiting on game data setup
            </div>
            <p style={{ margin: '0 0 14px', color: 'var(--color-text-secondary)', fontSize: 'var(--text-ui)', lineHeight: 1.6 }}>
              Before this tool goes live, the owner is confirming the official village export format
              and item level data source. No pasted export is ever stored or logged until the tracker
              launches.
            </p>
            <div className="row" style={{ gap: '8px' }}>
              <Link to="/app/profile" className="button button--small">View linked accounts</Link>
              <Link to="/bases" className="button button--small">Open base links</Link>
            </div>
          </div>
        </div>
      </AppLayout>
    </RequireSession>
  )
}
