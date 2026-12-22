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
  { to: '/pulse', label: 'Pulse' },
  { to: '/cwl', label: 'CWL' },
  { to: '/rules', label: 'Rules' },
]

export const BAND_URL = 'https://band.us/n/a7a8b3E6ico8g'

function BrandMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2.5 21 9v11.5h-6.2V14h-5.6v6.5H3V9l9-6.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M9.4 9.6h5.2v2.2H9.4z" fill="currentColor" />
    </svg>
  )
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

export function Header() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { viewer, reload } = useSession()
  const [open, setOpen] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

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
      <header className="top-bar">
        <div className="top-bar__inner">
          <Link to="/" className="brand" aria-label="The Nations, home">
            <span className="brand__mark">
              <BrandMark />
            </span>
            The Nations
          </Link>

          <nav className="nav" aria-label="Main">
            {NAV.map((item) => (
              <NavLink key={item.to} to={item.to} className="nav__link">
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="top-bar__actions">
            <ThemeToggle />

            {viewer?.loggedIn ? (
              <>
                <Link to="/app/notifications" className="icon-button bell top-bar__wide" aria-label={`Notifications${unread ? `, ${unread} not read` : ''}`}>
                  <Bell size={18} aria-hidden="true" />
                  {unread > 0 ? <span className="bell__count">{unread > 9 ? '9+' : unread}</span> : null}
                </Link>
                <Link to="/app" className="button button--primary button--small top-bar__wide">
                  <LayoutDashboard size={16} aria-hidden="true" />
                  Dashboard
                </Link>
                <button
                  type="button"
                  className="button button--small top-bar__wide"
                  onClick={() => setConfirmLogout(true)}
                  disabled={loggingOut}
                >
                  <LogOut size={16} aria-hidden="true" />
                  {loggingOut ? 'Logging out…' : 'Log out'}
                </button>
              </>
            ) : (
              <Link to="/login" className="button button--primary button--small">
                <LogIn size={16} aria-hidden="true" />
                Log in
              </Link>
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
          <NavLink to="/about" className="nav__link">
            About
          </NavLink>
          <NavLink to="/code" className="nav__link">
            Code
          </NavLink>
          <NavLink to="/fwa" className="nav__link">
            FWA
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
    <footer className="footer">
      <div className="footer__inner">
        <div>
          <Link to="/" className="brand" style={{ marginBottom: 'var(--space-3)' }}>
            <span className="brand__mark">
              <BrandMark />
            </span>
            The Nations
          </Link>
          <p className="footer__text">
            Six Clash of Clans home clans playing together across FWA wars, monthly CWL, and weekend
            raids.
          </p>
        </div>

        <div>
          <div className="footer__title">Explore</div>
          <ul className="footer__links">
            <li>
              <Link to="/about">About us</Link>
            </li>
            <li>
              <Link to="/clans">Clans</Link>
            </li>
            <li>
              <Link to="/pulse">Pulse</Link>
            </li>
            <li>
              <Link to="/code">Family rules</Link>
            </li>
            <li>
              <Link to="/fwa">FWA</Link>
            </li>
            <li>
              <Link to="/rules">Rules</Link>
            </li>
          </ul>
        </div>

        <div>
          <div className="footer__title">Community</div>
          <ul className="footer__links">
            <li>
              <a href={BAND_URL} rel="noopener noreferrer" target="_blank">
                BAND
              </a>
            </li>
            <li>
              <Link to="/terms">Terms</Link>
            </li>
            <li>
              <Link to="/privacy">Privacy</Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="footer__bottom">
        The Nations, a Clash of Clans community. Not affiliated with Supercell.
      </div>
    </footer>
  )
}

export function Shell({ children }: { children: ReactNode }) {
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
