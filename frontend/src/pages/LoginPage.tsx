import { useSearchParams } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { BAND_URL } from '../components/Shell'
import { PageHeader } from '../components/ui'

function DiscordMark() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.11 13.11 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
    </svg>
  )
}

function providerHref(provider: 'discord' | 'band', returnPath: string, link: boolean) {
  const params = new URLSearchParams()
  if (returnPath.startsWith('/') && !returnPath.startsWith('//')) params.set('return', returnPath)
  if (link) params.set('link', '1')
  const query = params.toString()
  return `/api/auth/${provider}/start${query ? `?${query}` : ''}`
}

export function LoginPage() {
  const [search] = useSearchParams()
  const returnPath = search.get('return') || '/app'
  const link = search.get('link') === '1'
  const failed = search.get('error')
  const reason = search.get('reason')

  return (
    <div className="page" style={{ maxWidth: '34rem' }}>
      <PageHeader
        eyebrow="Member access"
        title={link ? 'Log in to link a login' : 'Log in'}
        lede={
          link
            ? 'Linking a second login needs a fresh login. Choose the provider you want to add.'
            : 'The site uses Discord or BAND. It never asks for a password, and it never sees one.'
        }
      />

      {failed ? (
        <div className="state state--error" role="alert" style={{ marginBottom: 'var(--space-6)' }}>
          <AlertTriangle size={24} aria-hidden="true" style={{ color: 'var(--color-red-text)' }} />
          <p>
            {reason === 'recent-login'
              ? 'Log in again to do this.'
              : 'Log in did not work. Try again.'}
          </p>
        </div>
      ) : null}

      <div className="stack">
        <a className="button button--discord" href={providerHref('discord', returnPath, link)} style={{ minHeight: '3rem' }}>
          <DiscordMark />
          Log in with Discord
        </a>
        <a className="button button--band" href={providerHref('band', returnPath, link)} style={{ minHeight: '3rem' }}>
          <img src="/images/band-icon.png" alt="" className="band-icon" aria-hidden="true" />
          Log in with BAND
        </a>
        <p className="hint">
          New to The Nations?{' '}
          <a href={BAND_URL} rel="noopener noreferrer" target="_blank">
            Join the BAND community
          </a>{' '}
          first, then sign in here.
        </p>
      </div>

      <div className="card" style={{ marginTop: 'var(--space-8)' }}>
        <h3 className="card-title">How login works</h3>
        <p className="card-text">
          We only receive your public display name, profile picture, and account ID from Discord or
          BAND. No email address or password is ever requested or stored.
        </p>
        <ul style={{ marginTop: 'var(--space-3)', marginBottom: 0 }}>
          <li className="card-text">No passwords: sign-in is handled directly by Discord or BAND.</li>
          <li className="card-text">One secure session cookie keeps you signed in, and you can log out from all devices at once.</li>
          <li className="card-text">You can unlink accounts or delete your profile at any time from your settings.</li>
        </ul>
        <p className="hint" style={{ marginTop: 'var(--space-3)' }}>
          See the <a href="/privacy">privacy page</a> for the complete list of what the site stores.
        </p>
      </div>
    </div>
  )
}
