import { Link } from 'react-router-dom'
import { ArrowRight, LogIn } from 'lucide-react'
import { BAND_URL } from '../components/Shell'
import { EmptyState, Section } from '../components/ui'
import { HOME_CLANS, PORTAL_CARDS } from '../content/site'
import { clanLink, cleanText } from '../lib/format'
import { useApi } from '../lib/useApi'
import type { Overview, PublicClans } from '../lib/types'

export function HomePage() {
  const overview = useApi<Overview>('/api/public/overview')
  const clansApi = useApi<PublicClans>('/api/public/clans')

  const liveByTag = new Map((clansApi.data?.clans ?? []).map((clan) => [clan.tag.toUpperCase(), clan]))
  const clanCount = overview.data?.clans ?? HOME_CLANS.length
  const memberCount = overview.data?.members
  const live = overview.data?.live === true
  const memberText = overview.loading
    ? '-'
    : memberCount === undefined
      ? '-'
      : `${memberCount.toLocaleString('en-GB')} members`

  return (
    <div>
      <section className="hero theme-dark">
        <div className="hero__inner">
          <div className="hero__copy">
            <h1 className="hero__title">The Nations: a family of Clash of Clans clans</h1>
            <p className="hero__text">
              Synchronised CWL, weekly 50v50 farm wars, and a global community playing under one
              banner.
            </p>
            <div className="hero__actions">
              <a className="button button--band" href={BAND_URL} rel="noopener noreferrer" target="_blank">
                <img src="/images/band-icon.png" alt="" className="band-icon" aria-hidden="true" />
                Join our BAND
              </a>
              <Link className="button" to="/docs">
                Read the docs
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <p className="hero__note" role="status">
              {live
                ? 'Clan numbers come from the game, refreshed automatically.'
                : overview.loading
                  ? 'Loading clan numbers from the game.'
                  : 'Live clan data is unavailable right now. Showing the family directory.'}
            </p>
          </div>
        </div>
      </section>

      <div className="spec-strip-wrap">
        <div className="spec-strip">
          <div className="spec-strip__item">
            <div className="spec-strip__label">Home clans</div>
            <div className="spec-strip__value">{clanCount} active clans</div>
          </div>
          <div className="spec-strip__item">
            <div className="spec-strip__label">Family members</div>
            <div className="spec-strip__value">{memberText}</div>
          </div>
          <div className="spec-strip__item">
            <div className="spec-strip__label">Farm wars</div>
            <div className="spec-strip__value">50v50 synchronised</div>
          </div>
          <div className="spec-strip__item">
            <div className="spec-strip__label">Monthly CWL</div>
            <div className="spec-strip__value">Every Town Hall</div>
          </div>
        </div>
      </div>

      <div className="page">
        <Section
          title="Explore The Nations Hub"
          description="Everything the family uses, in one place. Public pages need no account."
        >
          <div className="bento-grid">
            {PORTAL_CARDS.map((card) => (
              <Link key={card.to} to={card.to} className="bento-cell">
                <div className="bento-cell__head">
                  <h3 className="bento-cell__title">{card.title}</h3>
                  <ArrowRight size={16} aria-hidden="true" className="bento-cell__arrow" />
                </div>
                <p className="bento-cell__text">{card.text}</p>
              </Link>
            ))}
          </div>
        </Section>

        <Section title="Community headquarters" description="The family&apos;s home on BAND, open to every member and guest.">
          <div className="bento-grid">
            <div className="bento-cell bento-cell--static">
              <h3 className="bento-cell__title" style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                <img src="/images/band-icon.png" alt="" className="band-icon" aria-hidden="true" />
                BAND
              </h3>
              <p className="bento-cell__text">
                The family&apos;s main announcement board and the place leaders coordinate CWL,
                Clan Games and Raid Weekends.
              </p>
              <a className="button button--band" href={BAND_URL} rel="noopener noreferrer" target="_blank" style={{ marginTop: 'var(--space-5)', alignSelf: 'flex-start' }}>
                <img src="/images/band-icon.png" alt="" className="band-icon" aria-hidden="true" />
                Open BAND
              </a>
            </div>
            <div className="bento-cell bento-cell--static">
              <h3 className="bento-cell__title">Member access</h3>
              <p className="bento-cell__text">
                Sign in with Discord or BAND to open the members&apos; pages, the CWL board and the
                Help Desk.
              </p>
              <Link className="button" to="/login" style={{ marginTop: 'var(--space-5)', alignSelf: 'flex-start' }}>
                <LogIn size={16} aria-hidden="true" />
                Sign in
              </Link>
            </div>
          </div>
        </Section>

        <Section
          title="How a month in The Nations works"
          description="Every clan follows the same calendar so you always know what is running next."
        >
          <div className="bento-grid">
            <div className="bento-cell bento-cell--static">
              <h3 className="bento-cell__title">Back-to-back 50v50 FWA wars</h3>
              <p className="bento-cell__text">
                Between CWL weeks, all six home clans sync together in Farm War Alliance matches for
                steady loot and clan XP while your heroes keep upgrading.
              </p>
            </div>
            <div className="bento-cell bento-cell--static">
              <h3 className="bento-cell__title">Monthly CWL across satellite clans</h3>
              <p className="bento-cell__text">
                At the start of each month, members sign up and move into league-matched satellite
                clans so every Town Hall gets fair matchups and full medals.
              </p>
            </div>
            <div className="bento-cell bento-cell--static">
              <h3 className="bento-cell__title">Weekend Capital Raids</h3>
              <p className="bento-cell__text">
                Every Friday to Monday, clans clear Raid Weekends together with shared district
                priorities for consistent raid medals.
              </p>
            </div>
            <div className="bento-cell bento-cell--static">
              <h3 className="bento-cell__title">Full-tier Clan Games</h3>
              <p className="bento-cell__text">
                Every home clan pushes past the top reward tier each month so every active member
                collects all bonus rewards.
              </p>
            </div>
          </div>
        </Section>

        <Section
          title="The six home clans"
          description="Each clan has its own character. Click any clan tag to open it directly in Clash of Clans."
          action={
            <Link to="/clans" className="button">
              Full directory
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          }
        >
          {HOME_CLANS.length === 0 ? (
            <EmptyState title="No clans are listed yet." />
          ) : (
            <div className="grid grid--3">
              {HOME_CLANS.map((clan) => {
                const liveClan = liveByTag.get(clan.tag.toUpperCase())
                const fullName = cleanText(liveClan?.name ?? '') || clan.name
                return (
                  <div key={clan.tag} className="card" style={{ height: '100%' }}>
                    <div className="home-clan-head">
                      {liveClan?.badgeUrl ? (
                        <img
                          src={liveClan.badgeUrl}
                          alt={`${fullName} clan badge`}
                          className="clan-badge-img"
                          loading="lazy"
                        />
                      ) : null}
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
                    <p className="card-text" style={{ marginTop: 'var(--space-3)' }}>
                      {clan.description}
                    </p>
                  </div>
                )
              })}
            </div>
          )}
        </Section>
      </div>
    </div>
  )
}
