import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CalendarDays,
  Gem,
  Globe2,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react'
import { BAND_URL, DISCORD_URL } from '../components/Shell'
import { EmptyState, Reveal, Section } from '../components/ui'
import { HOME_CLANS, PORTAL_CARDS } from '../content/site'
import { useApi } from '../lib/useApi'
import type { Overview } from '../lib/types'

const PORTAL_ICONS = [Users, Globe2, Sparkles, ShieldCheck, Gem, CalendarDays]

export function HomePage() {
  const overview = useApi<Overview>('/api/public/overview')

  const clanCount = overview.data?.clans ?? HOME_CLANS.length
  const memberCount = overview.data?.members
  const live = overview.data?.live === true

  return (
    <div>
      <section className="hero">
        <div className="hero__inner">
          <Reveal>
            <span className="pill pill--accent">
              <span className="status-dot" aria-hidden="true" style={{ background: 'var(--color-accent)' }} />
              Unite. Compete. Conquer.
            </span>
          </Reveal>
          <Reveal delay={60}>
            <h1 className="hero__title" style={{ marginTop: 'var(--space-5)' }}>
              The Nations <Gem className="gem" size={44} aria-hidden="true" /> a family of Clash of
              Clans clans
            </h1>
          </Reveal>
          <Reveal delay={120}>
            <p className="hero__text">
              An elite family of Clash of Clans war and farming clans. Synchronised CWL, weekly
              farm wars, and a global community united under one banner.
            </p>
          </Reveal>
          <Reveal delay={180}>
            <div className="hero__actions">
              <a className="button button--primary" href={BAND_URL} rel="noopener noreferrer" target="_blank">
                <MessageCircle size={17} aria-hidden="true" />
                Join our BAND
              </a>
              <a className="button" href={DISCORD_URL} rel="noopener noreferrer" target="_blank">
                <Globe2 size={17} aria-hidden="true" />
                Discord
              </a>
              <Link className="button" to="/login">
                Member access
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </Reveal>

          <div className="stats">
            <Reveal delay={220}>
              <div className="card">
                <div className="stat__value">{clanCount}</div>
                <div className="stat__label">Home clans</div>
              </div>
            </Reveal>
            <Reveal delay={260}>
              <div className="card">
                <div className="stat__value">
                  {overview.loading ? '—' : memberCount === undefined ? '—' : memberCount.toLocaleString('en-GB')}
                </div>
                <div className="stat__label">Members across the family</div>
              </div>
            </Reveal>
            <Reveal delay={300}>
              <div className="card">
                <div className="stat__value">50v50</div>
                <div className="stat__label">Synchronised farm wars</div>
              </div>
            </Reveal>
            <Reveal delay={340}>
              <div className="card">
                <div className="stat__value">Monthly</div>
                <div className="stat__label">CWL across every clan</div>
              </div>
            </Reveal>
          </div>
          <p className="hint" style={{ marginTop: 'var(--space-4)' }} role="status">
            {live
              ? 'Clan numbers come from the game, refreshed automatically.'
              : overview.loading
                ? 'Loading clan numbers from the game.'
                : 'Live clan data is unavailable right now. Showing the family list.'}
          </p>
        </div>
      </section>

      <div className="page">
        <Section
          title="Explore The Nations Hub"
          description="Everything the family uses, in one place. Public pages need no account."
        >
          <div className="grid grid--3">
            {PORTAL_CARDS.map((card, index) => {
              const Icon = PORTAL_ICONS[index] ?? Sparkles
              return (
                <Reveal key={card.to} delay={index * 60}>
                  <Link to={card.to} className="card card--interactive" style={{ height: '100%' }}>
                    <span className="pill pill--accent">{card.tag}</span>
                    <h3 className="card-title" style={{ marginTop: 'var(--space-4)' }}>
                      <Icon size={18} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
                      {card.title}
                    </h3>
                    <p className="card-text">{card.text}</p>
                    <span className="row" style={{ marginTop: 'var(--space-4)', color: 'var(--color-accent-strong)', fontSize: '0.875rem' }}>
                      Read more
                      <ArrowRight size={15} aria-hidden="true" />
                    </span>
                  </Link>
                </Reveal>
              )
            })}
          </div>
        </Section>

        <Section title="Community headquarters" description="Two places, one family. Both are open to every member and guest.">
          <div className="grid grid--2">
            <Reveal>
              <div className="card card--glow">
                <h3 className="card-title">
                  <MessageCircle size={18} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
                  BAND
                </h3>
                <p className="card-text">
                  The family&apos;s main announcement board and the place leaders coordinate CWL,
                  Clan Games and Raid Weekends.
                </p>
                <a className="button" href={BAND_URL} rel="noopener noreferrer" target="_blank" style={{ marginTop: 'var(--space-4)' }}>
                  Open BAND
                </a>
              </div>
            </Reveal>
            <Reveal delay={80}>
              <div className="card card--glow">
                <h3 className="card-title">
                  <Globe2 size={18} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
                  Discord
                </h3>
                <p className="card-text">
                  Chat, base layouts and attack planning. The fastest way to reach a leader or find
                  a clan that fits how you play.
                </p>
                <a className="button" href={DISCORD_URL} rel="noopener noreferrer" target="_blank" style={{ marginTop: 'var(--space-4)' }}>
                  Join Discord
                </a>
              </div>
            </Reveal>
          </div>
        </Section>

        <Section
          title="The six home clans"
          description="Each clan has its own character. The join link opens the clan in Clash of Clans."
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
              {HOME_CLANS.map((clan, index) => (
                <Reveal key={clan.tag} delay={index * 50}>
                  <div className="card">
                    <h3 className="card-title">{clan.name}</h3>
                    <p className="tag">{clan.tag}</p>
                    <p className="card-text" style={{ marginTop: 'var(--space-2)' }}>
                      {clan.description}
                    </p>
                  </div>
                </Reveal>
              ))}
            </div>
          )}
        </Section>
      </div>
    </div>
  )
}
