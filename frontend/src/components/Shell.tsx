import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Bell, LayoutDashboard, LogIn, LogOut, Menu, Moon, Sun, X } from 'lucide-react'
import { useTheme } from '../lib/theme'
import { useSession } from '../lib/session'
import { api } from '../lib/api'
import { ConfirmDialog } from './ConfirmDialog'
import { SupercellNotice } from './ui'

const NAV = [
  { to: '/clans', label: 'Clans' },
  { to: '/updates', label: 'Updates' },
  { to: '/rules', label: 'Rules' },
  { to: '/about', label: 'About' },
]

export const BAND_URL = 'https://www.band.us/band/64194847/'
export const BAND_REDIRECT_PATH = '/band'

function BrandMark() {
  return <img src="/images/banner.jpg" alt="" className="brand__img" aria-hidden="true" />
}

function ThemeToggle() {
  const { theme, toggle } = useTheme()

  return (
    <button
      type="button"
      className="icon-button"
      onClick={toggle}
      aria-label={theme === 'dark' ? 'Switch to the light theme' : 'Switch to the dark theme'}
      title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
    >
      {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  )
}

function isWorkspacePath(pathname: string): boolean {
  return (
    pathname === '/app' ||
    pathname.startsWith('/app/') ||
    pathname === '/cwl' ||
    pathname.startsWith('/cwl/') ||
    pathname === '/bases'
  )
}

function isDocsPath(pathname: string): boolean {
  return (
    pathname === '/rules' ||
    pathname.startsWith('/rules/') ||
    pathname === '/family-rules' ||
    pathname === '/code' ||
    pathname === '/terms-of-use' ||
    pathname === '/terms' ||
    pathname === '/privacy-policy' ||
    pathname === '/privacy'
  )
}

function isNavItemActive(itemTo: string, pathname: string): boolean {
  if (pathname === itemTo || pathname.startsWith(`${itemTo}/`)) return true
  if (itemTo === '/about' && (pathname === '/about-fwa' || pathname === '/fwa')) return true
  if (
    itemTo === '/rules' &&
    (pathname === '/family-rules' ||
      pathname === '/code' ||
      pathname === '/terms-of-use' ||
      pathname === '/terms' ||
      pathname === '/privacy-policy' ||
      pathname === '/privacy')
  ) {
    return true
  }
  return false
}

function userInitials(name: string | null | undefined): string {
  const clean = (name ?? '').trim()
  if (!clean) return 'CL'
  const parts = clean.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return clean.slice(0, 2).toUpperCase()
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
}

export function Header() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { viewer, reload } = useSession()
  const [open, setOpen] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null)
  const inWorkspace = isWorkspacePath(pathname)

  async function logout() {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      await api('/api/auth/logout', { method: 'POST' })
    } finally {
      setConfirmLogout(false)
      setOpen(false)
      reload()
      setLoggingOut(false)
      navigate('/')
    }
  }

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const unread = viewer?.unreadNotifications ?? 0

  return (
    <>
      <header className={`top-bar${inWorkspace ? ' top-bar--workspace' : ''}`}>
        <div className="top-bar__inner">
          <div className="top-bar__left">
            <Link to="/" className="brand" aria-label="The Nations, home">
              <span className="brand__mark">
                <BrandMark />
              </span>
              The Nations
            </Link>
          </div>

          <nav className="nav" aria-label="Main">
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="nav__link"
                aria-current={isNavItemActive(item.to, pathname) ? 'page' : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="top-bar__actions">
            {viewer?.loggedIn ? (
              <>
                <Link
                  to="/app/notifications"
                  className="icon-button bell top-bar__wide"
                  aria-label={`Notifications${unread ? `, ${unread} not read` : ''}`}
                  title="Notifications"
                >
                  <Bell size={18} aria-hidden="true" />
                  {unread > 0 ? <span className="bell__count">{unread > 9 ? '9+' : unread}</span> : null}
                </Link>
                {!inWorkspace ? (
                  <Link to="/app" className="button button--primary button--small top-bar__wide">
                    <LayoutDashboard size={16} aria-hidden="true" />
                    Dashboard
                  </Link>
                ) : null}
                <Link
                  to="/app/profile"
                  className="user-chip top-bar__wide"
                  title="Open profile"
                >
                  {viewer.pictureUrl && viewer.pictureUrl !== failedAvatarUrl ? (
                    <img
                      src={viewer.pictureUrl}
                      alt=""
                      className="avatar-sm avatar-sm--img"
                      referrerPolicy="no-referrer"
                      onError={() => setFailedAvatarUrl(viewer.pictureUrl)}
                    />
                  ) : (
                    <span className="avatar-sm" aria-hidden="true">
                      {userInitials(viewer.displayName)}
                    </span>
                  )}
                  <span style={{ fontWeight: 600 }}>{viewer.displayName?.trim() || 'Clasher'}</span>
                </Link>
                <ThemeToggle />
                <button
                  type="button"
                  className="icon-button top-bar__wide"
                  onClick={() => setConfirmLogout(true)}
                  disabled={loggingOut}
                  aria-label="Log out"
                  title="Log out"
                >
                  <LogOut size={17} aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <ThemeToggle />
                <Link to="/login" className="button button--primary button--small">
                  <LogIn size={16} aria-hidden="true" />
                  Log in
                </Link>
              </>
            )}

            <button
              type="button"
              className="icon-button menu-button"
              aria-expanded={open}
              aria-controls="mobile-nav"
              aria-label={open ? 'Close the menu' : 'Open the menu'}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      {open ? (
        <nav id="mobile-nav" className="mobile-nav" aria-label="Main, small screens">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} className="nav__link">
              {item.label}
            </NavLink>
          ))}
          <NavLink to="/family-rules" className="nav__link">
            Family Rules
          </NavLink>
          <NavLink to="/about-fwa" className="nav__link">
            About FWA
          </NavLink>
          {viewer?.loggedIn ? (
            <>
              <NavLink to="/app" className="nav__link">
                Dashboard
              </NavLink>
              <NavLink to="/app/notifications" className="nav__link">
                Notifications
              </NavLink>
              <button
                type="button"
                className="nav__link"
                style={{ background: 'none', border: 0, textAlign: 'left', cursor: 'pointer' }}
                onClick={() => setConfirmLogout(true)}
                disabled={loggingOut}
              >
                {loggingOut ? 'Logging out…' : 'Log out'}
              </button>
            </>
          ) : (
            <NavLink to="/login" className="nav__link">
              Log in
            </NavLink>
          )}
        </nav>
      ) : null}

      <ConfirmDialog
        open={confirmLogout}
        title="Log out?"
        message="You will be signed out on this browser. You can sign back in any time."
        confirmLabel="Log out"
        tone="primary"
        busy={loggingOut}
        onConfirm={() => void logout()}
        onCancel={() => setConfirmLogout(false)}
      />
    </>
  )
}

export function Footer() {
  return (
    <footer className="footer-v2">
      <div className="footer-v2__inner">
        <div>
          <Link to="/" className="brand" style={{ marginBottom: 'var(--space-3)' }}>
            <span className="brand__mark">
              <BrandMark />
            </span>
            The Nations
          </Link>
          <p className="footer__text" style={{ margin: 0, maxWidth: '320px' }}>
            Six Clash of Clans home clans playing together across FWA farm wars, monthly CWL, and
            weekend raids.
          </p>
          <p className="hint" style={{ marginTop: 'var(--space-3)' }}>
            This material is unofficial and is not endorsed by Supercell.
          </p>
        </div>

        <div>
          <h2 className="footer-v2__heading">Explore</h2>
          <ul className="footer-v2__list">
            <li><Link to="/clans">Home Clans</Link></li>
            <li><Link to="/about">About Us</Link></li>
            <li><Link to="/about-fwa">About FWA</Link></li>
            <li><Link to="/updates">Updates</Link></li>
          </ul>
        </div>

        <div>
          <h2 className="footer-v2__heading">Rules &amp; Docs</h2>
          <ul className="footer-v2__list">
            <li><Link to="/rules">Rules Overview</Link></li>
            <li><Link to="/rules/how-to-join">How to Join</Link></li>
            <li><Link to="/rules/cwl-rules">CWL Rules</Link></li>
            <li><Link to="/family-rules">Family Rules</Link></li>
          </ul>
        </div>

        <div>
          <h2 className="footer-v2__heading">Community</h2>
          <ul className="footer-v2__list">
            <li>
              <a href={BAND_REDIRECT_PATH} rel="noopener noreferrer" target="_blank">BAND</a>
            </li>
            <li><Link to="/login">Member Login</Link></li>
            <li><Link to="/terms-of-use">Terms of Use</Link></li>
            <li><Link to="/privacy-policy">Privacy Policy</Link></li>
          </ul>
        </div>
      </div>
    </footer>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const inWorkspace = isWorkspacePath(pathname)
  const inDocs = isDocsPath(pathname)

  return (
    <div className={`shell${inWorkspace ? ' shell--workspace' : ''}${inDocs ? ' shell--docs' : ''}`}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      {!inWorkspace && !inDocs ? (
        <>
          <Footer />
          <SupercellNotice />
        </>
      ) : null}
    </div>
  )
}

// Wraps the landing page itself, which has its own full-bleed hero above the
// normal page column.
export function LandingShell({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <Footer />
      <SupercellNotice />
    </div>
  )
}
