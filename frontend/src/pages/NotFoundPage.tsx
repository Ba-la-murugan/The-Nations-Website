import { Link } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'

export function NotFoundPage() {
  return (
    <div className="page" style={{ maxWidth: '40rem' }}>
      <div className="card card--glow" style={{ textAlign: 'center', padding: 'var(--space-12)' }}>
        <AlertTriangle size={40} aria-hidden="true" style={{ margin: '0 auto var(--space-4)', color: 'var(--color-red-text)' }} />
        <p className="stat__value" style={{ color: 'var(--color-red-text)' }}>404</p>
        <h1 style={{ marginTop: 'var(--space-2)' }}>Out of Clan Territory</h1>
        <p className="lede" style={{ margin: 'var(--space-4) auto' }}>
          The coordinates you entered do not exist on The Nations battle map.
        </p>
        <Link to="/" className="button button--primary">Return to headquarters</Link>
      </div>
    </div>
  )
}
