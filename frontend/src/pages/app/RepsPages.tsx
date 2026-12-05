import { ExternalLink, Scale, Swords } from 'lucide-react'
import { AppLayout } from '../../components/AppLayout'
import { RequireLevel } from '../../components/gates'
import { EmptyState, PageHeader, Pill, Section } from '../../components/ui'
import { useApi } from '../../lib/useApi'
import { clanLink, formatDateTime } from '../../lib/format'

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

export function ClanWeightsButton() {
  const { data } = useApi<{ url: string | null }>('/api/reps/clan-weights-link')

  if (!data?.url) {
    return <p className="hint">The Clan Weights link is not set up yet.</p>
  }

  return (
    <a className="button button--primary" href={data.url} rel="noopener noreferrer" target="_blank">
      <Scale size={16} aria-hidden="true" />
      Clan Weights
      <ExternalLink size={13} aria-hidden="true" />
    </a>
  )
}

export function RepsWarsPage() {
  const { data, error, loading, reload } = useApi<WarsPayload>('/api/reps/wars')

  return (
    <RequireLevel level="rep" notice="members">
      <AppLayout>
        <div className="page">
          <PageHeader eyebrow="Reps" title="Last 10 wars" lede="The ten newest regular wars for each home clan, straight from the game.">
            <ClanWeightsButton />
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

          <div className="stack">
            {(data?.clans ?? []).map((clan) => (
              <Section key={clan.tag} title={clan.name}>
                <div className="row" style={{ marginBottom: 'var(--space-3)' }}>
                  <a className="button button--small" href={clanLink(clan.tag)} rel="noopener noreferrer" target="_blank">Clan link</a>
                  <Pill tone="green">{clan.record.wins} wins</Pill>
                  <Pill tone="red">{clan.record.losses} losses</Pill>
                  <Pill tone="muted">{clan.record.ties} ties</Pill>
                </div>

                {clan.private ? (
                  <p className="hint">This clan&apos;s war log is private in the game.</p>
                ) : clan.wars.length === 0 ? (
                  <p className="hint">No regular wars in the log yet.</p>
                ) : (
                  <div className="card" style={{ overflowX: 'auto' }}>
                    <table className="prose" style={{ width: '100%' }}>
                      <thead>
                        <tr>
                          <th>Ended</th>
                          <th>Opponent</th>
                          <th>Size</th>
                          <th>Result</th>
                          <th>Stars</th>
                          <th>Destruction</th>
                        </tr>
                      </thead>
                      <tbody>
                        {clan.wars.map((war) => (
                          <tr key={`${war.endedAt}-${war.opponentTag}`}>
                            <td>{formatDateTime(war.endedAt)}</td>
                            <td>{war.opponentName} <span className="tag">{war.opponentTag}</span></td>
                            <td>{war.size}v{war.size}</td>
                            <td>
                              <Pill tone={war.result === 'win' ? 'green' : war.result === 'loss' ? 'red' : 'muted'}>
                                {war.result === 'win' ? 'Win' : war.result === 'loss' ? 'Loss' : 'Tie'}
                              </Pill>
                            </td>
                            <td>{war.stars}–{war.opponentStars}</td>
                            <td>{war.destruction.toFixed(1)}%–{war.opponentDestruction.toFixed(1)}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Section>
            ))}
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
