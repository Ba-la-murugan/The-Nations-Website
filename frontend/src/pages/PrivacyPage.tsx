import { PRIVACY_SECTIONS } from '../content/site'
import { DocsShell } from './DocsPage'

export function PrivacyPage() {
  return (
    <DocsShell
      currentRoute="/privacy-policy"
      group="Legal"
      title="Privacy Policy"
      lead="What this site saves, why we need it, and how you can wipe it anytime."
      toc={PRIVACY_SECTIONS.map((section) => ({ id: section.id, title: section.title }))}
    >
      {PRIVACY_SECTIONS.map((section) => (
        <section key={section.id} id={section.id} style={{ marginTop: 'var(--space-8)' }}>
          <h2 style={{ marginBottom: 'var(--space-3)' }}>{section.title}</h2>
          {section.paragraphs?.map((paragraph) => (
            <p key={paragraph} style={{ color: 'var(--color-muted)' }}>
              {paragraph}
            </p>
          ))}
        </section>
      ))}
    </DocsShell>
  )
}
