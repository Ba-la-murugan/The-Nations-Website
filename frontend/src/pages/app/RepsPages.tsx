import { useState } from 'react'
import { ExternalLink, Scale, Swords } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { InlineClanBadge } from '../../components/BrandIcons'
import { RequireLevel } from '../../components/gates'
import { EmptyState, LoadingBlock, PageHeader, Pill } from '../../components/ui'
import { useApi } from '../../lib/useApi'
import { HOME_CLANS } from '../../content/site'
import { clanLink, cleanText, formatDateTime, plural, safeHttpsUrl } from '../../lib/format'
import type { PublicClans } from '../../lib/types'

type WarsPayload = {
  clans: {
    tag: string
    name: string
    private: boolean
    record: { wins: number; losses: number; ties: number }
    wars: {
      endedAt: string
      opponentName: string
      opponentTag: string
      size: number
      result: 'win' | 'loss' | 'tie'
      stars: number
      opponentStars: number
      destruction: number
      opponentDestruction: number
    }[]
  }[]
}

type War = WarsPayload['clans'][number]['wars'][number]

const RESULT_LABEL: Record<War['result'], string> = { win: 'Win', loss: 'Loss', tie: 'Tie' }
const RESULT_TONE: Record<War['result'], 'green' | 'red' | 'muted'> = {
  win: 'green',
  loss: 'red',
  tie: 'muted',
}

export function ClanWeightsButton({ url }: { url: string }) {
  return (
    <a className="button button--primary button--small" href={url} rel="noopener noreferrer" target="_blank">
      <Scale size={14} aria-hidden="true" />
      Clan Weights
      <ExternalLink size={12} aria-hidden="true" />
    </a>
  )
}

export function RepsWarsPage() {
  return (
    <RequireLevel level="rep" notice="members">
      <RepsWarsInner />
    </RequireLevel>
  )
}

function RepsWarsInner() {
  const { data, error, loading, reload } = useApi<WarsPayload>('/api/reps/wars')
  const { data: publicClans } = useApi<PublicClans>('/api/public/clans')
  const { data: weightsLink, loading: weightsLoading } = useApi<{ url: string | null }>(
    '/api/reps/clan-weights-link',
  )
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const badgeByTag = new Map((publicClans?.clans ?? []).map((c) => [c.tag.toUpperCase(), c.badgeUrl ?? null]))

  const weightsUrl = safeHttpsUrl(weightsLink?.url)
  const clans = data?.clans ?? []
  const activeClan = clans.find((c) => c.tag === selectedTag) ?? clans[0] ?? null
  const activeSeed = activeClan ? HOME_CLANS.find((item) => item.tag === activeClan.tag) : null
  const activeName = activeClan ? cleanText(activeClan.name, 40) || activeSeed?.name || 'Home clan' : ''

  return (
    <AppLayout>
      <div className="page">
          <PageHeader
            title="Last 10 wars"
            lede="Recent regular war logs for each home clan directly from Clash of Clans."
            action={weightsUrl ? <ClanWeightsButton url={weightsUrl} /> : undefined}
          />

          {!weightsLoading && !weightsUrl ? (
            <div className="ws-notice" style={{ marginBottom: '16px' }}>
              The Clan Weights link is not set up yet.
            </div>
          ) : null}

          {loading && !data ? <LoadingBlock label="Loading war logs" rows={4} /> : null}
          {error ? (
            <div className="ws-notice ws-notice--error" role="alert">
              <div>
                <strong>The war logs are not available right now.</strong>
                <div style={{ marginTop: '2px' }}>{error.message}</div>
              </div>
              <button type="button" className="button button--small" onClick={reload}>Try again</button>
            </div>
          ) : null}
          {data && clans.length === 0 ? <EmptyState title="No home clans are set up yet." /> : null}

          {activeClan ? (
            <>
              <div className="ws-tabs" role="tablist" aria-label="Home clans">
                {clans.map((clan) => {
                  const seed = HOME_CLANS.find((item) => item.tag === clan.tag)
                  const label = (cleanText(clan.name, 40) || seed?.name || clan.tag).replace(/^The Nations\s+/i, '')
                  const badgeUrl = badgeByTag.get(clan.tag.toUpperCase())
                  return (
                    <button
                      key={clan.tag}
                      type="button"
                      role="tab"
                      className="ws-tab"
                      aria-selected={activeClan.tag === clan.tag}
                      onClick={() => setSelectedTag(clan.tag)}
                    >
                      <span className="row" style={{ gap: '6px', alignItems: 'center' }}>
                        <InlineClanBadge name={label} badgeUrl={badgeUrl} size={18} />
                        {label}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="row row--between" style={{ marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
                <div className="row" style={{ gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <InlineClanBadge name={activeName} badgeUrl={badgeByTag.get(activeClan.tag.toUpperCase())} size={24} />
                  <strong style={{ fontSize: 'var(--text-body)' }}>{activeName}</strong>
                  <span className="tag">{activeClan.tag}</span>
                  <Pill tone="green">{plural(activeClan.record.wins, 'win')}</Pill>
                  <Pill tone="red">{plural(activeClan.record.losses, 'loss', 'losses')}</Pill>
                  {activeClan.record.ties > 0 ? <Pill tone="muted">{plural(activeClan.record.ties, 'tie')}</Pill> : null}
                </div>
                <a
                  className="button button--small"
                  href={clanLink(activeClan.tag)}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  Open clan
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              </div>

              {activeClan.private ? (
                <div className="workspace-panel" style={{ color: 'var(--color-muted)' }}>
                  This clan&apos;s war log is private in the game.
                </div>
              ) : activeClan.wars.length === 0 ? (
                <div className="workspace-panel" style={{ color: 'var(--color-muted)' }}>
                  No regular wars in the log yet.
                </div>
              ) : (
                <div className="table-wrap" role="region" aria-label={`${activeName} war log`} tabIndex={0}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Opponent</th>
                        <th scope="col">Size</th>
                        <th scope="col">Stars</th>
                        <th scope="col">Destruction</th>
                        <th scope="col">Result</th>
                        <th scope="col">Ended</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeClan.wars.map((war, index) => {
                        const opponent = cleanText(war.opponentName, 40)
                        return (
                          <tr key={`${war.endedAt}-${war.opponentTag}-${index}`}>
                            <td>
                              <strong>{opponent || war.opponentTag}</strong>
                              {opponent ? <div className="tag" style={{ fontSize: 'var(--text-label)' }}>{war.opponentTag}</div> : null}
                            </td>
                            <td className="tabular">{war.size}v{war.size}</td>
                            <td className="tabular">{war.stars} - {war.opponentStars}</td>
                            <td className="tabular">{war.destruction.toFixed(1)}% - {war.opponentDestruction.toFixed(1)}%</td>
                            <td>
                              <Pill tone={RESULT_TONE[war.result]}>{RESULT_LABEL[war.result]}</Pill>
                            </td>
                            <td className="tabular" style={{ whiteSpace: 'nowrap' }}>{formatDateTime(war.endedAt)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <p className="hint" style={{ marginTop: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Swords size={13} aria-hidden="true" /> League wars are left out. The log refreshes when older than an hour.
              </p>
            </>
          ) : null}
      </div>
    </AppLayout>
  )
}
