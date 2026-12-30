import type { Hono } from 'hono'
import type { Pool } from 'pg'
import type { Env } from '../app.ts'
import { refreshPersonClashAccounts } from '../clash/refresh.ts'
import { assertContract } from '../data/botdb.ts'
import { defineRoute } from './routes.ts'
import { readJson } from './body.ts'
import { HttpError } from './errors.ts'
import { choose, object, yesOrNo } from './validate.ts'
import type { Services } from '../services.ts'
import { readPage } from './routes-public.ts'
import { isAdminLevel, type Viewer, type ViewerLevel } from '../access.ts'
import { endAllSessions } from '../auth/sessions.ts'
import { record } from './routes-me.ts'
import { pathParam } from './params.ts'
import { hit } from './rate-limit.ts'

const ROLE_RANK: Record<string, number> = { none: 0, rep: 1, admin: 2, owner: 3 }
const LEVELS: ViewerLevel[] = ['guest', 'member', 'co-leader', 'rep', 'admin', 'owner']

type PersonRow = {
  id: string
  display_name: string
  picture_url: string | null
  role: 'none' | 'rep' | 'admin' | 'owner'
  cwl_member: boolean
  last_seen_at: Date | null
  game_level: number | null
  logins: string[] | null
  accounts: { tag: string; name: string | null; clan_name: string | null; rank: string | null }[] | null
}

function levelOf(row: PersonRow): ViewerLevel {
  const game = row.game_level ?? 0
  const roleLevel = row.role === 'none' ? 0 : row.role === 'rep' ? 3 : row.role === 'admin' ? 4 : 5
  return LEVELS[Math.max(game, roleLevel)] ?? 'guest'
}

function escapeIlike(raw: string): string {
  return raw.slice(0, 100).replace(/[\\%_]/g, '\\$&')
}

async function people(
  pool: Pool,
  rawQuery: string,
  page: number,
  now: Date,
): Promise<{ rows: PersonRow[]; hasMore: boolean }> {
  if (rawQuery.includes('\u0000')) {
    throw new HttpError(400, 'Search text cannot contain NUL bytes.')
  }
  const q = rawQuery.trim().slice(0, 100)
  const escaped = escapeIlike(q)

  const result = await pool.query<PersonRow>(
    `SELECT p.id, p.display_name, p.picture_url, p.role, p.cwl_member,
            (SELECT max(s.last_seen_at) FROM sessions s WHERE s.person_id = p.id) AS last_seen_at,
            (SELECT max(CASE WHEN a.home_seen_at IS NOT NULL AND a.home_seen_at > $5::timestamptz - interval '7 days'
                             THEN CASE WHEN a.home_rank IN ('coLeader', 'leader') THEN 2 ELSE 1 END END)
               FROM clash_accounts a WHERE a.person_id = p.id) AS game_level,
            ARRAY(SELECT l.provider FROM logins l WHERE l.person_id = p.id ORDER BY l.provider ASC) AS logins,
            (SELECT json_agg(json_build_object('tag', a.tag, 'name', a.name,
                                              'clan_name', a.clan_name, 'rank', a.rank)
                             ORDER BY a.primary_account DESC, a.tag ASC)
               FROM clash_accounts a WHERE a.person_id = p.id) AS accounts
       FROM people p
      WHERE ($1 = '' OR p.display_name ILIKE '%' || $2 || '%' ESCAPE '\\'
             OR EXISTS (SELECT 1 FROM clash_accounts a
                         WHERE a.person_id = p.id AND a.tag ILIKE '%' || $2 || '%' ESCAPE '\\'))
      ORDER BY p.created_at ASC, p.id ASC
      LIMIT $3 OFFSET $4`,
    [q, escaped, 51, (page - 1) * 50, now],
  )

  return { rows: result.rows.slice(0, 50), hasMore: result.rows.length > 50 }
}

function targetAllowed(actor: Viewer, target: { id: string; role: string }): void {
  if (target.id === actor.personId) throw new HttpError(400, 'You cannot change your own role.')
  if (ROLE_RANK[target.role] >= ROLE_RANK[actor.role]) {
    throw new HttpError(403, 'That person has the same or a higher role than you.')
  }
}

async function notify(pool: Pool, personId: string, body: string): Promise<void> {
  await pool
    .query(
      `INSERT INTO notifications (id, person_id, kind, body, link)
       SELECT gen_random_uuid()::text, $1, 'role', $2, '/app/profile'
        WHERE NOT EXISTS (
          SELECT 1 FROM notification_settings s
           WHERE s.person_id = $1 AND s.kind = 'role' AND s.on_value = false
        )`,
      [personId, body],
    )
    .catch(() => undefined)
}

export function registerAdminRoutes(app: Hono<Env>, pool: Pool, services: Services): void {
  defineRoute(app, 'GET', '/api/admin/users', async (c) => {
    const page = readPage(c.req.query('page'))
    const data = await people(pool, c.req.query('q') ?? '', page, services.now())

    return c.json({
      users: data.rows.map((row) => ({
        id: row.id,
        displayName: row.display_name,
        role: row.role,
        cwlTeam: row.cwl_member,
        level: levelOf(row),
        providers: row.logins ?? [],
        accounts: (row.accounts ?? []).map((account) => account.tag),
        lastSeenAt: row.last_seen_at ? new Date(row.last_seen_at).toISOString() : null,
      })),
      page,
      hasMore: data.hasMore,
    })
  })

  defineRoute(app, 'GET', '/api/admin/roles', async (c) => {
    const page = readPage(c.req.query('page'))
    const data = await people(pool, c.req.query('q') ?? '', page, services.now())

    return c.json({
      people: data.rows.map((row) => ({
        id: row.id,
        displayName: row.display_name,
        role: row.role,
        cwlTeam: row.cwl_member,
        level: levelOf(row),
        accounts: (row.accounts ?? []).map((account) => ({
          tag: account.tag,
          name: account.name,
          clanName: account.clan_name,
          rank: account.rank,
        })),
      })),
      page,
      hasMore: data.hasMore,
    })
  })

  defineRoute(app, 'PUT', '/api/admin/roles/:id', async (c) => {
    const viewer = c.get('viewer')!
    if (!viewer.recentLogin) throw new HttpError(401, 'Log in again to do this.', 'recent-login')
    if (!isAdminLevel(viewer)) throw new HttpError(404, 'Not found.')

    const body = await readJson(
      c,
      object({
        role: choose(['none', 'rep', 'admin'] as const),
        currentRole: choose(['none', 'rep', 'admin'] as const),
      }),
    )
    const id = pathParam(c, 'id')

    const limited = await hit(
      pool,
      `role:${viewer.personId}`,
      { limit: 30, windowMs: 60 * 60 * 1000 },
      services.now(),
    )
    if (!limited.allowed) throw new HttpError(429, 'Too many role changes this hour.')

    const target = await pool.query<{ id: string; role: 'none' | 'rep' | 'admin' | 'owner' }>(
      'SELECT id, role FROM people WHERE id = $1',
      [id],
    )
    const person = target.rows[0]
    if (!person) throw new HttpError(404, 'Not found.')

    targetAllowed(viewer, person)

    if (ROLE_RANK[body.role] >= ROLE_RANK[viewer.role]) {
      throw new HttpError(403, 'That role is not below your own role.')
    }

    if (person.role !== body.currentRole) {
      throw new HttpError(409, 'This role changed meanwhile. Reload and try again.')
    }

    const result = await pool.query('UPDATE people SET role = $2 WHERE id = $1 AND role = $3', [
      id,
      body.role,
      body.currentRole,
    ])

    if (result.rowCount === 0) {
      throw new HttpError(409, 'This role changed meanwhile. Reload and try again.')
    }

    if (ROLE_RANK[body.role] < ROLE_RANK[body.currentRole]) await endAllSessions(pool, id)
    await notify(pool, id, `Your role is now ${body.role}.`)
    await record(pool, viewer.personId, 'role.change', id, ['role'])

    return c.json({ ok: true })
  })

  defineRoute(app, 'PUT', '/api/admin/roles/:id/cwl-team', async (c) => {
    const viewer = c.get('viewer')!
    if (!viewer.recentLogin) throw new HttpError(401, 'Log in again to do this.', 'recent-login')
    if (!isAdminLevel(viewer)) throw new HttpError(404, 'Not found.')

    const body = await readJson(c, object({ mark: yesOrNo(), currentMark: yesOrNo() }))
    const id = pathParam(c, 'id')

    const limited = await hit(
      pool,
      `role:${viewer.personId}`,
      { limit: 30, windowMs: 60 * 60 * 1000 },
      services.now(),
    )
    if (!limited.allowed) throw new HttpError(429, 'Too many role changes this hour.')

    const target = await pool.query<{ id: string; role: string; cwl_member: boolean }>(
      'SELECT id, role, cwl_member FROM people WHERE id = $1',
      [id],
    )
    const person = target.rows[0]
    if (!person) throw new HttpError(404, 'Not found.')

    targetAllowed(viewer, person)

    if (person.cwl_member !== body.currentMark) {
      throw new HttpError(409, 'This mark changed meanwhile. Reload and try again.')
    }

    const result = await pool.query(
      'UPDATE people SET cwl_member = $2 WHERE id = $1 AND cwl_member = $3',
      [id, body.mark, body.currentMark],
    )

    if (result.rowCount === 0) {
      throw new HttpError(409, 'This mark changed meanwhile. Reload and try again.')
    }
    if (!body.mark) await endAllSessions(pool, id)

    await notify(
      pool,
      id,
      body.mark ? 'You are now in the CWL team.' : 'You are no longer in the CWL team.',
    )
    await record(pool, viewer.personId, 'cwl-team.change', id, ['cwl_member'])

    return c.json({ ok: true })
  })

  defineRoute(app, 'POST', '/api/admin/users/:id/end-sessions', async (c) => {
    const viewer = c.get('viewer')!
    const id = pathParam(c, 'id')

    const target = await pool.query<{ role: string }>('SELECT role FROM people WHERE id = $1', [id])
    if (!target.rows[0]) throw new HttpError(404, 'Not found.')
    if (id !== viewer.personId && ROLE_RANK[target.rows[0].role] >= ROLE_RANK[viewer.role]) {
      throw new HttpError(403, 'That person has the same or a higher role than you.')
    }

    await endAllSessions(pool, id)
    await record(pool, viewer.personId, 'sessions.end', id)
    return c.json({ ok: true })
  })

  defineRoute(app, 'POST', '/api/admin/users/:id/end-access', async (c) => {
    const viewer = c.get('viewer')!
    const id = pathParam(c, 'id')

    const target = await pool.query<{ role: string }>('SELECT role FROM people WHERE id = $1', [id])
    if (!target.rows[0]) throw new HttpError(404, 'Not found.')
    if (id !== viewer.personId && ROLE_RANK[target.rows[0].role] >= ROLE_RANK[viewer.role]) {
      throw new HttpError(403, 'That person has the same or a higher role than you.')
    }

    // S8: refresh linked Clash accounts first so players who recently left a
    // home clan have their stored clan_tag updated before clearing home_seen_at.
    await refreshPersonClashAccounts(
      pool,
      services.clash,
      services.config.homeClanTags,
      id,
      services.now(),
    ).catch(() => 0)

    await pool.query(
      `UPDATE clash_accounts SET home_seen_at = NULL, home_rank = NULL
        WHERE person_id = $1 AND (clan_tag IS NULL OR NOT (clan_tag = ANY($2::text[])))`,
      [id, services.config.homeClanTags],
    )

    await record(pool, viewer.personId, 'access.end', id)
    return c.json({ ok: true })
  })

  defineRoute(app, 'GET', '/api/admin/record', async (c) => {
    const page = readPage(c.req.query('page'))
    const rawPerson = c.req.query('person') ?? ''
    const rawAction = c.req.query('action') ?? ''
    if (rawPerson.includes('\u0000') || rawAction.includes('\u0000')) {
      throw new HttpError(400, 'Filter text cannot contain NUL bytes.')
    }
    const person = rawPerson.trim().slice(0, 100)
    const action = rawAction.trim().slice(0, 100)

    const result = await pool.query<{
      id: string
      at: Date
      actor_id: string | null
      action: string
      target: string | null
      fields: string[]
    }>(
      `SELECT id, at, actor_id, action, target, fields FROM change_record
        WHERE ($1 = '' OR actor_id = $1) AND ($2 = '' OR action = $2)
        ORDER BY at DESC, id DESC LIMIT $3 OFFSET $4`,
      [person, action, 51, (page - 1) * 50],
    )

    return c.json({
      rows: result.rows.slice(0, 50).map((row) => ({
        at: new Date(row.at).toISOString(),
        actorId: row.actor_id ?? 'unknown',
        action: row.action,
        target: row.target,
        fields: row.fields,
      })),
      page,
      hasMore: result.rows.length > 50,
    })
  })

  defineRoute(app, 'GET', '/api/admin/health', async (c) => {
    let database = true
    try {
      await pool.query('SELECT 1')
    } catch {
      database = false
    }

    let botError: string | null = null
    try {
      await assertContract(pool)
    } catch (error) {
      botError = error instanceof HttpError ? error.message : "The bot's database did not answer."
    }

    return c.json({
      database,
      services: [
        {
          name: 'The game',
          lastSuccess: null,
          lastError: services.clash ? null : 'No CLASH_API_KEY is set.',
        },
        {
          name: "The bot's database",
          lastSuccess: null,
          lastError: botError,
        },
        {
          name: 'Google login',
          lastSuccess: null,
          lastError: services.config.google ? null : 'Not set up yet.',
        },
        {
          name: 'BAND login',
          lastSuccess: null,
          lastError: services.config.band ? null : 'Not set up yet.',
        },
        {
          name: 'Discord login',
          lastSuccess: null,
          lastError: services.config.discord ? null : 'Not set up yet.',
        },
        {
          name: 'Push',
          lastSuccess: null,
          lastError: services.config.push ? null : 'Not set up yet.',
        },
      ],
    })
  })
}
