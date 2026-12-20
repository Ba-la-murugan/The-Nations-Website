import { ExternalLink, Scale, Swords } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { RequireLevel } from '../../components/gates'
import { EmptyState, PageHeader, Pill } from '../../components/ui'
import { useApi } from '../../lib/useApi'
import { HOME_CLANS } from '../../content/site'
import { clanLink, cleanText, formatDateTime, plural } from '../../lib/format'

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
    <a className="button button--primary" href={url} rel="noopener noreferrer" target="_blank">
      <Scale size={16} aria-hidden="true" />
      Clan Weights
      <ExternalLink size={13} aria-hidden="true" />
    </a>
  )
}

export function RepsWarsPage() {
  const { data, error, loading, reload } = useApi<WarsPayload>('/api/reps/wars')
  const { data: weightsLink, loading: weightsLoading } = useApi<{ url: string | null }>(
    '/api/reps/clan-weights-link',
  )

  const weightsUrl = weightsLink?.url ?? null

  return (
    <RequireLevel level="rep" notice="members">
      <AppLayout>
        <div className="page">
          <PageHeader
            eyebrow="Reps"
            title="Last 10 wars"
            lede="The ten newest regular wars for each home clan, straight from the game."
            action={weightsUrl ? <ClanWeightsButton url={weightsUrl} /> : undefined}
          >
            {!weightsLoading && !weightsUrl ? (
              <p className="hint">The Clan Weights link is not set up yet.</p>
            ) : null}
          </PageHeader>

          {loading && !data ? <p className="hint">Loading war logs.</p> : null}
          {error ? (
            <div className="state">
              <h2>The war logs are not available right now.</h2>
              <p>{error.message}</p>
              <button type="button" className="button" onClick={reload}>Try again</button>
            </div>
          ) : null}
          {data && data.clans.length === 0 ? <EmptyState title="No home clans are set up yet." /> : null}

          <div className="grid grid--2">
            {(data?.clans ?? []).map((clan) => {
              const seed = HOME_CLANS.find((item) => item.tag === clan.tag)
              const name = cleanText(clan.name, 40) || seed?.name || 'Home clan'

              return (
                <article
                  key={clan.tag}
                  className="card"
                  style={{ display: 'flex', flexDirection: 'column', height: '100%' }}
                >
                  <div className="row row--between" style={{ alignItems: 'flex-start', gap: 'var(--space-3)' }}>
                    <div style={{ minWidth: 0 }}>
                      <h2 className="card-title" style={{ margin: 0 }}>{name}</h2>
                      <div className="row" style={{ marginTop: 'var(--space-1)' }}>
                        <span className="tag">{clan.tag}</span>
                      </div>
                    </div>
                    <a
                      className="button button--small"
                      href={clanLink(clan.tag)}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      <ExternalLink size={14} aria-hidden="true" />
                      Clan link
                    </a>
                  </div>

                  <div className="row" style={{ marginTop: 'var(--space-4)' }}>
                    <Pill tone="green">{plural(clan.record.wins, 'win')}</Pill>
                    <Pill tone="red">{plural(clan.record.losses, 'loss', 'losses')}</Pill>
                    <Pill tone="muted">{plural(clan.record.ties, 'tie')}</Pill>
                  </div>

                  {clan.private ? (
                    <p className="hint" style={{ marginTop: 'var(--space-4)' }}>
                      This clan&apos;s war log is private in the game.
                    </p>
                  ) : clan.wars.length === 0 ? (
                    <p className="hint" style={{ marginTop: 'var(--space-4)' }}>
                      No regular wars in the log yet.
                    </p>
                  ) : (
                    <div
                      role="region"
                      aria-label={`${name} war log`}
                      tabIndex={0}
                      style={{ overflowX: 'auto', marginTop: 'var(--space-4)' }}
                    >
                      <table className="prose" style={{ width: '100%' }}>
                        <thead>
                          <tr>
                            <th scope="col">Ended</th>
                            <th scope="col">Opponent</th>
                            <th scope="col">Size</th>
                            <th scope="col">Result</th>
                            <th scope="col">Stars</th>
                            <th scope="col">Destruction</th>
                          </tr>
                        </thead>
                        <tbody>
                          {clan.wars.map((war, index) => {
                            const opponent = cleanText(war.opponentName, 40)
                            return (
                              <tr key={`${war.endedAt}-${war.opponentTag}-${index}`}>
                                <td>{formatDateTime(war.endedAt)}</td>
                                <td>
                                  {opponent ? `${opponent} ` : null}
                                  <span className="tag">{war.opponentTag}</span>
                                </td>
                                <td>{war.size}v{war.size}</td>
                                <td>
                                  <Pill tone={RESULT_TONE[war.result]}>{RESULT_LABEL[war.result]}</Pill>
                                </td>
                                <td>{war.stars}-{war.opponentStars}</td>
                                <td>{war.destruction.toFixed(1)}%-{war.opponentDestruction.toFixed(1)}%</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </article>
              )
            })}
          </div>

          {(data?.clans ?? []).length > 0 ? (
            <p className="hint" style={{ marginTop: 'var(--space-6)' }}>
              <Swords size={13} aria-hidden="true" /> League wars are left out. The log is refreshed when older than an hour.
            </p>
          ) : null}
        </div>
      </AppLayout>
    </RequireLevel>
  )
}
