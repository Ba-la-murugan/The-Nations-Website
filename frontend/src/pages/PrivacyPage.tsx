import { ShieldCheck } from 'lucide-react'
import { PageHeader, Pill } from '../components/ui'
import { PRIVACY_SECTIONS } from '../content/site'

export function PrivacyPage() {
  return (
    <div className="page" style={{ maxWidth: '48rem' }}>
      <PageHeader eyebrow="Privacy" title="Privacy" lede="What the site keeps, why, and how to remove it.">
        <Pill tone="accent">
          <ShieldCheck size={13} aria-hidden="true" />
          Draft: to be checked before the site goes public
        </Pill>
      </PageHeader>

      <div className="prose">
        {PRIVACY_SECTIONS.map((section) => (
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
