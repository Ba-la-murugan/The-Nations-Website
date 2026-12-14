import { Link } from 'react-router-dom'
import { ArrowRight, LogIn } from 'lucide-react'
import { BAND_URL } from '../components/Shell'
import { ClanBadge, EmptyState } from '../components/ui'
import { HOME_CLANS } from '../content/site'
import { clanLink, cleanText } from '../lib/format'
import { useSession } from '../lib/session'
import { useApi } from '../lib/useApi'
import type { Overview, PublicClans } from '../lib/types'

const HIGHLIGHTS = [
  {
    title: '50v50 FWA farm wars',
    text: 'Back-to-back synced farm wars for easy loot and fast clan XP while your heroes stay upgrading.',
  },
  {
    title: 'Monthly CWL',
    text: 'Matched satellite clans every month so every Town Hall gets fair matchups and full league medals.',
  },
  {
    title: 'One BAND community',
    text: 'War calls, CWL sign-ups, Clan Games pushes, and weekend Capital Raids all hanging out in one place.',
  },
] as const

export function HomePage() {
  const { viewer } = useSession()
  const overview = useApi<Overview>('/api/public/overview')
  const clansApi = useApi<PublicClans>('/api/public/clans')

  const liveByTag = new Map((clansApi.data?.clans ?? []).map((clan) => [clan.tag.toUpperCase(), clan]))
  const clanCount = overview.data?.clans ?? HOME_CLANS.length
  const memberCount = overview.data?.members
  const live = overview.data?.live === true
  const memberText = overview.loading || memberCount === undefined ? '—' : memberCount.toLocaleString('en-US')

  return (
    <div className="landing theme-dark">
      <div className="landing__content">
        <section className="landing-hero">
          <h1 className="landing-hero__title">The Nations</h1>
          <p className="landing-hero__text">
            A chill Clash of Clans family with {clanCount} home clans, back-to-back 50v50 farm wars,
            monthly CWL, and one active BAND community.
          </p>
          <div className="landing-hero__actions">
            <a className="button button--band" href={BAND_URL} rel="noopener noreferrer" target="_blank">
              <img src="/images/band-icon.png" alt="" className="band-icon" aria-hidden="true" />
              Join our BAND
            </a>
            <Link className="button landing-btn-secondary" to={viewer?.loggedIn ? '/app' : '/login'}>
              <LogIn size={16} aria-hidden="true" />
              {viewer?.loggedIn ? 'Open dashboard' : 'Member access'}
            </Link>
          </div>
          {!live ? (
            <p className="landing-hero__note" role="status">
              {overview.loading
                ? 'Loading live clan numbers from the game.'
                : 'Live clan data is unavailable right now. Showing the family directory.'}
            </p>
          ) : null}
        </section>

        <div className="landing-body">
          <section aria-label="Family overview" className="landing-panel landing-overview">
            <div className="landing-overview__item">
              <div className="landing-overview__value">{clanCount}</div>
              <div className="landing-overview__label">Home clans</div>
            </div>
            <div className="landing-overview__item">
              <div className="landing-overview__value">{memberText}</div>
              <div className="landing-overview__label">Total members</div>
            </div>
            <div className="landing-overview__item">
              <div className="landing-overview__value">50v50</div>
              <div className="landing-overview__label">FWA wars &amp; monthly CWL</div>
            </div>
          </section>

          <section className="landing-section" aria-labelledby="home-clans-heading">
            <div className="landing-section__head">
              <div>
                <h2 id="home-clans-heading">Home clans</h2>
                <p className="landing-section__lede">
                  Click any clan tag to open it directly in Clash of Clans.
                </p>
              </div>
              <Link to="/clans" className="button button--small landing-btn-secondary">
                More details
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>

            {HOME_CLANS.length === 0 ? (
              <EmptyState title="No clans are listed yet." />
            ) : (
              <div className="grid grid--3">
                {HOME_CLANS.map((clan) => {
                  const liveClan = liveByTag.get(clan.tag.toUpperCase())
                  const fullName = cleanText(liveClan?.name ?? '') || clan.name
                  return (
                    <article key={clan.tag} className="landing-panel landing-clan">
                      <div className="home-clan-head">
                        <ClanBadge name={fullName} badgeUrl={liveClan?.badgeUrl} size="md" />
                        <div style={{ minWidth: 0 }}>
                          <h3 className="card-title" style={{ margin: 0 }}>{fullName}</h3>
                          <p className="tag" style={{ margin: 0 }}>
                            <a
                              href={clanLink(clan.tag)}
                              rel="noopener noreferrer"
                              target="_blank"
                              className="tag-link"
                              title={`Open ${fullName} in Clash of Clans`}
                            >
                              {clan.tag}
                            </a>
                            {liveClan ? ` · ${liveClan.members}/50` : ''}
                          </p>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          <section className="landing-section" aria-labelledby="how-we-play-heading">
            <div className="landing-section__head">
              <h2 id="how-we-play-heading">What you&apos;ll find here</h2>
            </div>
            <div className="landing-panel landing-pillars">
              {HIGHLIGHTS.map((item) => (
                <div key={item.title} className="landing-pillars__item">
                  <h3 className="bento-cell__title">{item.title}</h3>
                  <p className="bento-cell__text">{item.text}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="landing-cta" aria-labelledby="join-heading">
            <h2 id="join-heading">Ready to join the family?</h2>
            <p className="landing-cta__text">
              Hop into our BAND community to grab a spot, or check out the docs to see how our farm
              wars and CWL work.
            </p>
            <div className="landing-hero__actions">
              <a className="button button--band" href={BAND_URL} rel="noopener noreferrer" target="_blank">
                <img src="/images/band-icon.png" alt="" className="band-icon" aria-hidden="true" />
                Join The Nations
              </a>
              <Link className="button landing-btn-secondary" to="/docs">
                Read the docs
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
