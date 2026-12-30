import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ChevronDown, PanelLeft, X } from 'lucide-react'
import { EmptyState, ErrorState, LoadingBlock } from '../components/ui'
import { DOCS } from '../content/site'
import { useSession } from '../lib/session'
import type { BotCommands } from '../lib/types'
import { useApi } from '../lib/useApi'

const GROUP_ORDER = ['Start Here', 'Clan War Leagues', 'Members', 'Legal'] as const

export type TocEntry = { id: string; title: string }

export function DocsShell({
  currentRoute,
  group,
  title,
  lead,
  toc,
  children,
}: {
  currentRoute: string
  group: string
  title: string
  lead: string
  toc: TocEntry[]
  children: ReactNode
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [groupFilter, setGroupFilter] = useState<string>('all')
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const [activeId, setActiveId] = useState(toc[0]?.id ?? '')
  const searchRef = useRef<HTMLInputElement>(null)
  const centerRef = useRef<HTMLDivElement>(null)

  const tocIds = toc.map((t) => t.id).join(',')

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    centerRef.current?.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
  }, [currentRoute])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCollapsed(false)
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const ids = tocIds ? tocIds.split(',') : []
    setActiveId(ids[0] ?? '')
    if (ids.length === 0 || typeof IntersectionObserver === 'undefined') return
    const nodes = ids.map((id) => document.getElementById(id)).filter((n): n is HTMLElement => n !== null)
    if (nodes.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]) setActiveId(visible[0].target.id)
      },
      { root: centerRef.current, rootMargin: '-12% 0px -65% 0px', threshold: [0, 1] },
    )
    for (const node of nodes) observer.observe(node)
    return () => observer.disconnect()
  }, [tocIds])

  const needle = query.trim().toLowerCase()
  const idx = DOCS.findIndex((item) => item.route === currentRoute)
  const previous = idx > 0 ? DOCS[idx - 1] : null
  const next = idx >= 0 && idx < DOCS.length - 1 ? DOCS[idx + 1] : null

  const sidebarContent = (
    <>
      <div className="row row--between" style={{ paddingBottom: '12px' }}>
        <span style={{ fontSize: 'var(--text-ui)', fontWeight: 600 }}>Rules &amp; Docs</span>
        <button
          type="button"
          className="icon-button"
          style={{ width: '30px', height: '30px' }}
          onClick={() => (mobileOpen ? setMobileOpen(false) : setCollapsed(true))}
          aria-label={mobileOpen ? 'Close menu' : 'Collapse sidebar'}
        >
          {mobileOpen ? <X size={15} aria-hidden="true" /> : <PanelLeft size={15} aria-hidden="true" />}
        </button>
      </div>

      <div style={{ position: 'relative', marginBottom: '10px' }}>
        <input
          ref={searchRef}
          type="search"
          className="input"
          style={{ paddingRight: '52px', fontSize: 'var(--text-small)', minHeight: '34px' }}
          placeholder="Filter pages..."
          aria-label="Filter rules pages"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <kbd
          style={{
            position: 'absolute',
            right: '8px',
            top: '50%',
            transform: 'translateY(-50%)',
            fontSize: 'var(--text-label)',
            pointerEvents: 'none',
          }}
        >
          Ctrl K
        </kbd>
      </div>

      <select
        className="select"
        style={{ marginBottom: '14px', fontSize: 'var(--text-small)', minHeight: '34px' }}
        aria-label="Filter by section"
        value={groupFilter}
        onChange={(event) => setGroupFilter(event.target.value)}
      >
        <option value="all">All Sections</option>
        {GROUP_ORDER.map((g) => (
          <option key={g} value={g}>
            {g}
          </option>
        ))}
      </select>

      <nav aria-label="Rules navigation" style={{ flex: 1, overflowY: 'auto' }}>
        {GROUP_ORDER.filter((g) => groupFilter === 'all' || groupFilter === g).map((groupName) => {
          const items = DOCS.filter(
            (item) =>
              item.group === groupName &&
              (!needle ||
                item.title.toLowerCase().includes(needle) ||
                item.summary.toLowerCase().includes(needle)),
          )
          if (items.length === 0) return null
          const isGroupCollapsed = !needle && collapsedGroups[groupName]

          return (
            <div key={groupName} style={{ marginBottom: '12px' }}>
              <button
                type="button"
                onClick={() =>
                  setCollapsedGroups((prev) => ({ ...prev, [groupName]: !prev[groupName] }))
                }
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 8px',
                  background: 'none',
                  border: 0,
                  color: 'var(--color-muted)',
                  fontSize: 'var(--text-label)',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <span>{groupName}</span>
                <ChevronDown
                  size={13}
                  aria-hidden="true"
                  style={{
                    transform: isGroupCollapsed ? 'rotate(-90deg)' : 'none',
                    transition: 'transform 150ms',
                  }}
                />
              </button>
              {!isGroupCollapsed ? (
                <ul className="workspace-nav-list" style={{ marginTop: '2px' }}>
                  {items.map((item) => (
                    <li key={item.route}>
                      <Link
                        to={item.route}
                        className="workspace-nav-link"
                        aria-current={item.route === currentRoute ? 'page' : undefined}
                        onClick={() => setMobileOpen(false)}
                      >
                        {item.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )
        })}
      </nav>
    </>
  )

  return (
    <>
      <div className="docs-mobile-bar">
        <span>
          {group} / <strong>{title}</strong>
        </span>
        <button
          type="button"
          className="button button--small"
          onClick={() => setMobileOpen((value) => !value)}
        >
          {mobileOpen ? 'Close' : 'Pages'}
        </button>
      </div>
      {mobileOpen ? <div className="docs-mobile-drawer">{sidebarContent}</div> : null}

      <div className={`docs-shell-v2${collapsed ? ' is-collapsed' : ''}`}>
        {collapsed ? (
          <aside className="docs-sidebar-v2 is-collapsed" aria-label="Rules navigation">
            <button
              type="button"
              className="icon-button"
              style={{ width: '32px', height: '32px' }}
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeft size={16} aria-hidden="true" />
            </button>
          </aside>
        ) : (
          <aside className="docs-sidebar-v2" aria-label="Rules navigation">
            {sidebarContent}
          </aside>
        )}

        <div ref={centerRef} className="docs-center-v2">
          <article className="docs-reading-v2">
            <div style={{ fontSize: 'var(--text-small)', color: 'var(--color-muted)', marginBottom: '12px' }}>
              The Nations / {group} / <span style={{ color: 'var(--color-text)' }}>{title}</span>
            </div>

            <header style={{ paddingBottom: '20px', borderBottom: '1px solid var(--color-border)' }}>
              <h1 style={{ marginBottom: '10px' }}>{title}</h1>
              <p className="lede" style={{ marginBottom: 0 }}>
                {lead}
              </p>
            </header>

            {children}

            <nav className="docs__pager" aria-label="Previous and next">
              {previous ? (
                <Link to={previous.route}>
                  <span>Previous</span>
                  <strong>
                    <ArrowLeft
                      size={14}
                      aria-hidden="true"
                      style={{ display: 'inline', verticalAlign: '-2px', marginRight: 'var(--space-1)' }}
                    />
                    {previous.title}
                  </strong>
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link to={next.route} style={{ textAlign: 'right' }}>
                  <span>Next</span>
                  <strong>
                    {next.title}
                    <ArrowRight
                      size={14}
                      aria-hidden="true"
                      style={{ display: 'inline', verticalAlign: '-2px', marginLeft: 'var(--space-1)' }}
                    />
                  </strong>
                </Link>
              ) : (
                <span />
              )}
            </nav>
          </article>
        </div>

        <aside className="docs-toc-v2" aria-label="On this page">
          <div style={{ fontSize: 'var(--text-small)', fontWeight: 600, color: 'var(--color-muted)' }}>
            On this page
          </div>
          <ul className="docs-toc-v2__list">
            {toc.map((entry) => (
              <li key={entry.id}>
                <a
                  href={`#${entry.id}`}
                  className={`docs-toc-v2__link${activeId === entry.id ? ' is-active' : ''}`}
                >
                  {entry.title}
                </a>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </>
  )
}

export function DocsHomePage() {
  const featuredRoutes = ['/family-rules', '/rules/how-to-join', '/rules/cwl-rules', '/rules/faq']
  const featured = featuredRoutes
    .map((route) => DOCS.find((item) => item.route === route))
    .filter((item): item is (typeof DOCS)[number] => Boolean(item))

  return (
    <DocsShell
      currentRoute="/rules"
      group="Start Here"
      title="Rules Overview"
      lead="Everything you need to know to settle in, farm smooth FWA wars, and crush monthly CWL with The Nations."
      toc={[
        { id: 'start', title: 'New Here?' },
        { id: 'guides', title: 'Main Guides' },
        { id: 'standards', title: 'The Quick Version' },
        { id: 'more', title: 'More Pages' },
      ]}
    >
      <section id="start" style={{ marginTop: 'var(--space-8)' }}>
        <h2 style={{ marginBottom: 'var(--space-3)' }}>New Here?</h2>
        <p style={{ color: 'var(--color-muted)' }}>
          Welcome to The Nations. Give the Family Rules a quick read, pick any home clan with an
          open spot, and hop into our shared BAND group. Once you are in a clan, sign in with
          Google, BAND, or Discord and link your Clash tag to use the CWL board, FWA base links,
          and Help Desk.
        </p>
        <ol>
          <li>
            Read the <Link to="/family-rules">Family Rules</Link> so you know how all six clans run.
          </li>
          <li>
            Pick a clan with an open spot on <Link to="/clans">Home Clans</Link> and send a join
            request in-game.
          </li>
          <li>
            Grab an FWA war base from <Link to="/about-fwa">About FWA</Link> and set it before your
            first war starts.
          </li>
        </ol>
      </section>

      <section id="guides" style={{ marginTop: 'var(--space-8)' }}>
        <h2 style={{ marginBottom: 'var(--space-3)' }}>Main Guides</h2>
        <div className="hairline-list">
          {featured.map((item) => (
            <Link key={item.route} to={item.route} className="hairline-row-link">
              <div>
                <div style={{ fontSize: 'var(--text-body)', fontWeight: 600, color: 'var(--color-text)' }}>
                  {item.title}
                </div>
                <p style={{ margin: '2px 0 0', fontSize: 'var(--text-ui)', color: 'var(--color-muted)' }}>
                  {item.summary}
                </p>
              </div>
              <span style={{ color: 'var(--color-accent-strong)', fontSize: 'var(--text-ui)', fontWeight: 600, flexShrink: 0 }}>
                Read →
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section id="standards" style={{ marginTop: 'var(--space-8)' }}>
        <h2 style={{ marginBottom: 'var(--space-3)' }}>The Quick Version</h2>
        <div style={{ overflowX: 'auto', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--text-ui)' }}>
            <thead>
              <tr style={{ background: 'var(--color-page-2)', borderBottom: '1px solid var(--color-border)' }}>
                <th style={{ textAlign: 'left', padding: '10px 14px', color: 'var(--color-muted)', fontSize: 'var(--text-small)' }}>Part of the Game</th>
                <th style={{ textAlign: 'left', padding: '10px 14px', color: 'var(--color-muted)', fontSize: 'var(--text-small)' }}>How We Do It</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <td style={{ padding: '12px 14px', fontWeight: 600 }}>FWA Wars</td>
                <td style={{ padding: '12px 14px', color: 'var(--color-muted)' }}>
                  Keep your war badge green, rock an approved FWA base, and check clan mail for win or loss calls.
                </td>
              </tr>
              <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <td style={{ padding: '12px 14px', fontWeight: 600 }}>Monthly CWL</td>
                <td style={{ padding: '12px 14px', color: 'var(--color-muted)' }}>
                  We spin CWL in separate throwaway clans so you can grab CWL medals and FWA war loot at the same time.
                </td>
              </tr>
              <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <td style={{ padding: '12px 14px', fontWeight: 600 }}>Clan Games &amp; Raids</td>
                <td style={{ padding: '12px 14px', color: 'var(--color-muted)' }}>
                  Pitch in every month and weekend so all six clans max Clan Games and stack raid medals.
                </td>
              </tr>
              <tr>
                <td style={{ padding: '12px 14px', fontWeight: 600 }}>Real Life</td>
                <td style={{ padding: '12px 14px', color: 'var(--color-muted)' }}>
                  Real life always comes first. Just drop a quick note in BAND if you are going to be busy.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section id="more" style={{ marginTop: 'var(--space-8)' }}>
        <h2 style={{ marginBottom: 'var(--space-3)' }}>More Pages</h2>
        <div className="hairline-list">
          <Link to="/rules/monthly-cwl-schedule" className="hairline-row-link">
            <div>
              <div style={{ fontSize: 'var(--text-body)', fontWeight: 600, color: 'var(--color-text)' }}>
                Monthly CWL Schedule
              </div>
              <p style={{ margin: '2px 0 0', fontSize: 'var(--text-ui)', color: 'var(--color-muted)' }}>
                How each monthly CWL week runs from signups to medals.
              </p>
            </div>
            <span style={{ color: 'var(--color-accent-strong)', fontSize: 'var(--text-ui)', fontWeight: 600 }}>Open →</span>
          </Link>
          <Link to="/rules/bot-commands" className="hairline-row-link">
            <div>
              <div style={{ fontSize: 'var(--text-body)', fontWeight: 600, color: 'var(--color-text)' }}>
                Bot Commands
              </div>
              <p style={{ margin: '2px 0 0', fontSize: 'var(--text-ui)', color: 'var(--color-muted)' }}>
                Handy commands you can use with The Nations bot (sign in to view).
              </p>
            </div>
            <span style={{ color: 'var(--color-accent-strong)', fontSize: 'var(--text-ui)', fontWeight: 600 }}>Open →</span>
          </Link>
        </div>
      </section>
    </DocsShell>
  )
}

function LiveBotCommandsSection() {
  const { data, loading, error, reload } = useApi<BotCommands>('/api/members/commands')

  return (
    <section id="live-commands" style={{ marginTop: 'var(--space-8)' }}>
      <h2 style={{ marginBottom: 'var(--space-3)' }}>Live Bot Commands</h2>
      {loading && !data ? <LoadingBlock label="Loading bot commands" rows={3} /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data ? (
        <div className="stack">
          {data.help ? (
            <div className="card">
              <strong className="tag">!help</strong>
              <p className="card-text" style={{ whiteSpace: 'pre-wrap', marginTop: '8px' }}>
                {data.help}
              </p>
            </div>
          ) : null}
          {data.commands.length === 0 ? (
            <p style={{ color: 'var(--color-muted)' }}>No custom text commands are saved right now.</p>
          ) : (
            <div className="hairline-list">
              {data.commands.map((command) => (
                <div key={command.name} className="hairline-row">
                  <strong className="tag">!{command.name}</strong>
                  <p style={{ margin: '4px 0 0', color: 'var(--color-muted)', whiteSpace: 'pre-wrap' }}>
                    {command.reply}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </section>
  )
}

export function DocPage() {
  const { slug = '' } = useParams()
  const page = DOCS.find((item) => item.slug === slug)
  const { viewer, loading } = useSession()

  if (!page) {
    return (
      <div className="page">
        <EmptyState title="That rules page does not exist.">
          <Link to="/rules">Back to Rules Overview</Link>
        </EmptyState>
      </div>
    )
  }

  if (page.membersOnly && loading) {
    return (
      <DocsShell
        currentRoute={page.route}
        group={page.group}
        title={page.title}
        lead={page.summary}
        toc={[]}
      >
        <div style={{ marginTop: '24px' }}>
          <LoadingBlock label="Checking member access" rows={3} />
        </div>
      </DocsShell>
    )
  }

  if (page.membersOnly && (!viewer?.loggedIn || viewer.level === 'guest')) {
    return (
      <DocsShell
        currentRoute={page.route}
        group={page.group}
        title={page.title}
        lead={page.summary}
        toc={[{ id: 'gate', title: 'Members Only' }]}
      >
        <section id="gate" style={{ marginTop: '24px' }}>
          <div className="card">
            <h2 style={{ marginBottom: '8px' }}>
              This page is for members of The Nations.
            </h2>
            <p className="card-text">
              Join one of our home clans, sign in with Google, BAND, Discord, or a passkey, and link
              your Clash tag to see the live bot commands.
            </p>
            <div className="row" style={{ marginTop: 'var(--space-4)' }}>
              <Link className="button button--small" to="/clans">
                Our clans
              </Link>
              <Link className="button button--primary button--small" to="/login">
                Log in
              </Link>
              <Link className="button button--small" to="/app/profile">
                Link an account
              </Link>
            </div>
          </div>
        </section>
      </DocsShell>
    )
  }

  return (
    <DocsShell
      currentRoute={page.route}
      group={page.group}
      title={page.title}
      lead={page.summary}
      toc={[
        ...page.sections.map((section) => ({ id: section.id, title: section.title })),
        ...(page.slug === 'bot-commands' ? [{ id: 'live-commands', title: 'Live Bot Commands' }] : []),
      ]}
    >
      {page.sections.map((section) => (
        <section key={section.id} id={section.id} style={{ marginTop: 'var(--space-8)' }}>
          <h2 style={{ marginBottom: 'var(--space-3)' }}>{section.title}</h2>
          {section.paragraphs?.map((paragraph) => (
            <p key={paragraph} style={{ color: 'var(--color-muted)' }}>
              {paragraph}
            </p>
          ))}
          {section.bullets ? (
            <ul style={{ color: 'var(--color-muted)' }}>
              {section.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          ) : null}
          {section.steps ? (
            <ol style={{ color: 'var(--color-muted)' }}>
              {section.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          ) : null}
        </section>
      ))}
      {page.slug === 'bot-commands' ? <LiveBotCommandsSection /> : null}
    </DocsShell>
  )
}
