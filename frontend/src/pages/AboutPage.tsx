import { Link } from 'react-router-dom'
import { CalendarDays, Gem, Swords, Trophy, Users } from 'lucide-react'
import { BAND_URL } from '../components/Shell'
import { PageHeader, Section } from '../components/ui'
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
              <div key={tile.title} className="card" style={{ height: '100%' }}>
                <h3 className="card-title">
                  <Icon size={18} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
                  {tile.title}
                </h3>
                <p className="card-text">{tile.text}</p>
              </div>
            )
          })}
        </div>
      </Section>

      <Section title="What to expect when you join">
        <div className="grid grid--3">
          {ABOUT.whatToExpect.map((item) => (
            <div key={item.title} className="card" style={{ height: '100%' }}>
              <h3 className="card-title">{item.title}</h3>
              <p className="card-text">{item.text}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Talk to us">
        <div className="card">
          <h3 className="card-title">
            <img src="/images/band-icon.png" alt="" className="band-icon" aria-hidden="true" />
            BAND
          </h3>
          <p className="card-text">
            Announcements, CWL sign-ups, base links, war mail, and the family calendar all live on
            BAND. Drop by anytime to say hi, reach a leader, or grab an open spot.
          </p>
          <div className="row" style={{ marginTop: 'var(--space-4)' }}>
            <a className="button button--band" href={BAND_URL} rel="noopener noreferrer" target="_blank">
              <img src="/images/band-icon.png" alt="" className="band-icon" aria-hidden="true" />
              Open BAND
            </a>
            <Link className="button" to="/docs/how-to-join">
              Read how to join
            </Link>
          </div>
        </div>
      </Section>
    </div>
  )
}
