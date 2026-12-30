import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { BAND_REDIRECT_PATH } from '../components/Shell'
import { ClanBadge, ErrorState, LoadingBlock, PageHeader } from '../components/ui'
import { HOME_CLANS } from '../content/site'
import { clanLink, cleanText, formatDateTime } from '../lib/format'
import { useApi } from '../lib/useApi'
import type { PublicClans } from '../lib/types'

function CopyTag({ tag }: { tag: string }) {
  const [copied, setCopied] = useState(false)

  return (
    <button
      type="button"
      className="button button--ghost button--small"
      onClick={() => {
        void navigator.clipboard?.writeText(tag).then(() => {
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1600)
        })
      }}
      aria-label={copied ? `Copied ${tag}` : `Copy tag ${tag}`}
    >
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      {copied ? 'Copied' : 'Copy tag'}
    </button>
  )
}

const STATE_TONE = {
  preparation: 'accent',
  inWar: 'red',
  warEnded: 'green',
  notInWar: 'muted',
  unknown: 'muted',
} as const

const CLAN_FRESH_MS = 60 * 60 * 1000

function isFreshLive(live: boolean | undefined, fetchedAt: string | null | undefined): boolean {
  if (live !== true || !fetchedAt) return false
  const parsed = Date.parse(fetchedAt)
  if (!Number.isFinite(parsed)) return false
  return Date.now() - parsed <= CLAN_FRESH_MS
}

export function ClansPage() {
  const { data, error, loading, reload } = useApi<PublicClans>('/api/public/clans')

  const liveByTag = new Map((data?.clans ?? []).map((clan) => [clan.tag.toUpperCase(), clan]))
  const isLive = isFreshLive(data?.live, data?.fetchedAt)

  return (
    <div className="page">
      <PageHeader
        title="Our home clans"
        lede="All six home clans in The Nations. Check open spots, copy a tag, or open any clan straight in the game."
      />

      <p className="hint" role="status" style={{ marginBottom: 'var(--space-6)' }}>
        {loading
          ? 'Loading live clan data.'
          : isLive
            ? 'Live data from the game.'
            : data?.fetchedAt
              ? `Live data is unavailable right now. Showing cached clan data from ${formatDateTime(data.fetchedAt)}.`
              : 'Live data is unavailable right now. Clan names and tags are still shown.'}
      </p>

      {error && !data ? (
        <div className="stack">
          <ErrorState error={error} onRetry={reload} title="Live clan data did not load" />
        </div>
      ) : loading && !data ? (
        <LoadingBlock label="Loading clans" rows={6} />
      ) : (
        <div className="grid grid--2" style={{ gap: 'var(--space-5)' }}>
          {HOME_CLANS.map((seed) => {
            const live = liveByTag.get(seed.tag.toUpperCase())
            const name = cleanText(live?.name ?? seed.name, 40)
            const members = live?.members
            const stateLabel = live?.warStateLabel ?? 'Not in war'
            const tone = STATE_TONE[live?.warState ?? 'unknown']
            const description = live?.description ? cleanText(live.description, 400) : null
            const leader = live?.leader ? cleanText(live.leader, 40) : null
            const coLeaders = (live?.coLeaders ?? [])
              .map((entry) => cleanText(entry, 40))
              .filter(Boolean)

            return (
              <article key={seed.tag} className="card clan-card">
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <ClanBadge name={name} badgeUrl={live?.badgeUrl} size="lg" />
                  <div style={{ minWidth: 0 }}>
                    <h2 className="card-title" style={{ margin: 0 }}>{name}</h2>
                    <div className="row" style={{ marginTop: 'var(--space-1)' }}>
                      <a
                        href={clanLink(seed.tag)}
                        rel="noopener noreferrer"
                        target="_blank"
                        className="tag tag-link"
                        title={`Open ${name} in Clash of Clans`}
                      >
                        {seed.tag}
                      </a>
                      <CopyTag tag={seed.tag} />
                    </div>
                  </div>
                </div>

                {description ? (
                  <p className="clan-desc">{description}</p>
                ) : !isLive ? (
                  <p className="clan-desc clan-desc--muted">In-game description unavailable right now.</p>
                ) : null}

                <dl className="clan-meta">
                  <div className="clan-meta__item">
                    <dt className="clan-meta__label">Members</dt>
                    <dd className="clan-meta__value">
                      {members === undefined ? '…' : `${members}/50`}
                    </dd>
                  </div>
                  <div className="clan-meta__item">
                    <dt className="clan-meta__label">War status</dt>
                    <dd className="clan-meta__value">
                      <span className={`status-dot status-dot--${tone}`} aria-hidden="true" />
                      {stateLabel}
                    </dd>
                  </div>
                </dl>

                {leader || coLeaders.length > 0 ? (
                  <dl className="clan-leadership">
                    {leader ? (
                      <div className="clan-leadership__row">
                        <dt className="clan-leadership__label">Leader</dt>
                        <dd className="clan-leadership__names">{leader}</dd>
                      </div>
                    ) : null}
                    {coLeaders.length > 0 ? (
                      <div className="clan-leadership__row">
                        <dt className="clan-leadership__label">Co-Leaders</dt>
                        <dd className="clan-leadership__names">{coLeaders.join(', ')}</dd>
                      </div>
                    ) : null}
                  </dl>
                ) : null}
              </article>
            )
          })}
        </div>
      )}

      <div className="clans-join-callout">
        <p>
          Wanna join one of our clans? Please join our{' '}
          <a href={BAND_REDIRECT_PATH} rel="noopener noreferrer" target="_blank">
            BAND
          </a>
          .
        </p>
      </div>
    </div>
  )
}
