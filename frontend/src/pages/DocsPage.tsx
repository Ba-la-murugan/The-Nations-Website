import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BookOpen, Menu, X } from 'lucide-react'
import { EmptyState } from '../components/ui'
import { DOCS } from '../content/site'
import { useSession } from '../lib/session'

const GROUPS: Array<{ name: string; pages: typeof DOCS }> = [
  { name: 'Start here', pages: DOCS.filter((page) => page.group === 'Start here') },
  { name: 'CWL', pages: DOCS.filter((page) => page.group === 'CWL') },
  { name: 'Members', pages: DOCS.filter((page) => page.group === 'Members') },
]

function docsPath(slug: string): string {
  return slug ? `/rules/${slug}` : '/rules'
}

function DocsMenu({ currentSlug, onNavigate }: { currentSlug: string; onNavigate?: () => void }) {
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const groups = GROUPS.map((group) => ({
    ...group,
    pages: group.pages.filter(
      (page) =>
        !needle ||
        page.title.toLowerCase().includes(needle) ||
        page.summary.toLowerCase().includes(needle),
    ),
  })).filter((group) => group.pages.length > 0)

  return (
    <nav aria-label="Rules pages">
      <input
        type="search"
        className="docs__search"
        placeholder="Search the rules"
        aria-label="Search the rules"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {groups.length === 0 ? <p className="hint">No page matches.</p> : null}
      {groups.map((group) => (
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
                  {page.membersOnly ? <span className="status-text" style={{ marginLeft: 'var(--space-2)' }}>Members</span> : null}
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
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="docs">
      <div className={`docs__menu${menuOpen ? ' is-open' : ''}`} id="docs-menu">
        <div className="row row--between" style={{ marginBottom: 'var(--space-4)' }}>
          <span className="docs__group" style={{ margin: 0 }}>Rules</span>
          <button type="button" className="icon-button docs__menu-close" onClick={() => setMenuOpen(false)} aria-label="Close the menu">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <DocsMenu currentSlug="" onNavigate={() => setMenuOpen(false)} />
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
          <h1>Rules</h1>
          <p className="lede">How The Nations runs, in plain words. Start with how to join, then read the CWL rules.</p>
        </div>

        <div className="grid grid--2" style={{ marginTop: 'var(--space-8)' }}>
          {DOCS.filter((page) => page.slug).map((page) => (
            <Link key={page.slug} to={docsPath(page.slug)} className="card card--interactive">
              <h2 className="card-title">
                <BookOpen size={18} aria-hidden="true" style={{ color: 'var(--color-accent-strong)' }} />
                {page.title}
              </h2>
              <p className="card-text">{page.summary}</p>
            </Link>
          ))}
        </div>
      </div>

      <div className="docs__on-page" aria-hidden="true" />
    </div>
  )
}

export function DocPage() {
  const { slug = '' } = useParams()
  const page = DOCS.find((item) => item.slug === slug)
  const [menuOpen, setMenuOpen] = useState(false)
  const [active, setActive] = useState('')
  const { viewer } = useSession()
  const sectionIds = (page?.sections ?? []).map((section) => section.id).join(',')

  useEffect(() => {
    const ids = sectionIds ? sectionIds.split(',') : []
    setActive(ids[0] ?? '')
    if (ids.length === 0 || typeof IntersectionObserver === 'undefined') return

    const nodes = ids
      .map((id) => document.getElementById(id))
      .filter((node): node is HTMLElement => node !== null)
    if (nodes.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]) setActive(visible[0].target.id)
      },
      { rootMargin: '-20% 0px -65% 0px', threshold: [0, 1] },
    )

    for (const node of nodes) observer.observe(node)
    return () => observer.disconnect()
  }, [sectionIds])

  if (!page) {
    return (
      <div className="page">
        <EmptyState title="That rules page does not exist.">
          <Link to="/rules">Back to the rules home</Link>
        </EmptyState>
      </div>
    )
  }

  if (page.membersOnly && (!viewer?.loggedIn || viewer.level === 'guest')) {
    return (
      <div className="docs">
        <div className={`docs__menu${menuOpen ? ' is-open' : ''}`} id="docs-menu">
          <div className="row row--between" style={{ marginBottom: 'var(--space-4)' }}>
            <span className="docs__group" style={{ margin: 0 }}>Rules</span>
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
            <h1>{page.title}</h1>
            <p className="lede">{page.summary}</p>
          </div>

          <div style={{ marginTop: 'var(--space-8)' }}>
            <h2>This page is for members of The Nations.</h2>
            <p>Join one of our clans, log in, and link your Clash account.</p>
            <div className="row" style={{ marginTop: 'var(--space-4)' }}>
              <Link className="button" to="/clans">Our clans</Link>
              <Link className="button" to="/login">Log in</Link>
              <Link className="button" to="/app/profile">Link an account</Link>
            </div>
          </div>
        </div>

        <aside className="docs__on-page" aria-label="On this page">
          <div className="docs__on-page-title">On this page</div>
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

  const index = DOCS.findIndex((item) => item.slug === slug)
  const previous = index > 0 ? DOCS[index - 1] : null
  const next = index >= 0 && index < DOCS.length - 1 ? DOCS[index + 1] : null

  return (
    <div className="docs">
      <div className={`docs__menu${menuOpen ? ' is-open' : ''}`} id="docs-menu">
        <div className="row row--between" style={{ marginBottom: 'var(--space-4)' }}>
          <span className="docs__group" style={{ margin: 0 }}>Rules</span>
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
          <h1>{page.title}</h1>
          <p className="lede">{page.summary}</p>
        </div>

        {page.sections.map((section) => (
          <section key={section.id} id={section.id}>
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

        <nav className="docs__pager" aria-label="Previous and next">
          {previous ? (
            <Link to={docsPath(previous.slug)}>
              <span>Previous</span>
              <strong>
                <ArrowLeft size={14} aria-hidden="true" style={{ display: 'inline', verticalAlign: '-2px', marginRight: 'var(--space-1)' }} />
                {previous.title}
              </strong>
            </Link>
          ) : <span />}
          {next ? (
            <Link to={docsPath(next.slug)} style={{ textAlign: 'right' }}>
              <span>Next</span>
              <strong>
                {next.title}
                <ArrowRight size={14} aria-hidden="true" style={{ display: 'inline', verticalAlign: '-2px', marginLeft: 'var(--space-1)' }} />
              </strong>
            </Link>
          ) : <span />}
        </nav>
      </div>

      <aside className="docs__on-page" aria-label="On this page">
        <div className="docs__on-page-title">On this page</div>
        <ul>
          {page.sections.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} aria-current={active === section.id ? 'true' : undefined}>
                {section.title}
              </a>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
