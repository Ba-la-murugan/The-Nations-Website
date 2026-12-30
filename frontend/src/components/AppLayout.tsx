import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  BarChart3,
  Bell,
  BookOpen,
  ClipboardList,
  Gauge,
  Hammer,
  LifeBuoy,
  Megaphone,
  PanelLeft,
  Scale,
  Settings2,
  Shield,
  Swords,
  Users,
} from 'lucide-react'
import { safeHttpsUrl } from '../lib/format'
import { useSession } from '../lib/session'
import { useApi } from '../lib/useApi'

const LEVEL_RANK: Record<string, number> = {
  guest: 0,
  member: 1,
  'co-leader': 2,
  rep: 3,
  admin: 4,
  owner: 5,
}

type Item = {
  to?: string
  label: string
  icon: typeof Gauge
  needs?: number
  cwlTeam?: boolean
  external?: string
  badgeKey?: 'unread'
}

const GROUPS: Array<{ title: string; items: Item[] }> = [
  {
    title: 'Your account',
    items: [
      { to: '/app', label: 'Dashboard', icon: Gauge },
      { to: '/app/profile', label: 'Profile', icon: Settings2 },
      { to: '/app/upgrades', label: 'Upgrades', icon: Hammer },
      { to: '/app/notifications', label: 'Notifications', icon: Bell, badgeKey: 'unread' },
      { to: '/app/help', label: 'Help Desk', icon: LifeBuoy },
    ],
  },
  {
    title: 'CWL & Bases',
    items: [
      { to: '/cwl', label: 'CWL board', icon: ClipboardList, needs: 1 },
      { to: '/cwl/which-clan', label: 'Which clan?', icon: Swords, needs: 1 },
      { to: '/bases', label: 'Base links', icon: BookOpen, needs: 1 },
      { to: '/app/cwl-team/bot', label: 'Bot settings', icon: Settings2, cwlTeam: true },
      { to: '/app/cwl-team/which-clan', label: 'CWL rule', icon: Swords, cwlTeam: true },
      { to: '/app/cwl-team/results', label: 'CWL results', icon: BarChart3, cwlTeam: true },
      { label: 'War weights', icon: Scale, cwlTeam: true, external: '/api/cwl-team/weights-link' },
    ],
  },
  {
    title: 'Leaders',
    items: [
      { to: '/app/leaders/announcements', label: 'Announcements', icon: Megaphone, needs: 2 },
      { to: '/app/leaders/players', label: 'Players', icon: Users, needs: 2 },
    ],
  },
  {
    title: 'Reps',
    items: [
      { to: '/app/reps/wars', label: 'Last 10 wars', icon: Swords, needs: 3 },
      { label: 'Clan Weights', icon: Scale, needs: 3, external: '/api/reps/clan-weights-link' },
    ],
  },
  {
    title: 'Admin',
    items: [
      { to: '/app/admin/users', label: 'Users', icon: Users, needs: 4 },
      { to: '/app/admin/roles', label: 'Roles', icon: Shield, needs: 4 },
      { to: '/app/admin/help', label: 'Help posts', icon: LifeBuoy, needs: 4 },
      { to: '/app/admin/record', label: 'Change record', icon: ClipboardList, needs: 4 },
      { to: '/app/admin/health', label: 'System health', icon: Gauge, needs: 4 },
    ],
  },
]

function ExternalItem({ item, collapsed }: { item: Item; collapsed: boolean }) {
  const { data } = useApi<{ url: string | null }>(item.external ?? null)
  const href = safeHttpsUrl(data?.url)
  if (!href) return null
  const Icon = item.icon

  return (
    <a
      className="workspace-nav-link"
      href={href}
      rel="noopener noreferrer"
      target="_blank"
      title={item.label}
    >
      <Icon size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
      {!collapsed ? <span>{item.label}</span> : null}
    </a>
  )
}

let savedSidebarScrollTop = 0
let savedSidebarCollapsed = false

export function AppLayout({ children }: { children: ReactNode }) {
  const { viewer } = useSession()
  const { pathname } = useLocation()
  const [collapsed, setCollapsed] = useState(savedSidebarCollapsed)
  const [mobileOpen, setMobileOpen] = useState(false)
  const sidebarRef = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const el = sidebarRef.current
    if (!el) return
    const prevBehavior = el.style.scrollBehavior
    el.style.scrollBehavior = 'auto'
    el.scrollTop = savedSidebarScrollTop
    el.style.scrollBehavior = prevBehavior
  }, [])

  function toggleCollapsed() {
    setCollapsed((value) => {
      savedSidebarCollapsed = !value
      return !value
    })
  }

  const rank = LEVEL_RANK[viewer?.level ?? 'guest'] ?? 0
  const cwlTeam = viewer?.cwlTeam || viewer?.role === 'admin' || viewer?.role === 'owner'
  const unread = viewer?.unreadNotifications ?? 0

  const visibleGroups = GROUPS.map((group) => ({
    title: group.title,
    items: group.items.filter((item) => {
      if (item.cwlTeam) return cwlTeam
      if (item.needs && rank < item.needs) return false
      return true
    }),
  })).filter((group) => group.items.length > 0)

  const currentLabel =
    GROUPS.flatMap((g) => g.items).find((i) => i.to && pathname === i.to)?.label ?? 'Workspace'

  const renderGroups = (isCollapsed: boolean) =>
    visibleGroups.map((group) => (
      <div key={group.title}>
        {!isCollapsed ? <div className="workspace-group-title">{group.title}</div> : null}
        <ul className="workspace-nav-list">
          {group.items.map((item) => (
            <li key={item.label}>
              {item.external ? (
                <ExternalItem item={item} collapsed={isCollapsed} />
              ) : (
                <NavLink
                  to={item.to ?? '/app'}
                  end={item.to === '/app' || item.to === '/app/help'}
                  className="workspace-nav-link"
                  title={item.label}
                  onClick={() => setMobileOpen(false)}
                >
                  <item.icon size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
                  {!isCollapsed ? <span>{item.label}</span> : null}
                  {!isCollapsed && item.badgeKey === 'unread' && unread > 0 ? (
                    <span
                      style={{
                        marginLeft: 'auto',
                        fontSize: 'var(--text-label)',
                        fontWeight: 600,
                        color: 'var(--color-accent-strong)',
                      }}
                    >
                      {unread > 99 ? '99+' : unread}
                    </span>
                  ) : null}
                </NavLink>
              )}
            </li>
          ))}
        </ul>
      </div>
    ))

  return (
    <>
      <div className="workspace-mobile-bar">
        <span>{currentLabel}</span>
        <button
          type="button"
          className="button button--small"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((value) => !value)}
        >
          {mobileOpen ? 'Close menu' : 'Menu'}
        </button>
      </div>
      {mobileOpen ? <div className="workspace-mobile-drawer">{renderGroups(false)}</div> : null}

      <div className={`workspace-frame${collapsed ? ' is-collapsed' : ''}`}>
        <aside
          ref={sidebarRef}
          className={`workspace-sidebar${collapsed ? ' is-collapsed' : ''}`}
          aria-label="Workspace navigation"
          onScroll={(event) => {
            savedSidebarScrollTop = event.currentTarget.scrollTop
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: collapsed ? 'center' : 'space-between',
              padding: collapsed ? 0 : '0 6px',
            }}
          >
            {!collapsed ? (
              <span style={{ fontSize: 'var(--text-label)', fontWeight: 600, color: 'var(--color-muted)' }}>
                Workspace
              </span>
            ) : null}
            <button
              type="button"
              className="icon-button"
              style={{ width: '28px', height: '28px' }}
              onClick={toggleCollapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              <PanelLeft size={15} aria-hidden="true" />
            </button>
          </div>
          {renderGroups(collapsed)}
        </aside>

        <div className="workspace-main">{children}</div>
      </div>
    </>
  )
}
