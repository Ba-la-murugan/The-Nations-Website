import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ExternalLink } from 'lucide-react'
import { BAND_URL } from '../components/Shell'

const ABOUT_ACTIVITIES = [
  {
    title: 'FWA alliance',
    text: 'Arranged 50v50 farm wars with partner clans so you get war loot even while your heroes are down.',
  },
  {
    title: 'Monthly CWL',
    text: 'Separate throwaway clans every month so every player can play CWL alongside regular FWA wars.',
  },
  {
    title: 'Clan Games',
    text: 'All six home clans pitch in to unlock every reward tier early each month.',
  },
  {
    title: 'Raid weekends',
    text: 'Capital raids every weekend with clear upgrade priorities and steady raid medals.',
  },
] as const

const ABOUT_EXPECT = [
  {
    num: '01',
    title: 'Six clans, one family',
    text: 'Whether you join Blast, Blood, Metal, Storm, Ice, or Zen, you share the same BAND group, CWL pool, and family rules.',
  },
  {
    num: '02',
    title: 'Clear war calls',
    text: 'Leaders post win or loss calls and attack instructions ahead of time so you always know what to hit.',
  },
  {
    num: '03',
    title: 'Upgrade at your pace',
    text: 'FWA wars do not need your heroes awake, so you can upgrade freely all month and have them ready for CWL.',
  },
] as const

const FWA_TILES = [
  {
    title: 'Heroes stay upgrading',
    text: 'No need to sit out of war while your heroes are down. Keep them upgrading non-stop and still pull in war bonuses.',
  },
  {
    title: 'Easy, quick hits',
    text: 'No spending half an hour planning an attack. FWA layouts are built to be cleared fast with simple armies.',
  },
  {
    title: 'No war drama',
    text: 'Everyone follows the same clear rules, so wars stay relaxed with no pressure over bad matchups.',
  },
] as const

const FWA_STEPS = [
  {
    num: '01',
    title: 'Prep your base',
    text: 'Set your active war layout to an approved FWA base. Make sure to update your base as you upgrade your Town Hall.',
  },
  {
    num: '02',
    title: 'Read clan mail',
    text: 'Check clan mail before attacking to see whether it is a win war or a loss war and follow any battle directions.',
  },
  {
    num: '03',
    title: 'Use both hits',
    text: 'Follow the clan mail for your hits, then use your second attack to grab extra loot before the war ends.',
  },
] as const

export function AboutPage({ initialTab = 'us' }: { initialTab?: 'us' | 'fwa' }) {
  const [tab, setTab] = useState<'us' | 'fwa'>(initialTab)

  useEffect(() => {
    setTab(initialTab)
  }, [initialTab])

  const isFwa = tab === 'fwa'

  return (
    <div className="page" style={{ maxWidth: '60rem' }}>
      <div className="about-tabs" role="tablist" aria-label="About sections">
        <button
          type="button"
          role="tab"
          className="about-tab"
          aria-selected={!isFwa}
          onClick={() => setTab('us')}
        >
          About us
        </button>
        <button
          type="button"
          role="tab"
          className="about-tab"
          aria-selected={isFwa}
          onClick={() => setTab('fwa')}
        >
          About FWA
        </button>
      </div>

      {!isFwa ? (
        <>
          <header style={{ paddingBottom: 'var(--space-8)', borderBottom: '1px solid var(--color-border)' }}>
            <h1 style={{ marginBottom: 'var(--space-3)' }}>About The Nations</h1>
            <p style={{ fontSize: '1rem', lineHeight: 1.7, color: 'var(--color-text)', maxWidth: '68ch' }}>
              The Nations is a laid-back Clash of Clans family built for players who like organized
              wars, steady progress, and friendly clanmates.
            </p>
            <p style={{ fontSize: '0.95rem', lineHeight: 1.65, color: 'var(--color-muted)', maxWidth: '68ch', marginBottom: 0 }}>
              Between CWL weeks we run non-stop 50v50 FWA farm wars, spin up league clans for Clan
              War Leagues each month, max out Clan Games together, and hit Capital Raids every weekend.
            </p>
          </header>

          <section style={{ padding: 'var(--space-8) 0', borderBottom: '1px solid var(--color-border)' }}>
            <h2 style={{ fontSize: '1.25rem', marginBottom: 'var(--space-5)' }}>What we do together</h2>
            <div className="grid grid--2" style={{ gap: 'var(--space-6) var(--space-8)' }}>
              {ABOUT_ACTIVITIES.map((item) => (
                <div key={item.title}>
                  <h3 style={{ fontSize: '0.95rem', marginBottom: 'var(--space-1)' }}>{item.title}</h3>
                  <p style={{ fontSize: '0.875rem', color: 'var(--color-muted)', marginBottom: 0 }}>{item.text}</p>
                </div>
              ))}
            </div>
          </section>

          <section style={{ padding: 'var(--space-8) 0' }}>
            <h2 style={{ fontSize: '1.25rem', marginBottom: 'var(--space-2)' }}>What to expect when you join</h2>
            <p className="hint" style={{ marginBottom: 'var(--space-5)' }}>
              How life across our six home clans works day to day.
            </p>
            <div>
              {ABOUT_EXPECT.map((item) => (
                <div key={item.num} className="about-split-row">
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--space-2)' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-accent-strong)' }}>
                      {item.num}
                    </span>
                    <h3 style={{ fontSize: '0.95rem', margin: 0 }}>{item.title}</h3>
                  </div>
                  <p style={{ fontSize: '0.875rem', color: 'var(--color-muted)', marginBottom: 0 }}>{item.text}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="card" style={{ marginTop: 'var(--space-3)' }}>
            <h2 style={{ fontSize: '1.125rem', marginBottom: 'var(--space-2)' }}>Talk to us on BAND</h2>
            <p className="card-text" style={{ maxWidth: '62ch' }}>
              All six clans share one BAND group. It is the fastest way to reach a leader, find an
              open spot, or ask a question.
            </p>
            <div className="row" style={{ marginTop: 'var(--space-5)' }}>
              <a className="button button--band" href={BAND_URL} rel="noopener noreferrer" target="_blank">
                <img src="/images/band-icon.png" alt="" className="band-icon" aria-hidden="true" />
                Join The Nations
              </a>
              <Link className="button" to="/rules/how-to-join">
                Read how to join
              </Link>
              <button type="button" className="button" onClick={() => setTab('fwa')}>
                About FWA →
              </button>
            </div>
          </section>
        </>
      ) : (
        <>
          <header style={{ paddingBottom: 'var(--space-8)', borderBottom: '1px solid var(--color-border)' }}>
            <h1 style={{ marginBottom: 'var(--space-3)' }}>Farm War Alliance (FWA)</h1>
            <p style={{ fontSize: '1rem', lineHeight: 1.7, color: 'var(--color-text)', maxWidth: '68ch' }}>
              FWA stands for Farm War Alliance: a global network of hundreds of Clash of Clans clans
              that sync war searches so they match against each other in arranged 50v50 wars.
            </p>
            <p style={{ fontSize: '0.95rem', lineHeight: 1.65, color: 'var(--color-muted)', maxWidth: '68ch', marginBottom: 0 }}>
              We use easy-to-3-star layouts and take turns winning, keeping wars stress-free and
              predictable for both clans.
            </p>
          </header>

          <section style={{ padding: 'var(--space-8) 0', borderBottom: '1px solid var(--color-border)' }}>
            <h2 style={{ fontSize: '1.25rem', marginBottom: 'var(--space-5)' }}>Why FWA works</h2>
            <div className="about-3col">
              {FWA_TILES.map((item) => (
                <div key={item.title}>
                  <h3 style={{ fontSize: '0.95rem', marginBottom: 'var(--space-1)' }}>{item.title}</h3>
                  <p style={{ fontSize: '0.875rem', color: 'var(--color-muted)', marginBottom: 0 }}>{item.text}</p>
                </div>
              ))}
            </div>
          </section>

          <section style={{ padding: 'var(--space-8) 0' }}>
            <h2 style={{ fontSize: '1.25rem', marginBottom: 'var(--space-2)' }}>What happens each war</h2>
            <p className="hint" style={{ marginBottom: 'var(--space-5)' }}>
              Every FWA war follows the same straightforward flow.
            </p>
            <div>
              {FWA_STEPS.map((item) => (
                <div key={item.num} className="about-split-row">
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--space-2)' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-accent-strong)' }}>
                      {item.num}
                    </span>
                    <h3 style={{ fontSize: '0.95rem', margin: 0 }}>{item.title}</h3>
                  </div>
                  <p style={{ fontSize: '0.875rem', color: 'var(--color-muted)', marginBottom: 0 }}>{item.text}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="card" style={{ marginTop: 'var(--space-3)' }}>
            <h2 style={{ fontSize: '1.125rem', marginBottom: 'var(--space-4)' }}>Before your first FWA war</h2>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              <li style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-2)', fontSize: '0.9rem' }}>
                <Check size={16} aria-hidden="true" style={{ color: 'var(--color-accent-strong)', marginTop: '3px', flexShrink: 0 }} />
                <span>
                  Copy an approved FWA base layout for your Town Hall level from{' '}
                  <Link to="/bases" style={{ textDecoration: 'underline' }}>here</Link> or BAND.
                </span>
              </li>
              <li style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-2)', fontSize: '0.9rem' }}>
                <Check size={16} aria-hidden="true" style={{ color: 'var(--color-accent-strong)', marginTop: '3px', flexShrink: 0 }} />
                <span>Set your in-game war preference to green all the time.</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-2)', fontSize: '0.9rem' }}>
                <Check size={16} aria-hidden="true" style={{ color: 'var(--color-accent-strong)', marginTop: '3px', flexShrink: 0 }} />
                <span>Double-check that your FWA layout is active as your war base before prep day ends.</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-2)', fontSize: '0.9rem' }}>
                <Check size={16} aria-hidden="true" style={{ color: 'var(--color-accent-strong)', marginTop: '3px', flexShrink: 0 }} />
                <span>Check your clan mail before attacking on battle day so you know whether it is a win war or a loss war.</span>
              </li>
            </ul>
            <div className="row" style={{ marginTop: 'var(--space-5)' }}>
              <Link className="button button--primary" to="/bases">
                View FWA bases
              </Link>
              <a className="button" href="https://farmwaralliance.org" rel="noopener noreferrer" target="_blank">
                <ExternalLink size={14} aria-hidden="true" />
                Official FWA site
              </a>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
