import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BookOpen, Menu, X } from 'lucide-react'
import { EmptyState, PageHeader } from '../components/ui'
import { DOCS } from '../content/site'
import { useSession } from '../lib/session'

const GROUPS: Array<{ name: string; pages: typeof DOCS }> = [
  { name: 'Start here', pages: DOCS.filter((page) => page.group === 'Start here') },
  { name: 'CWL', pages: DOCS.filter((page) => page.group === 'CWL') },
  { name: 'Members', pages: DOCS.filter((page) => page.group === 'Members') },
]

function docsPath(slug: string): string {
  return slug ? `/docs/${slug}` : '/docs'
}

function DocsMenu({ currentSlug, onNavigate }: { currentSlug: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Docs pages">
      {GROUPS.map((group) => (
        <div key={group.name}>
          <div className="docs__group">{group.name}</div>
          <ul className="docs__items">
            {group.pages.map((page) => (
              <li key={page.slug || 'home'}>
                <Link
                  to={docsPath(page.slug)}
                  className="docs__item"
                  aria-current={page.slug === currentSlug ? 'page' : undefined}
                  onClick={onNavigate}
                >
                  {page.title}
                  {page.membersOnly ? <span className="pill" style={{ marginLeft: 'var(--space-2)' }}>Members</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

export function DocsHomePage() {
  return (
    <div className="page">
      <PageHeader
        eyebrow="Guides"
        title="Docs"
        lede="How The Nations runs, in plain words. Start with how to join, then read the CWL rules."
      />
      <div className="grid grid--2">
        {DOCS.filter((page) => page.slug).map((page) => (
          <Link key={page.slug} to={docsPath(page.slug)} className="card card--interactive">
            <h2 className="card-title">
              <BookOpen size={18} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
              {page.title}
            </h2>
            <p className="card-text">{page.summary}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}

export function DocPage() {
  const { slug = '' } = useParams()
  const page = DOCS.find((item) => item.slug === slug)
  const [menuOpen, setMenuOpen] = useState(false)
  const { viewer } = useSession()

  if (!page) {
    return (
      <div className="page">
        <EmptyState title="That docs page does not exist.">
          <Link to="/docs">Back to the docs home</Link>
        </EmptyState>
      </div>
    )
  }

  if (page.membersOnly && !viewer?.loggedIn) {
    return (
      <div className="page">
        <div className="card">
          <h1>This page is for members of The Nations.</h1>
          <p className="lede">
            Join one of our clans, log in, and link your Clash account to open the members&apos;
            pages.
          </p>
          <div className="row">
            <Link to="/clans" className="button">Our clans</Link>
            <Link to="/login" className="button button--primary">Log in</Link>
            <Link to="/app/profile" className="button">Link an account</Link>
          </div>
        </div>
      </div>
    )
  }

  const index = DOCS.findIndex((item) => item.slug === slug)
  const previous = index > 0 ? DOCS[index - 1] : null
  const next = index >= 0 && index < DOCS.length - 1 ? DOCS[index + 1] : null

  return (
    <div className="docs">
      <div className={`docs__menu${menuOpen ? ' is-open' : ''}`} id="docs-menu">
        <div className="row row--between" style={{ marginBottom: 'var(--space-4)' }}>
          <span className="docs__group" style={{ margin: 0 }}>Docs</span>
          <button type="button" className="icon-button docs__menu-close" onClick={() => setMenuOpen(false)} aria-label="Close the menu">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <DocsMenu currentSlug={slug} onNavigate={() => setMenuOpen(false)} />
      </div>

      <div className="docs__reading">
        <div className="docs__subbar">
          <button type="button" className="button button--ghost button--small" onClick={() => setMenuOpen(true)} aria-controls="docs-menu" aria-expanded={menuOpen}>
            <Menu size={15} aria-hidden="true" />
            Menu
          </button>
          <a href="#docs-top" className="button button--ghost button--small">Return to top</a>
        </div>

        <div id="docs-top" className="stack" style={{ gap: 'var(--space-2)' }}>
          <span className="eyebrow">{page.group}</span>
          <h1>{page.title}</h1>
          <p className="lede">{page.summary}</p>
        </div>

        {page.sections.map((section, sectionIndex) => (
          <section key={section.id} id={section.id} style={{ marginTop: sectionIndex === 0 ? 'var(--space-8)' : undefined }}>
            <h2>{section.title}</h2>
            {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            {section.bullets ? (
              <ul>
                {section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
              </ul>
            ) : null}
            {section.steps ? (
              <ol>
                {section.steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
            ) : null}
          </section>
        ))}

        <nav className="row row--between" aria-label="Previous and next" style={{ marginTop: 'var(--space-12)', borderTop: '1px solid var(--color-border)', paddingTop: 'var(--space-4)' }}>
          {previous ? (
            <Link to={docsPath(previous.slug)} className="button button--ghost button--small">
              <ArrowLeft size={15} aria-hidden="true" />
              {previous.title}
            </Link>
          ) : <span />}
          {next ? (
            <Link to={docsPath(next.slug)} className="button button--ghost button--small">
              {next.title}
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          ) : <span />}
        </nav>
      </div>

      <aside className="docs__on-page" aria-label="On this page">
        <div className="docs__group" style={{ marginBottom: 'var(--space-2)' }}>On this page</div>
        <ul>
          {page.sections.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`}>{section.title}</a>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
