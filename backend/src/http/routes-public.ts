import type { Hono } from 'hono'
import type { Pool } from 'pg'
import type { Env } from '../app.ts'
import { defineRoute } from './routes.ts'
import { homeClanData } from '../clash/home.ts'
import { readBases, readBoard, readPublicCommands } from '../data/botdb.ts'
import type { Services } from '../services.ts'
import { HttpError } from './errors.ts'

const PAGE_SIZE = 20

export function readPage(value: string | undefined): number {
  const page = Number(value ?? '1')
  return Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1
}

export function registerPublicRoutes(app: Hono<Env>, pool: Pool, services: Services): void {
  defineRoute(app, 'GET', '/api/public/overview', async (c) => {
    const data = await homeClanData(pool, services.clash, services.config.homeClanTags, services.now())
    const members = data.clans.reduce((total, clan) => total + clan.members, 0)

    return c.json({
      clans: services.config.homeClanTags.length,
      members: data.live ? members : undefined,
      fetchedAt: data.fetchedAt,
      live: data.live,
    })
  })

  defineRoute(app, 'GET', '/api/public/clans', async (c) => {
    const data = await homeClanData(pool, services.clash, services.config.homeClanTags, services.now())
    return c.json({ clans: data.clans, fetchedAt: data.fetchedAt, live: data.live })
  })

  defineRoute(app, 'GET', '/api/public/pulse', async (c) => {
    const page = readPage(c.req.query('page'))

    const result = await pool.query<{
      id: string
      title: string
      body: string
      created_at: Date
      edited_at: Date | null
    }>(
      `SELECT id, title, body, created_at, edited_at
         FROM announcements
        WHERE removed_at IS NULL
        ORDER BY created_at DESC, id DESC
        LIMIT $1 OFFSET $2`,
      [PAGE_SIZE + 1, (page - 1) * PAGE_SIZE],
    )

    const rows = result.rows.slice(0, PAGE_SIZE)

    return c.json({
      items: rows.map((row) => ({
        id: row.id,
        title: row.title,
        text: row.body,
        createdAt: new Date(row.created_at).toISOString(),
        editedAt: row.edited_at ? new Date(row.edited_at).toISOString() : null,
      })),
      page,
      hasMore: result.rows.length > PAGE_SIZE,
    })
  })

  defineRoute(app, 'GET', '/api/members/board', async (c) => {
    const board = await readBoard(pool)
    return c.json(board)
  })

  defineRoute(app, 'GET', '/api/members/bases', async (c) => {
    const links = await readBases(pool)
    return c.json({ links })
  })

  defineRoute(app, 'GET', '/api/members/which-clan', async (c) => {
    const rawTh = c.req.query('th')
    const townHall = rawTh === undefined ? 18 : Number(rawTh)
    if (!Number.isInteger(townHall) || townHall < 8 || townHall > 30) {
      throw new HttpError(400, 'Town Hall level must be between 8 and 30.')
    }

    const [board, guide] = await Promise.all([
      readBoard(pool),
      pool.query<{ league: string; town_hall: number }>(
        'SELECT league, town_hall FROM cwl_guide ORDER BY league, town_hall',
      ),
    ])

    const hasRule = guide.rows.length > 0
    const matchingLeagues = [
      ...new Set(guide.rows.filter((row) => row.town_hall === townHall).map((row) => row.league)),
    ]

    const leagues = matchingLeagues.map((league) => ({
      league,
      clans: board.rows.filter((row) => row.league === league && row.state === 'open'),
    }))

    return c.json({ townHall, hasRule, leagues })
  })

  defineRoute(app, 'GET', '/api/members/commands', async (c) => {
    const data = await readPublicCommands(pool)
    return c.json(data)
  })
}
