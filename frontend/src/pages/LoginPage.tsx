import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AlertTriangle, Fingerprint } from 'lucide-react'
import { browserSupportsWebAuthn, startAuthentication } from '@simplewebauthn/browser'
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser'
import { BAND_REDIRECT_PATH } from '../components/Shell'
import { DiscordMark, GoogleMark } from '../components/BrandIcons'
import { api, ApiFailure } from '../lib/api'
import { safeHttpsUrl, safeInternalPath } from '../lib/format'
import { useSession } from '../lib/session'

export function LoginPage() {
  const navigate = useNavigate()
  const { reload: reloadSession } = useSession()
  const [search] = useSearchParams()
  const returnPath = safeInternalPath(search.get('return'), '/app')
  const link = search.get('link') === '1'
  const failed = search.get('error')
  const reason = search.get('reason')
  const [authBusy, setAuthBusy] = useState<'google' | 'band' | 'discord' | 'passkey' | null>(null)
  const [passkeyError, setPasskeyError] = useState<string | null>(null)
  const supportsPasskeys = browserSupportsWebAuthn()
  const isBusy = authBusy !== null

  useEffect(() => {
    const onPageShow = () => setAuthBusy(null)
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  async function startOAuth(provider: 'google' | 'band' | 'discord') {
    if (isBusy) return
    setPasskeyError(null)
    setAuthBusy(provider)
    try {
      const started = await api<{ url: string }>(`/api/auth/${provider}/start`, {
        method: 'POST',
        body: { return: returnPath, link },
      })
      const safeUrl = safeHttpsUrl(started.url)
      if (!safeUrl) {
        setAuthBusy(null)
        setPasskeyError('Log in could not be started. Try again.')
        return
      }
      window.location.assign(safeUrl)
    } catch (error) {
      setAuthBusy(null)
      if (error instanceof ApiFailure) {
        if (link && error.reason === 'recent-login') {
          const linkReturn = `/login?link=1&return=${encodeURIComponent(returnPath)}`
          navigate(`/login?reason=recent-login&return=${encodeURIComponent(linkReturn)}`)
          return
        }
        setPasskeyError(error.message)
      } else {
        setPasskeyError('Log in could not be started. Try again.')
      }
    }
  }

  async function loginWithPasskey() {
    if (isBusy) return
    setPasskeyError(null)
    setAuthBusy('passkey')
    let succeeded = false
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
      await reloadSession()
      succeeded = true
      navigate(safeInternalPath(finished.redirect, '/app'))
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
      if (!succeeded) setAuthBusy(null)
    }
  }

  return (
    <div className="login-split-v2" aria-busy={isBusy}>
      {isBusy ? (
        <div
          className="auth-lock-overlay"
          role="status"
          aria-live="polite"
          aria-label="Signing in, please wait"
        />
      ) : null}
      <aside className="login-split-v2__aside">
        <div style={{ fontSize: 'var(--text-subsection)', fontWeight: 600 }}>The Nations</div>
        <div>
          <h2 style={{ marginBottom: '12px', maxWidth: '22ch' }}>
            Quick Sign-in
          </h2>
          <p style={{ color: 'var(--color-muted)', maxWidth: '44ch' }}>
            Sign in with Google, BAND, Discord, or a device passkey. Link your Clash of Clans tag
            once to unlock the CWL board, base links, and Help Desk.
          </p>
        </div>
        <p className="hint" style={{ margin: 0 }}>
          No passwords are ever stored anywhere. Stay signed in safely, and sign out from all
          devices anytime with one click.
        </p>
      </aside>

      <section className="login-split-v2__main">
        <div className="login-split-v2__card">
          <h1 style={{ marginBottom: '6px' }}>
            {link ? 'Log in to link a login' : 'Log in'}
          </h1>
          <p className="hint" style={{ marginBottom: '20px' }}>
            {link
              ? 'Linking a second sign-in needs a fresh check. Choose the option you want to add.'
              : 'Choose how you want to sign in, or use a saved passkey.'}
          </p>

          {failed || reason === 'recent-login' || passkeyError ? (
            <div className="state state--error" role="alert" style={{ marginBottom: '16px', padding: '12px 14px' }}>
              <AlertTriangle size={20} aria-hidden="true" style={{ color: 'var(--color-red-text)', flexShrink: 0 }} />
              <p style={{ margin: 0, fontSize: 'var(--text-ui)' }}>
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
            <button
              type="button"
              className="button"
              onClick={() => startOAuth('google')}
              disabled={isBusy}
              style={{ minHeight: '2.75rem', width: '100%' }}
            >
              <GoogleMark />
              {authBusy === 'google' ? 'Redirecting to Google…' : 'Log in with Google'}
            </button>
            <button
              type="button"
              className="button button--band"
              onClick={() => startOAuth('band')}
              disabled={isBusy}
              style={{ minHeight: '2.75rem', width: '100%' }}
            >
              <img src="/images/band-icon.png" alt="" className="band-icon" aria-hidden="true" />
              {authBusy === 'band' ? 'Redirecting to BAND…' : 'Log in with BAND'}
            </button>
            <button
              type="button"
              className="button button--discord"
              onClick={() => startOAuth('discord')}
              disabled={isBusy}
              style={{ minHeight: '2.75rem', width: '100%' }}
            >
              <DiscordMark />
              {authBusy === 'discord' ? 'Redirecting to Discord…' : 'Log in with Discord'}
            </button>
            {!link && supportsPasskeys ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '4px 0', fontSize: 'var(--text-small)', color: 'var(--color-muted)' }}>
                  <span style={{ flex: 1, height: '1px', background: 'var(--color-border)' }} />
                  or
                  <span style={{ flex: 1, height: '1px', background: 'var(--color-border)' }} />
                </div>
                <button
                  type="button"
                  className="button"
                  style={{ minHeight: '2.75rem', width: '100%' }}
                  onClick={() => void loginWithPasskey()}
                  disabled={isBusy}
                >
                  <Fingerprint size={18} aria-hidden="true" />
                  {authBusy === 'passkey' ? 'Waiting for passkey…' : 'Log in with a passkey'}
                </button>
              </>
            ) : null}
          </div>

          <p className="hint" style={{ marginTop: '16px' }}>
            New to The Nations?{' '}
            <a href={BAND_REDIRECT_PATH} rel="noopener noreferrer" target="_blank" tabIndex={isBusy ? -1 : undefined}>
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
              fontSize: 'var(--text-small)',
            }}
          >
            <Link to="/" tabIndex={isBusy ? -1 : undefined}>← Back to public site</Link>
            <Link to="/privacy-policy" style={{ color: 'var(--color-muted)' }} tabIndex={isBusy ? -1 : undefined}>
              Privacy
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
