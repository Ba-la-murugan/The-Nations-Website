import { Gem, Globe2, Sparkles, TrendingUp } from 'lucide-react'
import { PageHeader, Reveal, Section } from '../components/ui'
import { FWA } from '../content/site'

const ICONS = [TrendingUp, Sparkles, Gem]

export function FwaPage() {
  return (
    <div className="page">
      <PageHeader eyebrow="Farm War Alliance" title="FWA at The Nations" lede={FWA.paragraphs[0]} />

      <Section>
        <div className="card card--glow">
          <h2 className="card-title">
            <Gem size={20} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
            Arranged wars, real rewards
          </h2>
          <p>{FWA.paragraphs[1]}</p>
        </div>
      </Section>

      <Section title="Why farm wars">
        <div className="grid grid--3">
          {FWA.tiles.map((tile, index) => {
            const Icon = ICONS[index] ?? Sparkles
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
        <a
          className="button"
          href="https://farmwaralliance.org"
          rel="noopener noreferrer"
          target="_blank"
          style={{ marginTop: 'var(--space-6)' }}
        >
          <Globe2 size={16} aria-hidden="true" />
          For more, see the FWA site
        </a>
      </Section>
    </div>
  )
}
