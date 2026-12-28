import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle, Inbox, Loader2 } from 'lucide-react'
import type { ApiFailure } from '../lib/api'

export function PageHeader({
  title,
  lede,
  action,
  children,
}: {
  eyebrow?: string
  title: string
  lede?: string
  action?: ReactNode
  children?: ReactNode
}) {
  return (
    <header
      className="stack"
      style={{
        paddingBottom: 'var(--space-5)',
        borderBottom: '1px solid var(--color-border)',
        marginBottom: 'var(--space-6)',
      }}
    >
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div className="stack" style={{ gap: 'var(--space-1)' }}>
          <h1 style={{ fontSize: '1.5rem', lineHeight: 1.25 }}>{title}</h1>
          {lede ? <p className="lede" style={{ fontSize: '0.9rem' }}>{lede}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </header>
  )
}

export function Section({
  title,
  description,
  action,
  children,
  id,
}: {
  title?: string
  description?: string
  action?: ReactNode
  children: ReactNode
  id?: string
}) {
  return (
    <section className="section" id={id} aria-labelledby={id ? `${id}-title` : undefined}>
      {title ? (
        <div className="section-head">
          <div className="stack">
            <h2 id={id ? `${id}-title` : undefined}>{title}</h2>
            {description ? <p className="lede">{description}</p> : null}
          </div>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  )
}

export function Pill({
  tone = 'muted',
  children,
}: {
  tone?: 'muted' | 'accent' | 'red' | 'green'
  children: ReactNode
}) {
  return <span className={`status-text${tone === 'muted' ? '' : ` status-text--${tone}`}`}>{children}</span>
}

export function LoadingBlock({ label = 'Loading', rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div className="stack" role="status" aria-live="polite">
      <span className="visually-hidden">{label}</span>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="skeleton" style={{ height: index === 0 ? '4rem' : '3rem' }} />
      ))}
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="state">
      <Inbox size={28} aria-hidden="true" />
      <h2>{title}</h2>
      {children ? <p className="muted">{children}</p> : null}
    </div>
  )
}

export function ErrorState({
  error,
  onRetry,
  title = 'That did not load',
}: {
  error: ApiFailure
  onRetry?: () => void
  title?: string
}) {
  const [copied, setCopied] = useState(false)

  return (
    <div className="state state--error" role="alert">
      <AlertTriangle size={28} aria-hidden="true" style={{ color: 'var(--color-red-text)' }} />
      <h2>{title}</h2>
      <p className="muted">{error.message}</p>
      {error.requestId ? (
        <p className="hint">
          Request ID: <span className="tabular">{error.requestId}</span>{' '}
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={() => {
              void navigator.clipboard?.writeText(error.requestId ?? '').then(() => setCopied(true))
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </p>
      ) : null}
      {onRetry ? (
        <button type="button" className="button" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  )
}

export function InlineSpinner({ label = 'Working' }: { label?: string }) {
  return (
    <span className="row" role="status">
      <Loader2 size={16} aria-hidden="true" className="spin" />
      <span className="hint">{label}</span>
    </span>
  )
}

// Reveal-on-scroll (IntersectionObserver). The CSS drops the effect when the
// device asks for less motion; the observer then simply marks everything seen.
export function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node) return

    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true)
            observer.disconnect()
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    )

    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      className={`reveal${visible ? ' is-visible' : ''}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  )
}

export function SupercellNotice() {
  return (
    <div className="supercell-notice">
      This material is unofficial and is not endorsed by Supercell. For more information see{' '}
      <a href="https://supercell.com/en/fan-content-policy/" rel="noopener noreferrer" target="_blank">
        Supercell&apos;s Fan Content Policy
      </a>
      .
    </div>
  )
}

export function ClanBadge({
  name,
  badgeUrl,
  size = 'md',
}: {
  name: string
  badgeUrl?: string | null
  size?: 'sm' | 'md' | 'lg'
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const showImage = Boolean(badgeUrl) && failedUrl !== badgeUrl

  if (showImage && badgeUrl) {
    return (
      <img
        src={badgeUrl}
        alt={`${name} clan badge`}
        className={`clan-badge-img clan-badge-img--${size}`}
        loading="lazy"
        onError={() => setFailedUrl(badgeUrl)}
      />
    )
  }

  const initial = name.trim().charAt(0).toUpperCase() || 'N'
  return (
    <span aria-hidden="true" className={`clan-badge-fallback clan-badge-fallback--${size}`}>
      {initial}
    </span>
  )
}

export function KeyValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="row" style={{ gap: 'var(--space-2)', alignItems: 'baseline' }}>
      <span className="hint">{label}</span>
      <span>{children}</span>
    </div>
  )
}
