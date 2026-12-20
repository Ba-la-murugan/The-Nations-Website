import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Bell,
  BookOpen,
  ClipboardList,
  Gauge,
  Hammer,
  LifeBuoy,
  Megaphone,
  Scale,
  Settings2,
  Shield,
  Swords,
  Users,
} from 'lucide-react'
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
  members?: boolean
  cwlTeam?: boolean
  external?: string
}

const GROUPS: Array<{ title: string; items: Item[] }> = [
  {
    title: 'Your account',
    items: [
      { to: '/app', label: 'Dashboard', icon: Gauge },
      { to: '/app/profile', label: 'Profile', icon: Settings2 },
      { to: '/app/upgrades', label: 'Upgrades', icon: Hammer },
      { to: '/app/notifications', label: 'Notifications', icon: Bell },
      { to: '/app/help', label: 'Help Desk', icon: LifeBuoy },
    ],
  },
  {
    title: 'CWL',
    items: [
      { to: '/cwl', label: 'CWL board', icon: ClipboardList, needs: 1, members: true },
      { to: '/cwl/which-clan', label: 'Which clan?', icon: Swords, needs: 1, members: true },
      { to: '/bases', label: 'Base links', icon: BookOpen, needs: 1, members: true },
      { to: '/app/cwl-team/bot', label: 'Bot page', icon: Settings2, cwlTeam: true },
      { to: '/app/cwl-team/which-clan', label: 'CWL rule', icon: Swords, cwlTeam: true },
      { to: '/app/cwl-team/results', label: 'Results', icon: BarChart3, cwlTeam: true },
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
      { to: '/app/admin/health', label: 'Health', icon: Gauge, needs: 4 },
    ],
  },
]

function ExternalItem({ item }: { item: Item }) {
  const { data } = useApi<{ url: string | null }>(item.external ?? null)
  if (!data?.url) return null
  const Icon = item.icon

  return (
    <a className="app-sidebar__link" href={data.url} rel="noopener noreferrer" target="_blank">
      <Icon size={16} aria-hidden="true" />
      {item.label}
    </a>
  )
}

export function AppLayout({ children }: { children: ReactNode }) {
  const { viewer } = useSession()
  const [navOpen, setNavOpen] = useState(false)

  useEffect(() => {
    const query = window.matchMedia('(min-width: 901px)')
    const apply = () => setNavOpen(query.matches)
    apply()
    query.addEventListener('change', apply)
    return () => query.removeEventListener('change', apply)
  }, [])
  const rank = LEVEL_RANK[viewer?.level ?? 'guest'] ?? 0
  const cwlTeam = viewer?.cwlTeam || viewer?.role === 'admin' || viewer?.role === 'owner'

  return (
    <div className="app-layout">
      <aside className="app-sidebar" aria-label="Your pages">
        <button
          type="button"
          className="app-sidebar__toggle"
          onClick={() => setNavOpen((value) => !value)}
          aria-expanded={navOpen}
          aria-controls="app-sidebar-body"
        >
          Your pages
          {navOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
        </button>
        <div id="app-sidebar-body" className={`app-sidebar__body${navOpen ? ' is-open' : ''}`}>
        {GROUPS.map((group) => {
          const items = group.items.filter((item) => {
            if (item.cwlTeam) return cwlTeam
            if (item.needs && rank < item.needs) return false
            return true
          })
          if (items.length === 0) return null

          return (
            <div key={group.title} className="app-sidebar__group">
              <div className="app-sidebar__title">{group.title}</div>
              <ul>
                {items.map((item) => (
                  <li key={item.label}>
                    {item.external ? (
                      <ExternalItem item={item} />
                    ) : (
                      <NavLink
                        to={item.to ?? '/app'}
                        end={item.to === '/app' || item.to === '/app/help'}
                        className="app-sidebar__link"
                      >
                        <item.icon size={16} aria-hidden="true" />
                        {item.label}
                        {item.members ? <span className="status-text">Members</span> : null}
                      </NavLink>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
        </div>
      </aside>
      <div className="app-main">{children}</div>
    </div>
  )
}
