import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Megaphone } from 'lucide-react'
import type { ReactNode } from 'react'
import { BAND_URL } from '../components/Shell'
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Pill, Section } from '../components/ui'
import { formatDateTime } from '../lib/format'
import { useApi } from '../lib/useApi'
import type { PulsePage as PulsePayload } from '../lib/types'

const URL_PATTERN = /(https:\/\/[^\s<>"']+)/g
const IS_URL = /^https:\/\/[^\s<>"']+$/

// S9: plain text with line breaks; an https address becomes a link that opens in
// a new tab. Nothing else is formatted.
export function linkifyText(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let index = 0

  for (const line of text.split(/\r?\n/)) {
    const parts = line.split(URL_PATTERN)

    nodes.push(
      <span key={`line-${index++}`}>
        {parts.map((part, partIndex) =>
          IS_URL.test(part) ? (
            <a
              key={partIndex}
              href={part}
              rel="noopener noreferrer"
              target="_blank"
            >
              {part}
            </a>
          ) : (
            <span key={partIndex}>{part}</span>
          ),
        )}
      </span>,
    )
    nodes.push(<br key={`br-${index++}`} />)
  }

  return nodes
}

export function PulsePage() {
  const [page, setPage] = useState(1)
  const { data, error, loading, reload } = useApi<PulsePayload>(`/api/public/pulse?page=${page}`, [page])

  return (
    <div className="page">
      <PageHeader
        title="The Pulse"
        lede="Announcements from the leaders, newest first."
      />

      {loading && !data ? <LoadingBlock label="Loading announcements" rows={2} /> : null}

      {error && !data ? <ErrorState error={error} onRetry={reload} /> : null}

      {data && data.items.length === 0 ? <EmptyState title="No news yet." /> : null}

      {data && data.items.length > 0 ? (
        <div className="stack" style={{ gap: 'var(--space-4)' }}>
          {data.items.map((item) => (
            <article key={item.id} className="card">
              <div className="row row--between" style={{ alignItems: 'baseline' }}>
                <h3 className="card-title" style={{ margin: 0 }}>{item.title}</h3>
                <Pill tone="muted">
                  <Megaphone size={12} aria-hidden="true" />
                  {formatDateTime(item.createdAt)}
                </Pill>
              </div>
              <div className="card-text" style={{ marginTop: 'var(--space-3)' }}>
                {linkifyText(item.text)}
              </div>
              {item.editedAt ? <p className="hint" style={{ marginTop: 'var(--space-2)' }}>edited</p> : null}
            </article>
          ))}
        </div>
      ) : null}

      {data && (page > 1 || data.hasMore) ? (
        <div className="row row--between" style={{ marginTop: 'var(--space-6)' }}>
          <button
            type="button"
            className="button button--small"
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            disabled={page === 1 || loading}
          >
            Newer
          </button>
          <span className="hint">Page {page}</span>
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

      <Section title="What gets posted here">
        <div className="card">
          <p className="card-text">
            Leaders share family-wide updates, important announcements, and general news across all
            six clans right here on The Pulse. It is the quickest way to stay in the loop without
            scrolling through chat history. Logged-in members also get a notification in their
            dashboard whenever a new post goes up.
          </p>
          <div className="row" style={{ marginTop: 'var(--space-4)' }}>
            <a className="button button--band" href={BAND_URL} rel="noopener noreferrer" target="_blank">
              <img src="/images/band-icon.png" alt="" className="band-icon" aria-hidden="true" />
              Join The Nations
            </a>
            <Link className="button" to="/rules">
              Read the rules
            </Link>
          </div>
        </div>
      </Section>
    </div>
  )
}
