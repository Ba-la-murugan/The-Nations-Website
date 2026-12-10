import { Hammer, Info } from 'lucide-react'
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
        <div className="page" style={{ maxWidth: '46rem' }}>
          <PageHeader eyebrow="Your account" title="Upgrade tracker" lede="Paste a village export to see what each item can reach, and plan your builders.">
            <div className="row"><Pill tone="muted">Waiting for the owner</Pill></div>
          </PageHeader>

          <div className="card card--glow">
            <h2 className="card-title">
              <Hammer size={18} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
              The tracker is not open yet
            </h2>
            <p className="card-text">
              The tracker needs two decisions from the owner before code can be written: one real
              village export to confirm the game&apos;s format, and an approved source for item
              levels, costs and times. Both are recorded in <span className="tag">dev docs/user leftover.md</span>.
            </p>
            <p className="card-text" style={{ marginTop: 'var(--space-3)' }}>
              Until then, your linked accounts and their Town Hall levels are on your profile, and
              the base links page has FWA layouts for each Town Hall.
            </p>
            <p className="hint" style={{ marginTop: 'var(--space-3)' }}>
              <Info size={13} aria-hidden="true" /> No export you paste is ever stored or logged by a
              half-built page.
            </p>
          </div>
        </div>
      </AppLayout>
    </RequireSession>
  )
}
