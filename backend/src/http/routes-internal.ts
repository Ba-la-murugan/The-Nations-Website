import type { Hono } from 'hono'
import type { Pool } from 'pg'
import type { Env } from '../app.ts'
import { withTransaction } from '../db.ts'
import { defineRoute } from './routes.ts'
import { readJson } from './body.ts'
import { HttpError } from './errors.ts'
import { choose, integer, list, object, text } from './validate.ts'
import type { Services } from '../services.ts'
import { isFresh, readCache, writeCache } from '../data/cache.ts'
import {
  createBotCommand,
  deleteBotCommand,
  readBotAdmin,
  resetBotLink,
  resetBotText,
  saveBotLink,
  saveBotText,
  updateBotCommand,
} from '../data/botdb.ts'
import { pathParam } from './params.ts'
import { hit } from './rate-limit.ts'
import { record } from './routes-me.ts'
import { ClashPrivate, type ClanInfo, type ClashClient, type WarLogEntry } from '../clash/client.ts'

const LEAGUES = ['Master 1', 'Master 2', 'Master 3'] as const
const ONE_HOUR = 60 * 60 * 1000

async function enforceBotLimit(pool: Pool, personId: string, now: Date): Promise<void> {
  const limited = await hit(pool, `bot:${personId}`, { limit: 30, windowMs: 3_600_000 }, now)
  if (!limited.allowed) {
    throw new HttpError(429, 'Too many bot changes this hour.')
  }
}

type WarClan = {
  tag: string
  name: string
  private: boolean
  record: { wins: number; losses: number; ties: number }
  wars: WarLogEntry[]
}

type CachedWarLog = WarLogEntry[] | { private: boolean; wars: WarLogEntry[] }

function unpackCachedWarLog(value: CachedWarLog): { private: boolean; wars: WarLogEntry[] } {
  if (Array.isArray(value)) return { private: false, wars: value }
  return {
    private: Boolean(value.private),
    wars: Array.isArray(value.wars) ? value.wars : [],
  }
}

async function knownClanName(pool: Pool, clash: ClashClient, tag: string): Promise<string> {
  try {
    const cachedClan = await readCache<ClanInfo>(pool, `clan:v3:${tag}`)
    if (cachedClan?.value?.name) return cachedClan.value.name
  } catch {
    // Ignore cache read failures and fall back to the live clan lookup.
  }

  try {
    const clan = await clash.getClan(tag)
    return clan.name
  } catch {
    return ''
  }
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
        const name = await knownClanName(pool, services.clash!, tag)

        let cached: { value: CachedWarLog; fetchedAt: Date } | null = null
        try {
          cached = await readCache<CachedWarLog>(pool, key)
        } catch {
          cached = null
        }

        if (cached && isFresh(cached.fetchedAt, ONE_HOUR, now)) {
          const unpacked = unpackCachedWarLog(cached.value)
          return summarise(tag, name, unpacked.wars, unpacked.private)
        }

        try {
          const wars = await services.clash!.getWarLog(tag)
          await writeCache(pool, key, { private: false, wars }).catch(() => undefined)
          return summarise(tag, name, wars, false)
        } catch (error) {
          if (error instanceof ClashPrivate) {
            await writeCache(pool, key, { private: true, wars: [] }).catch(() => undefined)
            return summarise(tag, name, [], true)
          }
          if (cached) {
            const unpacked = unpackCachedWarLog(cached.value)
            return summarise(tag, name, unpacked.wars, unpacked.private)
          }
          return null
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
    const viewer = c.get('viewer')!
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

    await withTransaction(pool, async (client) => {
      await client.query('DELETE FROM cwl_guide')
      for (const row of body.rule) {
        for (const level of [...new Set(row.levels)]) {
          await client.query('INSERT INTO cwl_guide (league, town_hall) VALUES ($1, $2)', [row.league, level])
        }
      }
    })

    await record(pool, viewer.personId, 'cwl-guide.save', null)
    return c.json({ ok: true })
  })

  defineRoute(app, 'GET', '/api/cwl-team/bot', async (c) => {
    const payload = await readBotAdmin(pool, services.config.botWrites)
    return c.json(payload)
  })

  defineRoute(app, 'PUT', '/api/cwl-team/bot/texts/:name', async (c) => {
    const viewer = c.get('viewer')!
    const name = pathParam(c, 'name')
    const body = await readJson(c, object({ text: text({ min: 1, max: 2000 }) }))
    await enforceBotLimit(pool, viewer.personId, services.now())
    await saveBotText(pool, services.config.botWrites, name, body.text, viewer.personId)
    await record(pool, viewer.personId, 'bot.text.save', name)
    return c.json({ ok: true })
  })

  defineRoute(app, 'DELETE', '/api/cwl-team/bot/texts/:name', async (c) => {
    const viewer = c.get('viewer')!
    const name = pathParam(c, 'name')
    await enforceBotLimit(pool, viewer.personId, services.now())
    await resetBotText(pool, services.config.botWrites, name)
    await record(pool, viewer.personId, 'bot.text.reset', name)
    return c.json({ ok: true })
  })

  defineRoute(app, 'PUT', '/api/cwl-team/bot/links/:level', async (c) => {
    const viewer = c.get('viewer')!
    const level = Number(pathParam(c, 'level'))
    const body = await readJson(c, object({ url: text({ min: 1, max: 300 }) }))
    await enforceBotLimit(pool, viewer.personId, services.now())
    await saveBotLink(pool, services.config.botWrites, level, body.url, viewer.personId)
    await record(pool, viewer.personId, 'bot.link.save', `th${level}`)
    return c.json({ ok: true })
  })

  defineRoute(app, 'DELETE', '/api/cwl-team/bot/links/:level', async (c) => {
    const viewer = c.get('viewer')!
    const level = Number(pathParam(c, 'level'))
    await enforceBotLimit(pool, viewer.personId, services.now())
    await resetBotLink(pool, services.config.botWrites, level)
    await record(pool, viewer.personId, 'bot.link.reset', `th${level}`)
    return c.json({ ok: true })
  })

  defineRoute(app, 'POST', '/api/cwl-team/bot/commands', async (c) => {
    const viewer = c.get('viewer')!
    const body = await readJson(
      c,
      object(
        {
          name: text({ min: 1, max: 32 }),
          reply: text({ min: 1, max: 2000 }),
          audience: choose(['everyone'] as const),
        },
        { optional: ['audience'] },
      ),
    )
    await enforceBotLimit(pool, viewer.personId, services.now())
    await createBotCommand(pool, services.config.botWrites, body.name, body.reply, viewer.personId)
    await record(pool, viewer.personId, 'bot.command.create', body.name.trim().toLowerCase())
    return c.json({ ok: true }, 201)
  })

  defineRoute(app, 'PUT', '/api/cwl-team/bot/commands/:name', async (c) => {
    const viewer = c.get('viewer')!
    const name = pathParam(c, 'name')
    const body = await readJson(
      c,
      object(
        {
          reply: text({ min: 1, max: 2000 }),
          audience: choose(['everyone'] as const),
        },
        { optional: ['audience'] },
      ),
    )
    await enforceBotLimit(pool, viewer.personId, services.now())
    await updateBotCommand(pool, services.config.botWrites, name, body.reply, viewer.personId)
    await record(pool, viewer.personId, 'bot.command.update', name.trim().toLowerCase())
    return c.json({ ok: true })
  })

  defineRoute(app, 'DELETE', '/api/cwl-team/bot/commands/:name', async (c) => {
    const viewer = c.get('viewer')!
    const name = pathParam(c, 'name')
    await enforceBotLimit(pool, viewer.personId, services.now())
    await deleteBotCommand(pool, services.config.botWrites, name)
    await record(pool, viewer.personId, 'bot.command.delete', name.trim().toLowerCase())
    return c.json({ ok: true })
  })
}

function summarise(tag: string, name: string, wars: WarLogEntry[], privateLog: boolean): WarClan {
  const record = { wins: 0, losses: 0, ties: 0 }
  for (const war of wars) {
    if (war.result === 'win') record.wins += 1
    else if (war.result === 'loss') record.losses += 1
    else record.ties += 1
  }

  return { tag, name, private: privateLog, record, wars }
}
