import { TERMS_SECTIONS } from '../content/site'
import { DocsShell } from './DocsPage'

export function TermsPage() {
  return (
    <DocsShell
      currentRoute="/terms-of-use"
      group="Legal"
      title="Terms of Use"
      lead="The short, plain-English rules for using The Nations site."
      toc={TERMS_SECTIONS.map((section) => ({ id: section.id, title: section.title }))}
    >
      {TERMS_SECTIONS.map((section) => (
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
