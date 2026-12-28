import { Link } from 'react-router-dom'
import { RULES } from '../content/site'
import { DocsShell } from './DocsPage'

export function CodePage() {
  return (
    <DocsShell
      currentRoute="/code"
      group="Start Here"
      title="Family Rules"
      lead="Core expectations for every member across all six clans."
      toc={[
        { id: 'rules', title: 'Core Standards' },
        { id: 'handling', title: 'Enforcement' },
      ]}
    >
      <section id="rules" style={{ marginTop: '28px' }}>
        <h2 style={{ fontSize: '1.25rem', marginBottom: '12px' }}>Core Standards</h2>
        <div className="hairline-list">
          {RULES.map((rule) => (
            <article key={rule.number} className="hairline-row" aria-labelledby={`rule-${rule.number}`}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '6px' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--color-accent-strong)' }}>
                  {rule.number}
                </span>
                <h3 id={`rule-${rule.number}`} style={{ fontSize: '1rem', margin: 0 }}>
                  {rule.title}
                </h3>
              </div>
              <p style={{ marginBottom: '8px', fontSize: '0.9rem', color: 'var(--color-text)' }}>
                {rule.text}
              </p>
              <ul style={{ marginBottom: 0, fontSize: '0.85rem', color: 'var(--color-muted)' }}>
                {rule.details.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section id="handling" style={{ marginTop: '32px' }}>
        <h2 style={{ fontSize: '1.25rem', marginBottom: '12px' }}>Enforcement</h2>
        <div className="card">
          <p className="card-text">
            Leaders handle minor issues privately first. Missed attacks or base mix-ups start with a
            direct reminder in BAND or clan chat so you have a chance to resolve them. Repeated
            issues or fair-play violations result in removal.
          </p>
          <p className="hint" style={{ marginTop: 'var(--space-3)' }}>
            Need help with a situation or want to talk to a leader? Open a thread on the{' '}
            <Link to="/app/help">Help Desk</Link> or review the <Link to="/terms">Terms of Use</Link>.
          </p>
        </div>
      </section>
    </DocsShell>
  )
}
