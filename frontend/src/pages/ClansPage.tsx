import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, Users } from 'lucide-react'
import { ErrorState, LoadingBlock, PageHeader, Pill, Section } from '../components/ui'
import { HOME_CLANS } from '../content/site'
import { clanLink, cleanText } from '../lib/format'
import { useApi } from '../lib/useApi'
import type { PublicClans } from '../lib/types'

function ClanBadge({ name, badgeUrl }: { name: string; badgeUrl?: string | null }) {
  if (badgeUrl) {
    return (
      <img
        src={badgeUrl}
        alt={`${name} clan badge`}
        className="clan-badge-img clan-badge-img--lg"
        loading="lazy"
      />
    )
  }

  const initial = name.trim().charAt(0).toUpperCase() || 'N'
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'grid',
        placeItems: 'center',
        width: '3rem',
        height: '3rem',
        border: '1px solid var(--color-accent)',
        borderRadius: '0.75rem',
        color: 'var(--color-accent-strong)',
        fontWeight: 600,
        fontSize: '1.25rem',
        boxShadow: '0 0 calc(12px * var(--glow-strength)) var(--glow-accent)',
      }}
    >
      {initial}
    </span>
  )
}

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

export function ClansPage() {
  const { data, error, loading, reload } = useApi<PublicClans>('/api/public/clans')

  const liveByTag = new Map((data?.clans ?? []).map((clan) => [clan.tag.toUpperCase(), clan]))

  return (
    <div className="page">
      <PageHeader
        eyebrow="Clan family directory"
        title="Our clan links"
        lede="Six home clans, one family. Member counts and war states come from the game; the join button opens the clan in Clash of Clans."
      />

      <p className="hint" role="status" style={{ marginBottom: 'var(--space-6)' }}>
        {loading
          ? 'Loading live clan data.'
          : data?.live
            ? 'Live data from the game.'
            : 'Live data is unavailable right now. Clan names and descriptions are still shown.'}
      </p>

      {error && !data ? (
        <div className="stack">
          <ErrorState error={error} onRetry={reload} title="Live clan data did not load" />
        </div>
      ) : loading && !data ? (
        <LoadingBlock label="Loading clans" rows={6} />
      ) : (
        <div className="grid grid--2">
          {HOME_CLANS.map((seed) => {
            const live = liveByTag.get(seed.tag)
            const name = cleanText(live?.name ?? seed.name, 40)
            const members = live?.members
            const stateLabel = live?.warStateLabel ?? 'Not in war'

            return (
              <article key={seed.tag} className="card" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <ClanBadge name={name} badgeUrl={live?.badgeUrl} />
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

                <p className="card-text" style={{ marginTop: 'var(--space-4)' }}>
                  {seed.description}
                </p>

                <div className="row" style={{ marginTop: 'auto', paddingTop: 'var(--space-4)' }}>
                  <Pill tone="muted">
                    <Users size={13} aria-hidden="true" />
                    {members === undefined ? 'Members unknown' : `${members}/50 members`}
                  </Pill>
                  <Pill tone={STATE_TONE[live?.warState ?? 'unknown']}>{stateLabel}</Pill>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <Section title="Picking a home clan">
        <div className="card">
          <p className="card-text">
            All six home clans share the same FWA war sync schedule, the same monthly CWL pool, and
            the same BAND community. Click any clan tag above to open that clan directly in Clash of
            Clans. If your first choice is full, pick another open clan from the list and say hello
            on BAND so a leader can get you settled.
          </p>
          <p className="hint" style={{ marginTop: 'var(--space-3)' }}>
            New to the family? Read the <Link to="/docs/how-to-join">how to join guide</Link> or
            check how our <Link to="/fwa">FWA farm wars</Link> work.
          </p>
        </div>
      </Section>
    </div>
  )
}
