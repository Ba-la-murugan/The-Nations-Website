import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import {
  BarChart3,
  Bell,
  BookOpen,
  ClipboardList,
  Gauge,
  Hammer,
  LifeBuoy,
  Megaphone,
  Settings2,
  Shield,
  Swords,
  Users,
} from 'lucide-react'
import { useSession } from '../lib/session'

const LEVEL_RANK: Record<string, number> = {
  guest: 0,
  member: 1,
  'co-leader': 2,
  rep: 3,
  admin: 4,
  owner: 5,
}

type Item = { to: string; label: string; icon: typeof Gauge; needs?: number }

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
      { to: '/cwl', label: 'CWL board', icon: ClipboardList, needs: 1 },
      { to: '/cwl/which-clan', label: 'Which clan?', icon: Swords, needs: 1 },
      { to: '/bases', label: 'Base links', icon: BookOpen, needs: 1 },
      { to: '/app/cwl-team/bot', label: 'Bot page', icon: Settings2, needs: 4 },
      { to: '/app/cwl-team/which-clan', label: 'CWL rule', icon: Swords, needs: 4 },
      { to: '/app/cwl-team/results', label: 'Results', icon: BarChart3, needs: 4 },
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
    items: [{ to: '/app/reps/wars', label: 'Last 10 wars', icon: Swords, needs: 3 }],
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

export function AppLayout({ children }: { children: ReactNode }) {
  const { viewer } = useSession()
  const rank = LEVEL_RANK[viewer?.level ?? 'guest'] ?? 0
  const cwlTeam = viewer?.cwlTeam || viewer?.role === 'admin' || viewer?.role === 'owner'

  return (
    <div className="app-layout">
      <aside className="app-sidebar" aria-label="Your pages">
        {GROUPS.map((group) => {
          const items = group.items.filter((item) => {
            if (!item.needs) return true
            if (item.to.startsWith('/app/cwl-team')) return cwlTeam
            return rank >= item.needs
          })
          if (items.length === 0) return null

          return (
            <div key={group.title} className="app-sidebar__group">
              <div className="app-sidebar__title">{group.title}</div>
              <ul>
                {items.map((item) => {
                  const Icon = item.icon
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.to === '/app' || item.to === '/app/help'}
                        className="app-sidebar__link"
                      >
                        <Icon size={16} aria-hidden="true" />
                        {item.label}
                      </NavLink>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </aside>
      <div className="app-main">{children}</div>
    </div>
  )
}
