import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, LogIn, MessageCircle } from 'lucide-react'
import { BAND_URL } from '../components/Shell'
import { PageHeader, Pill } from '../components/ui'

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
        <a className="button button--primary" href={providerHref('discord', returnPath, link)} style={{ minHeight: '3rem' }}>
          <LogIn size={18} aria-hidden="true" />
          Continue with Discord
        </a>
        <a className="button button--band" href={providerHref('band', returnPath, link)} style={{ minHeight: '3rem' }}>
          <MessageCircle size={18} aria-hidden="true" />
          Continue with BAND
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
        <h3 className="card-title">What we receive</h3>
        <p className="card-text">
          Only your public name and picture, and the account&apos;s ID. No email is requested. The
          <a href="/privacy"> privacy page</a> lists everything the site keeps.
        </p>
      </div>

      <div className="row" style={{ marginTop: 'var(--space-6)' }}>
        <Pill tone="muted">No passwords</Pill>
        <Pill tone="muted">One cookie</Pill>
        <Pill tone="muted">Delete any time</Pill>
      </div>
    </div>
  )
}
