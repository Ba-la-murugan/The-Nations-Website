// The one access table (S1, S19). Every address under /api/ declares its level
// here; a route that is not in this table does not load.
//
// S19: public, logged-in (Guest and above), member, leader, rep, cwl-team, admin.

export type Level = 'public' | 'logged-in' | 'member' | 'leader' | 'rep' | 'cwl-team' | 'admin'

export type ViewerLevel = 'guest' | 'member' | 'co-leader' | 'rep' | 'admin' | 'owner'

export type Viewer = {
  personId: string
  level: ViewerLevel
  role: 'none' | 'rep' | 'admin' | 'owner'
  cwlTeam: boolean
  displayName: string | null
  pictureUrl: string | null
  discordTwoFactor: boolean
  recentLogin: boolean
}

export const ACCESS = {
  'GET /api/live': 'public',
  'GET /api/health': 'public',
  'GET /api/me': 'public',
  'GET /api/public/overview': 'public',
  'GET /api/public/clans': 'public',
  'GET /api/public/pulse': 'public',

  'GET /api/members/board': 'member',
  'GET /api/members/bases': 'member',
  'GET /api/members/which-clan': 'member',
  'GET /api/members/commands': 'member',

  'GET /api/auth/:provider/start': 'public',
  'POST /api/auth/:provider/start': 'public',
  'GET /api/auth/:provider/callback': 'public',
  'POST /api/auth/passkey/start': 'public',
  'POST /api/auth/passkey/finish': 'public',
  'POST /api/auth/logout': 'public',
  'POST /api/auth/logout-everywhere': 'logged-in',

  'GET /api/me/logins': 'logged-in',
  'DELETE /api/me/logins/:provider': 'logged-in',
  'GET /api/me/passkeys': 'logged-in',
  'POST /api/me/passkeys/register/start': 'logged-in',
  'POST /api/me/passkeys/register/finish': 'logged-in',
  'DELETE /api/me/passkeys/:id': 'logged-in',
  'GET /api/me/accounts': 'logged-in',
  'POST /api/me/accounts': 'logged-in',
  'DELETE /api/me/accounts/:tag': 'logged-in',
  'PUT /api/me/accounts/:tag/primary': 'logged-in',
  'DELETE /api/me': 'logged-in',
  'GET /api/me/villages': 'logged-in',
  'POST /api/me/villages': 'logged-in',
  'DELETE /api/me/villages/:id': 'logged-in',
  'PUT /api/me/villages/:id/items/:item/:copy': 'logged-in',
  'GET /api/me/villages/:id/plan': 'logged-in',
  'PUT /api/me/villages/:id/plan': 'logged-in',

  'GET /api/notifications': 'logged-in',
  'POST /api/notifications/read': 'logged-in',
  'GET /api/notifications/settings': 'logged-in',
  'PUT /api/notifications/settings': 'logged-in',
  'GET /api/push/key': 'logged-in',
  'POST /api/push/subscriptions': 'logged-in',
  'DELETE /api/push/subscriptions': 'logged-in',

  'POST /api/leaders/announcements': 'leader',
  'PUT /api/leaders/announcements/:id': 'leader',
  'DELETE /api/leaders/announcements/:id': 'leader',
  'GET /api/leaders/players': 'leader',
  'POST /api/leaders/rosters/:clan/lock': 'leader',
  'POST /api/leaders/rosters/lock-all': 'leader',
  'PUT /api/leaders/players/:clan/:player/:kind': 'leader',
  'DELETE /api/leaders/players/:clan/:player/:kind': 'leader',

  'GET /api/reps/clan-weights-link': 'rep',
  'GET /api/reps/wars': 'rep',

  'GET /api/help/posts': 'logged-in',
  'POST /api/help/posts': 'logged-in',
  'GET /api/help/posts/:number': 'logged-in',
  'PUT /api/help/posts/:number': 'logged-in',
  'POST /api/help/posts/:number/comments': 'logged-in',
  'PUT /api/help/comments/:id': 'logged-in',

  'GET /api/cwl-team/results': 'cwl-team',
  'GET /api/cwl-team/bot': 'cwl-team',
  'PUT /api/cwl-team/bot/texts/:name': 'cwl-team',
  'DELETE /api/cwl-team/bot/texts/:name': 'cwl-team',
  'PUT /api/cwl-team/bot/links/:level': 'cwl-team',
  'DELETE /api/cwl-team/bot/links/:level': 'cwl-team',
  'POST /api/cwl-team/bot/commands': 'cwl-team',
  'PUT /api/cwl-team/bot/commands/:name': 'cwl-team',
  'DELETE /api/cwl-team/bot/commands/:name': 'cwl-team',
  'GET /api/cwl-team/weights-link': 'cwl-team',
  'GET /api/cwl-team/which-clan': 'cwl-team',
  'PUT /api/cwl-team/which-clan': 'cwl-team',

  'GET /api/admin/users': 'admin',
  'GET /api/admin/roles': 'admin',
  'PUT /api/admin/roles/:id': 'admin',
  'PUT /api/admin/roles/:id/cwl-team': 'admin',
  'POST /api/admin/users/:id/end-sessions': 'admin',
  'POST /api/admin/users/:id/end-access': 'admin',
  'GET /api/admin/help/posts': 'admin',
  'POST /api/admin/help/posts/:number/close': 'admin',
  'POST /api/admin/help/posts/:number/reopen': 'admin',
  'DELETE /api/admin/help/posts/:number': 'admin',
  'DELETE /api/admin/help/comments/:id': 'admin',
  'GET /api/admin/record': 'admin',
  'GET /api/admin/health': 'admin',
} as const satisfies Record<string, Level>

export type Address = keyof typeof ACCESS

const RANK: Record<ViewerLevel, number> = {
  guest: 0,
  member: 1,
  'co-leader': 2,
  rep: 3,
  admin: 4,
  owner: 5,
}

const NEEDED: Record<Exclude<Level, 'public'>, number> = {
  'logged-in': 0,
  member: 1,
  leader: 2,
  rep: 3,
  'cwl-team': 1,
  admin: 4,
}

// One access function for every check (S8). The viewer is read from the site's
// database on every request; nothing the browser sends sets a level.
export function allows(needed: Level, viewer: Viewer | null): boolean {
  if (needed === 'public') return true
  if (!viewer) return false
  if (needed === 'admin') return viewer.level === 'admin' || viewer.level === 'owner'
  if (needed === 'cwl-team') {
    if (viewer.level === 'admin' || viewer.level === 'owner') return true
    return viewer.cwlTeam && RANK[viewer.level] >= RANK.member
  }

  return RANK[viewer.level] >= NEEDED[needed]
}

export function isAdminLevel(viewer: Viewer | null): boolean {
  return viewer?.level === 'admin' || viewer?.level === 'owner'
}
