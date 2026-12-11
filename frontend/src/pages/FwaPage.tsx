import { Link } from 'react-router-dom'
import { Gem, Globe2, Sparkles, TrendingUp } from 'lucide-react'
import { PageHeader, Section } from '../components/ui'
import { FWA } from '../content/site'

const ICONS = [TrendingUp, Sparkles, Gem]

export function FwaPage() {
  return (
    <div className="page">
      <PageHeader eyebrow="Farm War Alliance" title="FWA at The Nations" lede={FWA.paragraphs[0]} />

      <Section>
        <div className="card">
          <h2 className="card-title">
            <Gem size={20} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
            Arranged wars, real rewards
          </h2>
          <p className="card-text">{FWA.paragraphs[1]}</p>
        </div>
      </Section>

      <Section title="Why farm wars">
        <div className="grid grid--3">
          {FWA.tiles.map((tile, index) => {
            const Icon = ICONS[index] ?? Sparkles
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

      <Section title="How a 50v50 farm war runs">
        <div className="bento-grid">
          {FWA.steps.map((step) => (
            <div key={step.title} className="bento-cell bento-cell--static">
              <h3 className="bento-cell__title">{step.title}</h3>
              <p className="bento-cell__text">{step.text}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Before your first FWA war">
        <div className="card">
          <ul style={{ margin: 0 }}>
            {FWA.checklist.map((item) => (
              <li key={item} className="card-text">
                {item}
              </li>
            ))}
          </ul>
          <div className="row" style={{ marginTop: 'var(--space-5)' }}>
            <Link className="button button--primary" to="/bases">
              View base links
            </Link>
            <a
              className="button"
              href="https://farmwaralliance.org"
              rel="noopener noreferrer"
              target="_blank"
            >
              <Globe2 size={16} aria-hidden="true" />
              Official FWA site
            </a>
          </div>
        </div>
      </Section>
    </div>
  )
}
