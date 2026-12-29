import { Link } from 'react-router-dom'
import { RULES } from '../content/site'
import { DocsShell } from './DocsPage'

export function CodePage() {
  return (
    <DocsShell
      currentRoute="/family-rules"
      group="Start Here"
      title="Family Rules"
      lead="Simple ground rules that keep all six clans chill, active, and drama-free."
      toc={[
        { id: 'rules', title: 'The Basics' },
        { id: 'handling', title: 'How Leaders Handle Issues' },
      ]}
    >
      <section id="rules" style={{ marginTop: 'var(--space-8)' }}>
        <h2 style={{ marginBottom: 'var(--space-3)' }}>The Basics</h2>
        <div className="hairline-list">
          {RULES.map((rule) => (
            <article key={rule.number} className="hairline-row" aria-labelledby={`rule-${rule.number}`}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '6px' }}>
                <span className="tabular" style={{ fontSize: 'var(--text-small)', fontWeight: 600, color: 'var(--color-accent-strong)' }}>
                  {rule.number}
                </span>
                <h3 id={`rule-${rule.number}`} style={{ margin: 0 }}>
                  {rule.title}
                </h3>
              </div>
              <p style={{ marginBottom: '8px', color: 'var(--color-text)' }}>
                {rule.text}
              </p>
              <ul style={{ marginBottom: 0, color: 'var(--color-muted)' }}>
                {rule.details.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section id="handling" style={{ marginTop: 'var(--space-8)' }}>
        <h2 style={{ marginBottom: 'var(--space-3)' }}>How Leaders Handle Issues</h2>
        <div className="card">
          <p className="card-text">
            Everyone slips up now and then. If you miss a war hit or forget to switch your base, a
            leader will ping you in BAND or clan chat first so you can fix it. Repeat misses or
            cheating will get you kicked.
          </p>
          <p className="hint" style={{ marginTop: 'var(--space-3)' }}>
            Got a question or want to talk something through with a leader? Open a thread on the{' '}
            <Link to="/app/help">Help Desk</Link> or check the <Link to="/terms-of-use">Terms of Use</Link>.
          </p>
        </div>
      </section>
    </DocsShell>
  )
}
