import { Link, Navigate, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { LoadingBlock } from './ui'
import { useSession } from '../lib/session'

export function RequireSession({ children }: { children: ReactNode }) {
  const { viewer, loading, error } = useSession()
  const location = useLocation()

  if (loading) {
    return (
      <div className="page">
        <LoadingBlock label="Checking your session" rows={2} />
      </div>
    )
  }

  if (error && !viewer) {
    return (
      <div className="page">
        <div className="state state--error" role="alert">
          <p>{error.message}</p>
          <Link className="button" to="/login">Try logging in</Link>
        </div>
      </div>
    )
  }

  if (!viewer?.loggedIn) {
    return <Navigate to={`/login?return=${encodeURIComponent(location.pathname)}`} replace />
  }

  return <>{children}</>
}

// S8's members' notice: a visitor or a Guest sees this instead of the page.
export function MembersNotice() {
  return (
    <div className="page" style={{ maxWidth: '42rem' }}>
      <div className="card card--glow">
        <h1 style={{ fontSize: '1.5rem' }}>This page is for members of The Nations.</h1>
        <p className="lede" style={{ marginTop: 'var(--space-3)' }}>
          Join one of our clans, log in, and link your Clash account.
        </p>
        <div className="row">
          <Link className="button" to="/clans">Our clans</Link>
          <Link className="button" to="/login">Log in</Link>
          <Link className="button" to="/app/profile">Link an account</Link>
        </div>
      </div>
    </div>
  )
}

const LEVEL_ORDER = ['guest', 'member', 'co-leader', 'rep', 'admin', 'owner']

export function RequireLevel({
  level,
  children,
  notice = 'hidden',
}: {
  level: 'member' | 'co-leader' | 'rep' | 'admin' | 'cwl-team'
  children: ReactNode
  notice?: 'hidden' | 'members'
}) {
  const { viewer, loading } = useSession()

  if (loading) {
    return (
      <div className="page">
        <LoadingBlock label="Checking your access" rows={2} />
      </div>
    )
  }

  if (!viewer?.loggedIn) {
    return notice === 'members' ? <MembersNotice /> : <Navigate to="/login" replace />
  }

  const rank = LEVEL_ORDER.indexOf(viewer.level)
  const needed = level === 'cwl-team' ? LEVEL_ORDER.indexOf('member') : LEVEL_ORDER.indexOf(level)
  const cwl = level === 'cwl-team' ? viewer.cwlTeam || viewer.role === 'admin' || viewer.role === 'owner' : true
  const allowed = rank >= needed && cwl

  if (!allowed) {
    return notice === 'members' ? <MembersNotice /> : <Navigate to="/404" replace />
  }

  return <>{children}</>
}
