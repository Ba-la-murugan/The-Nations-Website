import { useState } from 'react'
import { Check, Copy, ExternalLink, Shield, Users } from 'lucide-react'
import { ErrorState, LoadingBlock, PageHeader, Pill, Reveal } from '../components/ui'
import { HOME_CLANS } from '../content/site'
import { clanLink, cleanText } from '../lib/format'
import { useApi } from '../lib/useApi'
import type { PublicClans } from '../lib/types'

function ClanBadge({ name }: { name: string }) {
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
          {HOME_CLANS.map((seed, index) => {
            const live = liveByTag.get(seed.tag)
            const name = cleanText(live?.name ?? seed.name, 40)
            const members = live?.members
            const stateLabel = live?.warStateLabel ?? 'Not in war'

            return (
              <Reveal key={seed.tag} delay={index * 50}>
                <article className="card card--glow" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                  <div className="row" style={{ alignItems: 'flex-start' }}>
                    <ClanBadge name={name} />
                    <div style={{ minWidth: 0 }}>
                      <h2 className="card-title" style={{ margin: 0 }}>{name}</h2>
                      <div className="row" style={{ marginTop: 'var(--space-1)' }}>
                        <span className="tag">{seed.tag}</span>
                        <CopyTag tag={seed.tag} />
                      </div>
                    </div>
                  </div>

                  <p className="card-text" style={{ marginTop: 'var(--space-4)' }}>
                    {seed.description}
                  </p>

                  <div className="row" style={{ marginTop: 'var(--space-4)', marginBottom: 'var(--space-5)' }}>
                    <Pill tone="muted">
                      <Users size={13} aria-hidden="true" />
                      {members === undefined ? 'Members unknown' : `${members} members`}
                    </Pill>
                    <Pill tone={STATE_TONE[live?.warState ?? 'unknown']}>{stateLabel}</Pill>
                  </div>

                  <a
                    className="button button--primary"
                    href={clanLink(seed.tag)}
                    rel="noopener noreferrer"
                    target="_blank"
                    style={{ marginTop: 'auto', alignSelf: 'flex-start' }}
                  >
                    <Shield size={16} aria-hidden="true" />
                    Open in Clash of Clans
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                </article>
              </Reveal>
            )
          })}
        </div>
      )}

      <p className="hint" style={{ marginTop: 'var(--space-8)' }}>
        A full clan? Open another home clan from the list, then say hello on BAND so a
        leader knows who you are.
      </p>
    </div>
  )
}
