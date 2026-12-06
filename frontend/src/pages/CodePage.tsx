import { PageHeader, Pill, Reveal } from '../components/ui'
import { RULES } from '../content/site'

export function CodePage() {
  return (
    <div className="page">
      <PageHeader
        eyebrow="Community constitution"
        title="Code of the Nations"
        lede="Four rules every member agrees to. They keep the family worth playing in."
      />

      <div className="stack">
        {RULES.map((rule, index) => (
          <Reveal key={rule.number} delay={index * 70}>
            <article className="card card--glow" aria-labelledby={`rule-${rule.number}`}>
              <div className="row row--between">
                <span className="stat__value tabular" style={{ color: 'var(--color-accent-strong)' }}>
                  {rule.number}
                </span>
                <Pill tone="accent">Mandatory</Pill>
              </div>
              <h2 id={`rule-${rule.number}`} style={{ marginTop: 'var(--space-3)' }}>
                {rule.title}
              </h2>
              <p className="card-text" style={{ fontSize: '1rem' }}>
                {rule.text}
              </p>
            </article>
          </Reveal>
        ))}
      </div>

      <p className="hint" style={{ marginTop: 'var(--space-8)' }}>
        Breaking a rule is handled by the leaders, in private first. The full terms are on the{' '}
        <a href="/terms">terms page</a>.
      </p>
    </div>
  )
}
