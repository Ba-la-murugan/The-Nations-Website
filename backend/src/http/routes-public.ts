import type { Hono } from 'hono'
import type { Pool } from 'pg'
import type { Env } from '../app.ts'
import { defineRoute } from './routes.ts'
import { homeClanData } from '../clash/home.ts'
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
        ORDER BY created_at DESC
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

  // The bot's tables arrive at T-P6-00 and T-P7-00. Until the owner confirms the
  // column names, every bot page answers "not available" instead of guessing.
  const botUnavailable = () => {
    throw new HttpError(503, "The bot's data is not available right now.", 'bot-unavailable')
  }

  defineRoute(app, 'GET', '/api/members/board', () => botUnavailable())
  defineRoute(app, 'GET', '/api/members/bases', () => botUnavailable())
  defineRoute(app, 'GET', '/api/members/which-clan', () => botUnavailable())
  defineRoute(app, 'GET', '/api/members/commands', () => botUnavailable())
}
