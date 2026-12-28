import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AlertTriangle, Fingerprint } from 'lucide-react'
import { browserSupportsWebAuthn, startAuthentication } from '@simplewebauthn/browser'
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser'
import { BAND_URL } from '../components/Shell'
import { api, ApiFailure } from '../lib/api'
import { useSession } from '../lib/session'

function DiscordMark() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.11 13.11 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
    </svg>
  )
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.02c-1.08.72-2.45 1.15-4.05 1.15-3.12 0-5.77-2.11-6.72-4.96H1.29v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.26A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.55.38-2.26V6.63H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.37l3.99-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.63l3.99 3.11c.95-2.85 3.6-4.97 6.72-4.97Z"
      />
    </svg>
  )
}

function providerHref(provider: 'google' | 'band' | 'discord', returnPath: string, link: boolean) {
  const params = new URLSearchParams()
  if (returnPath.startsWith('/') && !returnPath.startsWith('//')) params.set('return', returnPath)
  if (link) params.set('link', '1')
  const query = params.toString()
  return `/api/auth/${provider}/start${query ? `?${query}` : ''}`
}

export function LoginPage() {
  const navigate = useNavigate()
  const { reload: reloadSession } = useSession()
  const [search] = useSearchParams()
  const returnPath = search.get('return') || '/app'
  const link = search.get('link') === '1'
  const failed = search.get('error')
  const reason = search.get('reason')
  const [passkeyBusy, setPasskeyBusy] = useState(false)
  const [passkeyError, setPasskeyError] = useState<string | null>(null)
  const supportsPasskeys = browserSupportsWebAuthn()

  async function loginWithPasskey() {
    if (passkeyBusy) return
    setPasskeyError(null)
    setPasskeyBusy(true)
    try {
      const started = await api<{ options: PublicKeyCredentialRequestOptionsJSON }>(
        '/api/auth/passkey/start',
        { method: 'POST' },
      )
      const response = await startAuthentication({ optionsJSON: started.options })
      const finished = await api<{ ok: boolean; redirect: string }>('/api/auth/passkey/finish', {
        method: 'POST',
        body: { response, returnPath },
      })
      reloadSession()
      navigate(finished.redirect || '/app')
    } catch (error) {
      if (error instanceof Error && error.name === 'NotAllowedError') {
        return
      }
      if (error instanceof ApiFailure) {
        setPasskeyError(error.message)
      } else {
        setPasskeyError('Passkey sign-in did not work. Try again.')
      }
    } finally {
      setPasskeyBusy(false)
    }
  }

  return (
    <div className="login-split-v2">
      <aside className="login-split-v2__aside">
        <div style={{ fontSize: '0.95rem', fontWeight: 600 }}>The Nations</div>
        <div>
          <h2 style={{ fontSize: '1.65rem', lineHeight: 1.28, marginBottom: '12px', maxWidth: '22ch' }}>
            Passwordless login backed by your in-game rank
          </h2>
          <p style={{ color: 'var(--color-muted)', maxWidth: '44ch', fontSize: '0.95rem' }}>
            Sign in with Google, BAND, Discord, or a device passkey. Link your Clash of Clans tag
            once to unlock the CWL board, base links, and Help Desk.
          </p>
        </div>
        <p className="hint" style={{ margin: 0 }}>
          No passwords stored. One HttpOnly session cookie, with one-click sign out from all
          devices.
        </p>
      </aside>

      <section className="login-split-v2__main">
        <div className="login-split-v2__card">
          <h1 style={{ fontSize: '1.5rem', lineHeight: 1.25, marginBottom: '6px' }}>
            {link ? 'Log in to link a login' : 'Log in'}
          </h1>
          <p className="hint" style={{ marginBottom: '20px' }}>
            {link
              ? 'Linking a second login needs a fresh sign-in. Choose the provider you want to add.'
              : 'Choose a provider or use a saved passkey.'}
          </p>

          {failed || passkeyError ? (
            <div className="state state--error" role="alert" style={{ marginBottom: '16px', padding: '12px 14px' }}>
              <AlertTriangle size={20} aria-hidden="true" style={{ color: 'var(--color-red-text)', flexShrink: 0 }} />
              <p style={{ margin: 0, fontSize: '0.85rem' }}>
                {passkeyError
                  ? passkeyError
                  : reason === 'recent-login'
                    ? 'Log in again to do this.'
                    : reason === 'linked'
                      ? 'That login is already linked to another account. Sign in to that account instead, or delete the extra account first.'
                      : 'Log in did not work. Try again.'}
              </p>
            </div>
          ) : null}

          <div className="stack" style={{ gap: '10px' }}>
            <a className="button" href={providerHref('google', returnPath, link)} style={{ minHeight: '2.75rem', width: '100%' }}>
              <GoogleMark />
              Log in with Google
            </a>
            <a className="button button--band" href={providerHref('band', returnPath, link)} style={{ minHeight: '2.75rem', width: '100%' }}>
              <img src="/images/band-icon.png" alt="" className="band-icon" aria-hidden="true" />
              Log in with BAND
            </a>
            <a className="button button--discord" href={providerHref('discord', returnPath, link)} style={{ minHeight: '2.75rem', width: '100%' }}>
              <DiscordMark />
              Log in with Discord
            </a>
            {!link && supportsPasskeys ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '4px 0', fontSize: '0.78rem', color: 'var(--color-muted)' }}>
                  <span style={{ flex: 1, height: '1px', background: 'var(--color-border)' }} />
                  or
                  <span style={{ flex: 1, height: '1px', background: 'var(--color-border)' }} />
                </div>
                <button
                  type="button"
                  className="button"
                  style={{ minHeight: '2.75rem', width: '100%' }}
                  onClick={() => void loginWithPasskey()}
                  disabled={passkeyBusy}
                >
                  <Fingerprint size={18} aria-hidden="true" />
                  {passkeyBusy ? 'Waiting for passkey…' : 'Log in with a passkey'}
                </button>
              </>
            ) : null}
          </div>

          <p className="hint" style={{ marginTop: '16px' }}>
            New to The Nations?{' '}
            <a href={BAND_URL} rel="noopener noreferrer" target="_blank">
              Join The Nations
            </a>{' '}
            on BAND first, then sign in here.
          </p>

          <div
            style={{
              marginTop: '18px',
              paddingTop: '14px',
              borderTop: '1px solid var(--color-border)',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.82rem',
            }}
          >
            <Link to="/">← Back to public site</Link>
            <Link to="/privacy" style={{ color: 'var(--color-muted)' }}>
              Privacy
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
