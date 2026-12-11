import { Link } from 'react-router-dom'
import { PageHeader, Section } from '../components/ui'
import { RULES } from '../content/site'

export function CodePage() {
  return (
    <div className="page">
      <PageHeader
        eyebrow="Community constitution"
        title="Code of the Nations"
        lede="Four rules every member agrees to. They keep all six clans fair, active, and welcoming."
      />

      <div className="stack">
        {RULES.map((rule) => (
          <article key={rule.number} className="card" aria-labelledby={`rule-${rule.number}`}>
            <span className="stat__value tabular" style={{ color: 'var(--color-accent-strong)' }}>
              {rule.number}
            </span>
            <h3 id={`rule-${rule.number}`} className="card-title" style={{ marginTop: 'var(--space-3)' }}>
              {rule.title}
            </h3>
            <p className="card-text">{rule.text}</p>
            <ul style={{ marginTop: 'var(--space-3)', marginBottom: 0 }}>
              {rule.details.map((detail) => (
                <li key={detail} className="card-text">
                  {detail}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>

      <Section title="How rules are handled">
        <div className="card">
          <p className="card-text">
            Leaders handle mistakes in private first. Missed attacks or base mix-ups start with a
            quick reminder in BAND or clan chat so you have a chance to fix it. Repeated issues or
            fair-play violations lead to removal to protect the rest of the family.
          </p>
          <p className="hint" style={{ marginTop: 'var(--space-3)' }}>
            Need help with a situation or want to talk to a leader? Open a thread on the{' '}
            <Link to="/app/help">Help Desk</Link> or review the <Link to="/terms">terms page</Link>.
          </p>
        </div>
      </Section>
    </div>
  )
}
