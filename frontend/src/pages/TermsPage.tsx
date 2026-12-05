import { FileCheck2 } from 'lucide-react'
import { PageHeader, Pill } from '../components/ui'
import { TERMS_SECTIONS } from '../content/site'

export function TermsPage() {
  return (
    <div className="page" style={{ maxWidth: '48rem' }}>
      <PageHeader eyebrow="Legal" title="Terms of use" lede="The rules for using this site, in plain words.">
        <Pill tone="accent">
          <FileCheck2 size={13} aria-hidden="true" />
          Draft: to be checked before the site goes public
        </Pill>
      </PageHeader>

      <div className="prose">
        {TERMS_SECTIONS.map((section) => (
          <section key={section.id} id={section.id}>
            <h2>{section.title}</h2>
            {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            {section.bullets ? <ul>{section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul> : null}
          </section>
        ))}
        <p className="hint">Last draft: 6 December 2026. The owner reviews this before release.</p>
      </div>
    </div>
  )
}
