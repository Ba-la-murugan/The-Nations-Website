import type { Pool } from 'pg'
import type { Viewer, ViewerLevel } from '../access.ts'
import { hashToken, type SessionRow } from './sessions.ts'

const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000
const TEN_MINUTES = 10 * 60 * 1000

type Row = {
  person_id: string
  provider: string
  discord_two_factor: boolean
  last_login_at: Date
  display_name: string
  picture_url: string | null
  role: 'none' | 'rep' | 'admin' | 'owner'
  cwl_member: boolean
  game_level: number | null
}

const ROLE_RANK: Record<Row['role'], number> = { none: 0, rep: 3, admin: 4, owner: 5 }
const LEVEL_BY_RANK: ViewerLevel[] = ['guest', 'member', 'co-leader', 'rep', 'admin', 'owner']

// Reads the session and the person on every request (S8). The level is the
// higher of the role by hand and the level the game gives through proven
// accounts seen in a home clan in the last seven days.
export async function loadSession(
  pool: Pool,
  token: string,
  now: Date = new Date(),
): Promise<{ viewer: Viewer; session: SessionRow } | null> {
  const sevenDaysAgo = new Date(now.getTime() - SEVEN_DAYS)

  const result = await pool.query<Row>(
    `SELECT s.person_id, s.provider, s.discord_two_factor, s.last_login_at,
            p.display_name, p.picture_url, p.role, p.cwl_member,
            (SELECT max(CASE WHEN a.home_rank IN ('coLeader', 'leader') THEN 2 ELSE 1 END)
               FROM clash_accounts a
              WHERE a.person_id = p.id AND a.home_seen_at IS NOT NULL AND a.home_seen_at > $2) AS game_level
       FROM sessions s
       JOIN people p ON p.id = s.person_id
      WHERE s.token_hash = $1 AND s.expires_at > $3 AND s.idle_expires_at > $3`,
    [hashToken(token), sevenDaysAgo, now],
  )

  const row = result.rows[0]
  if (!row) return null

  const gameLevel = row.game_level ?? 0
  const rank = Math.max(ROLE_RANK[row.role], gameLevel)
  const level = LEVEL_BY_RANK[rank] ?? 'guest'

  return {
    viewer: {
      personId: row.person_id,
      level,
      role: row.role,
      cwlTeam: row.cwl_member,
      displayName: row.display_name,
      pictureUrl: row.picture_url,
      discordTwoFactor: row.discord_two_factor,
      recentLogin: now.getTime() - new Date(row.last_login_at).getTime() <= TEN_MINUTES,
    },
    session: {
      personId: row.person_id,
      provider: row.provider,
      discordTwoFactor: row.discord_two_factor,
      lastLoginAt: new Date(row.last_login_at),
    },
  }
}

export async function loadPersonLevel(
  pool: Pool,
  personId: string,
  now: Date = new Date(),
): Promise<ViewerLevel> {
  const sevenDaysAgo = new Date(now.getTime() - SEVEN_DAYS)

  const result = await pool.query<{
    role: Row['role']
    game_level: number | null
  }>(
    `SELECT p.role,
            (SELECT max(CASE WHEN a.home_rank IN ('coLeader', 'leader') THEN 2 ELSE 1 END)
               FROM clash_accounts a
              WHERE a.person_id = p.id AND a.home_seen_at IS NOT NULL AND a.home_seen_at > $2) AS game_level
       FROM people p
      WHERE p.id = $1`,
    [personId, sevenDaysAgo],
  )

  const row = result.rows[0]
  if (!row) return 'guest'

  const gameLevel = row.game_level ?? 0
  const rank = Math.max(ROLE_RANK[row.role], gameLevel)
  return LEVEL_BY_RANK[rank] ?? 'guest'
}

export async function unreadNotifications(pool: Pool, personId: string): Promise<number> {
  const result = await pool.query<{ count: string }>(
    'SELECT count(*)::text AS count FROM notifications WHERE person_id = $1 AND read = false',
    [personId],
  )

  return Number(result.rows[0]?.count ?? 0)
}

const LEVEL_ORDER: ViewerLevel[] = ['guest', 'member', 'co-leader', 'rep', 'admin', 'owner']

export function rankOf(level: ViewerLevel): number {
  return LEVEL_ORDER.indexOf(level)
}
