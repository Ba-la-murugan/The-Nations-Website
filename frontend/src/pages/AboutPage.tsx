import { CalendarDays, Gem, Globe2, MessageCircle, Swords, Trophy, Users } from 'lucide-react'
import { BAND_URL, DISCORD_URL } from '../components/Shell'
import { PageHeader, Reveal, Section } from '../components/ui'
import { ABOUT } from '../content/site'

const TILE_ICONS = [ShieldCheckIcon, Swords, Trophy, Users]

function ShieldCheckIcon({ size = 18 }: { size?: number }) {
  return <Gem size={size} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
}

export function AboutPage() {
  return (
    <div className="page">
      <PageHeader eyebrow="Who we are" title="About The Nations" lede={ABOUT.opening} />

      <Section title="One banner, six clans">
        <div className="stack">
          <p>{ABOUT.events}</p>
          <div className="card card--red">
            <h3 className="card-title">
              <Gem size={18} aria-hidden="true" style={{ color: 'var(--color-red-text)' }} />
              Farm War Alliance
            </h3>
            <p className="card-text">{ABOUT.fwa}</p>
          </div>
        </div>
      </Section>

      <Section title="What we do together">
        <div className="grid grid--4">
          {ABOUT.tiles.map((tile, index) => {
            const Icon = TILE_ICONS[index] ?? CalendarDays
            return (
              <Reveal key={tile.title} delay={index * 60}>
                <div className="card" style={{ height: '100%' }}>
                  <h3 className="card-title">
                    <Icon size={18} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
                    {tile.title}
                  </h3>
                  <p className="card-text">{tile.text}</p>
                </div>
              </Reveal>
            )
          })}
        </div>
      </Section>

      <Section title="Talk to us">
        <div className="grid grid--2">
          <div className="card">
            <h3 className="card-title">
              <MessageCircle size={18} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
              BAND
            </h3>
            <p className="card-text">Announcements, CWL sign-ups and the family calendar.</p>
            <a className="button" href={BAND_URL} rel="noopener noreferrer" target="_blank" style={{ marginTop: 'var(--space-4)' }}>
              Open BAND
            </a>
          </div>
          <div className="card">
            <h3 className="card-title">
              <Globe2 size={18} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
              Discord
            </h3>
            <p className="card-text">Chat, strategy and the quickest route to a leader.</p>
            <a className="button" href={DISCORD_URL} rel="noopener noreferrer" target="_blank" style={{ marginTop: 'var(--space-4)' }}>
              Join Discord
            </a>
          </div>
        </div>
      </Section>
    </div>
  )
}
