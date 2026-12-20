import { Link } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'

export function NotFoundPage() {
  return (
    <div className="page">
      <div className="card card--glow" style={{ textAlign: 'center', maxWidth: '40rem', margin: '0 auto' }}>
        <AlertTriangle size={40} aria-hidden="true" style={{ margin: '0 auto var(--space-4)', color: 'var(--color-red-text)' }} />
        <p className="stat__value" style={{ color: 'var(--color-red-text)' }}>404</p>
        <h1 style={{ marginTop: 'var(--space-2)' }}>Page not found</h1>
        <p className="lede" style={{ margin: 'var(--space-4) auto' }}>
          That page does not exist or may have moved.
        </p>
        <Link to="/" className="button button--primary">Back to home</Link>
      </div>
    </div>
  )
}
