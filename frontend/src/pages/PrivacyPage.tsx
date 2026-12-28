import { PRIVACY_SECTIONS } from '../content/site'
import { DocsShell } from './DocsPage'

export function PrivacyPage() {
  return (
    <DocsShell
      currentRoute="/privacy"
      group="Legal"
      title="Privacy Policy"
      lead="What the site keeps, why, and how to remove it."
      toc={PRIVACY_SECTIONS.map((section) => ({ id: section.id, title: section.title }))}
    >
      {PRIVACY_SECTIONS.map((section) => (
        <section key={section.id} id={section.id} style={{ marginTop: '28px' }}>
          <h2 style={{ fontSize: '1.25rem', marginBottom: '10px' }}>{section.title}</h2>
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
