import type { Hono } from 'hono'
import type { Pool } from 'pg'
import type { Env } from '../app.ts'
import { defineRoute } from './routes.ts'
import { readJson } from './body.ts'
import { HttpError } from './errors.ts'
import { choose, integer, list, object } from './validate.ts'
import type { Services } from '../services.ts'
import { isFresh, readCache, writeCache } from '../data/cache.ts'
import type { WarLogEntry } from '../clash/client.ts'

const LEAGUES = ['Master 1', 'Master 2', 'Master 3'] as const
const ONE_HOUR = 60 * 60 * 1000

type WarClan = {
  tag: string
  name: string
  private: boolean
  record: { wins: number; losses: number; ties: number }
  wars: WarLogEntry[]
}

export function registerInternalRoutes(app: Hono<Env>, pool: Pool, services: Services): void {
  defineRoute(app, 'GET', '/api/reps/clan-weights-link', (c) => c.json({ url: services.config.clanWeightsLink }))
  defineRoute(app, 'GET', '/api/cwl-team/weights-link', (c) => c.json({ url: services.config.warWeightsLink }))
  defineRoute(app, 'GET', '/api/cwl-team/results', (c) => c.json({ url: services.config.resultsViewUrl }))

  defineRoute(app, 'GET', '/api/reps/wars', async (c) => {
    if (!services.clash) throw new HttpError(503, 'The game is not set up yet.', 'game-unavailable')

    const now = services.now()
    const clans = await Promise.all(
      services.config.homeClanTags.map(async (tag): Promise<WarClan | null> => {
        const key = `warlog:${tag}`

        let cached: { value: WarLogEntry[]; fetchedAt: Date } | null = null
        try {
          cached = await readCache<WarLogEntry[]>(pool, key)
        } catch {
          cached = null
        }

        if (cached && isFresh(cached.fetchedAt, ONE_HOUR, now)) {
          return summarise(tag, cached.value, false)
        }

        try {
          const wars = await services.clash!.getWarLog(tag)
          await writeCache(pool, key, wars).catch(() => undefined)
          return summarise(tag, wars, false)
        } catch {
          return cached ? summarise(tag, cached.value, false) : null
        }
      }),
    )

    const available = clans.filter((clan): clan is WarClan => clan !== null)
    if (available.length === 0) throw new HttpError(503, 'The war logs could not be read.', 'game-unavailable')

    return c.json({ clans: available })
  })

  defineRoute(app, 'GET', '/api/cwl-team/which-clan', async (c) => {
    const result = await pool.query<{ league: string; town_hall: number }>(
      'SELECT league, town_hall FROM cwl_guide ORDER BY league, town_hall',
    )

    const rule = LEAGUES.map((league) => ({
      league,
      levels: result.rows.filter((row) => row.league === league).map((row) => row.town_hall),
    }))

    return c.json({ leagues: LEAGUES, rule })
  })

  defineRoute(app, 'PUT', '/api/cwl-team/which-clan', async (c) => {
    const body = await readJson(
      c,
      object({
        rule: list(
          object({
            league: choose(LEAGUES),
            levels: list(integer({ min: 8, max: 30 }), { max: 23 }),
          }),
          { max: 3 },
        ),
      }),
    )

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('DELETE FROM cwl_guide')
      for (const row of body.rule) {
        for (const level of [...new Set(row.levels)]) {
          await client.query('INSERT INTO cwl_guide (league, town_hall) VALUES ($1, $2)', [row.league, level])
        }
      }
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }

    return c.json({ ok: true })
  })

  defineRoute(app, 'GET', '/api/cwl-team/bot', () => {
    throw new HttpError(503, "The bot's data is not available right now.", 'bot-unavailable')
  })

  defineRoute(app, 'PUT', '/api/cwl-team/bot/texts/:name', () => {
    throw new HttpError(503, "The bot's data is not available right now.", 'bot-unavailable')
  })

  defineRoute(app, 'DELETE', '/api/cwl-team/bot/texts/:name', () => {
    throw new HttpError(503, "The bot's data is not available right now.", 'bot-unavailable')
  })

  defineRoute(app, 'PUT', '/api/cwl-team/bot/links/:level', () => {
    throw new HttpError(503, "The bot's data is not available right now.", 'bot-unavailable')
  })

  defineRoute(app, 'DELETE', '/api/cwl-team/bot/links/:level', () => {
    throw new HttpError(503, "The bot's data is not available right now.", 'bot-unavailable')
  })

  defineRoute(app, 'POST', '/api/cwl-team/bot/commands', () => {
    throw new HttpError(503, "The bot's data is not available right now.", 'bot-unavailable')
  })

  defineRoute(app, 'PUT', '/api/cwl-team/bot/commands/:name', () => {
    throw new HttpError(503, "The bot's data is not available right now.", 'bot-unavailable')
  })

  defineRoute(app, 'DELETE', '/api/cwl-team/bot/commands/:name', () => {
    throw new HttpError(503, "The bot's data is not available right now.", 'bot-unavailable')
  })
}

function summarise(tag: string, wars: WarLogEntry[], privateLog: boolean): WarClan {
  const record = { wins: 0, losses: 0, ties: 0 }
  for (const war of wars) {
    if (war.result === 'win') record.wins += 1
    else if (war.result === 'loss') record.losses += 1
    else record.ties += 1
  }

  return { tag, name: '', private: privateLog, record, wars }
}
