import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { BAND_REDIRECT_PATH } from '../components/Shell'
import { ErrorState, LoadingBlock } from '../components/ui'
import { formatDate, formatTime, safeHttpsUrl } from '../lib/format'
import { useApi } from '../lib/useApi'
import type { PulsePage as PulsePayload } from '../lib/types'

const URL_PATTERN = /(https:\/\/[^\s<>"']+)/g
const IS_URL = /^https:\/\/[^\s<>"']+$/

// S9: plain text with line breaks; an https address becomes a link that opens in
// a new tab. Nothing else is formatted.
export function linkifyText(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let index = 0
  const lines = text.split(/\r?\n/)

  lines.forEach((line, lineIdx) => {
    const parts = line.split(URL_PATTERN)

    nodes.push(
      <span key={`line-${index++}`}>
        {parts.map((part, partIndex) => {
          if (!IS_URL.test(part)) return <span key={partIndex}>{part}</span>
          const trimmed = part.replace(/[.,;:!?)]+$/, '')
          const suffix = part.slice(trimmed.length)
          const href = safeHttpsUrl(trimmed)
          return href ? (
            <span key={partIndex}>
              <a href={href} rel="noopener noreferrer" target="_blank">
                {trimmed}
              </a>
              {suffix}
            </span>
          ) : (
            <span key={partIndex}>{part}</span>
          )
        })}
      </span>,
    )
    if (lineIdx < lines.length - 1) {
      nodes.push(<br key={`br-${index++}`} />)
    }
  })

  return nodes
}

export function PulsePage() {
  const [page, setPage] = useState(1)
  const { data, error, loading, reload } = useApi<PulsePayload>(`/api/public/pulse?page=${page}`, [page])

  return (
    <div className="updates-page">
      <header className="updates-header">
        <div>
          <h1>Updates</h1>
          <p>Family announcements, CWL reminders, and clan news from leadership.</p>
        </div>
        <span className="updates-badge">Local timezone</span>
      </header>

      {loading && !data ? <LoadingBlock label="Loading updates" rows={3} /> : null}

      {error && !data ? <ErrorState error={error} onRetry={reload} /> : null}

      {data && data.items.length === 0 ? (
        <div className="updates-empty">
          <div className="updates-empty__title">No updates posted yet</div>
          <div className="updates-empty__sub">
            Leader announcements and schedule reminders will appear here as soon as they are published.
          </div>
        </div>
      ) : null}

      {data && data.items.length > 0 ? (
        <div className="updates-timeline">
          {data.items.map((item, idx) => (
            <article key={item.id} className="updates-timeline__item">
              <div className="updates-date">
                {page === 1 && idx === 0 ? (
                  <span className="updates-badge updates-badge--accent">Latest</span>
                ) : null}
                <span className="updates-date__day">{formatDate(item.createdAt)}</span>
                <span className="updates-date__time">
                  {formatTime(item.createdAt)}
                  {item.editedAt ? ' · Edited' : ''}
                </span>
              </div>
              <div>
                <h2 className="updates-post__title">{item.title}</h2>
                <div className="updates-post__body">{linkifyText(item.text)}</div>
              </div>
            </article>
          ))}
        </div>
      ) : null}

      {data && (page > 1 || data.hasMore) ? (
        <div className="updates-pager">
          <button
            type="button"
            className="button button--small"
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            disabled={page === 1 || loading}
          >
            Newer
          </button>
          <span>Page {page}</span>
          <button
            type="button"
            className="button button--small"
            onClick={() => setPage((value) => value + 1)}
            disabled={!data.hasMore || loading}
          >
            Older
          </button>
        </div>
      ) : null}

      <section className="updates-info-strip" aria-label="Stay in the loop">
        <div className="updates-info-strip__text">
          <div className="updates-info-strip__title">Never miss an announcement</div>
          <div className="updates-info-strip__sub">
            Logged-in members get a dashboard alert whenever a new update is posted.
          </div>
        </div>
        <div className="updates-info-strip__actions">
          <a
            className="button button--band button--small"
            href={BAND_REDIRECT_PATH}
            rel="noopener noreferrer"
            target="_blank"
          >
            <img src="/images/band-icon.png" alt="" className="band-icon" aria-hidden="true" />
            Join The Nations
          </a>
          <Link className="button button--small" to="/rules">
            Read the rules
          </Link>
        </div>
      </section>
    </div>
  )
}
