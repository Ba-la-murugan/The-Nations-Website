import { CalendarDays, Gem, MessageCircle, Swords, Trophy, Users } from 'lucide-react'
import { BAND_URL } from '../components/Shell'
import { PageHeader, Reveal, Section } from '../components/ui'
import { ABOUT } from '../content/site'

const TILE_ICONS = [ShieldCheckIcon, Swords, Trophy, Users]

function ShieldCheckIcon({ size = 18 }: { size?: number }) {
  return <Gem size={size} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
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
                    <Icon size={18} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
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
        <div className="card">
          <h3 className="card-title">
            <MessageCircle size={18} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
            BAND
          </h3>
          <p className="card-text">
            Announcements, CWL sign-ups, chat, strategy and the family calendar. The quickest route
            to a leader.
          </p>
          <a className="button" href={BAND_URL} rel="noopener noreferrer" target="_blank" style={{ marginTop: 'var(--space-4)' }}>
            Open BAND
          </a>
        </div>
      </Section>
    </div>
  )
}
