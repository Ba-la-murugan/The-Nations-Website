import type { Hono } from 'hono'
import type { Pool } from 'pg'
import type { Env } from '../app.ts'
import { defineRoute } from './routes.ts'
import { readJson } from './body.ts'
import { HttpError } from './errors.ts'
import { object, text } from './validate.ts'
import type { Services } from '../services.ts'
import { readCache, writeCache, isFresh } from '../data/cache.ts'
import type { ClanMember, ClanMembers } from '../clash/client.ts'
import { normaliseTag } from '../lib/tags.ts'
import { record } from './routes-me.ts'
import { pathParam } from './params.ts'
import { hit } from './rate-limit.ts'

const FIVE_MINUTES = 5 * 60 * 1000

type RosterRow = { clan_tag: string; player_tag: string; name: string }
type MarkRow = { clan_tag: string; player_tag: string; name: string; kind: 'flagged' | 'handled'; note: string }
type RosterHeader = { clan_tag: string; locked_at: Date }

type Lists = {
  missing: { name: string; tag: string; note: string | null }[]
  newArrivals: { name: string; tag: string }[]
  flagged: { name: string; tag: string; note: string | null }[]
  handled: { name: string; tag: string; note: string | null }[]
}

function buildLists(roster: RosterRow[], members: ClanMember[], marks: MarkRow[]): Lists {
  const memberTags = new Map(members.map((member) => [member.tag, member]))
  const rosterTags = new Map(roster.map((row) => [row.player_tag, row]))
  const markFor = (tag: string, kind: 'flagged' | 'handled') =>
    marks.find((mark) => mark.player_tag === tag && mark.kind === kind) ?? null

  const missing = roster
    .filter((row) => !memberTags.has(row.player_tag) && !markFor(row.player_tag, 'handled'))
    .map((row) => ({ name: row.name, tag: row.player_tag, note: null }))

  const newArrivals = members
    .filter((member) => !rosterTags.has(member.tag))
    .map((member) => ({ name: member.name, tag: member.tag }))

  const flagged = marks
    .filter((mark) => mark.kind === 'flagged')
    .map((mark) => ({ name: mark.name, tag: mark.player_tag, note: mark.note }))

  const handled = marks
    .filter((mark) => mark.kind === 'handled')
    .map((mark) => ({ name: mark.name, tag: mark.player_tag, note: mark.note }))

  return { missing, newArrivals, flagged, handled }
}

export function registerLeaderRoutes(app: Hono<Env>, pool: Pool, services: Services): void {
  defineRoute(app, 'GET', '/api/leaders/players', async (c) => {
    if (!services.clash) throw new HttpError(503, 'The game is not set up yet.', 'game-unavailable')

    const wanted = c.req.query('clan')
    let tags: string[]
    if (wanted) {
      const cleanWanted = normaliseTag(wanted)
      if (!cleanWanted) throw new HttpError(400, 'That clan tag is not valid.')
      if (!services.config.homeClanTags.includes(cleanWanted)) {
        throw new HttpError(404, 'Not found.')
      }
      tags = [cleanWanted]
    } else {
      tags = services.config.homeClanTags
    }

    const now = services.now()

    const clans = await Promise.all(
      tags.map(async (tag) => {
        let members: ClanMembers | null = null
        const key = `members:${tag}`

        try {
          const cached = await readCache<ClanMembers>(pool, key)
          if (cached && isFresh(cached.fetchedAt, FIVE_MINUTES, now)) members = cached.value
        } catch {
          members = null
        }

        if (!members) {
          try {
            members = await services.clash!.getClanMembers(tag)
            await writeCache(pool, key, members).catch(() => undefined)
          } catch {
            members = null
          }
        }

        const roster = await pool.query<RosterRow>(
          'SELECT clan_tag, player_tag, name FROM roster_players WHERE clan_tag = $1',
          [tag],
        )
        const header = await pool.query<RosterHeader>('SELECT clan_tag, locked_at FROM rosters WHERE clan_tag = $1', [tag])
        const marks = await pool.query<MarkRow>(
          'SELECT clan_tag, player_tag, name, kind, note FROM player_marks WHERE clan_tag = $1',
          [tag],
        )

        const lists = buildLists(roster.rows, members?.members ?? [], marks.rows)

        return {
          tag,
          name: members?.name ?? tag,
          memberCount: members ? members.members.length : null,
          rosterSize: roster.rows.length,
          lockedAt: header.rows[0] ? new Date(header.rows[0].locked_at).toISOString() : null,
          // When the game does not answer, the lists are not guessed: the page
          // says the clan's members are unavailable (S23).
          available: members !== null,
          ...(members ? lists : { missing: [], newArrivals: [], flagged: [], handled: [] }),
        }
      }),
    )

    return c.json({ clans })
  })

  defineRoute(app, 'POST', '/api/leaders/rosters/:clan/lock', async (c) => {
    if (!services.clash) throw new HttpError(503, 'The game is not set up yet.', 'game-unavailable')

    const tag = normaliseTag(pathParam(c, 'clan'))
    if (!tag || !services.config.homeClanTags.includes(tag)) throw new HttpError(404, 'Not found.')

    // A lock asks the game now, not the cache (S23).
    const members = await services.clash.getClanMembers(tag).catch(() => null)
    if (!members) {
      throw new HttpError(503, `${tag} was not locked: the game did not answer.`, 'game-unavailable')
    }

    const viewer = c.get('viewer')!
    const limited = await hit(
      pool,
      `roster:${viewer.personId}`,
      { limit: 12, windowMs: 60 * 60 * 1000 },
      services.now(),
    )
    if (!limited.allowed) throw new HttpError(429, 'Too many roster locks this hour.')

    const client = await pool.connect()

    try {      await client.query('BEGIN')
      await client.query('DELETE FROM roster_players WHERE clan_tag = $1', [tag])
      for (const member of members.members) {
        await client.query(
          'INSERT INTO roster_players (clan_tag, player_tag, name) VALUES ($1, $2, $3)',
          [tag, member.tag, member.name],
        )
      }
      await client.query(
        `INSERT INTO rosters (clan_tag, locked_at, locked_by) VALUES ($1, now(), $2)
         ON CONFLICT (clan_tag) DO UPDATE SET locked_at = now(), locked_by = EXCLUDED.locked_by`,
        [tag, viewer.personId],
      )
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }

    await record(pool, viewer.personId, 'roster.lock', tag)
    return c.json({ ok: true, size: members.members.length })
  })

  defineRoute(app, 'POST', '/api/leaders/rosters/lock-all', async (c) => {
    if (!services.clash) throw new HttpError(503, 'The game is not set up yet.', 'game-unavailable')

    const viewer = c.get('viewer')!
    const failed: string[] = []
    let locked = 0

    const limited = await hit(
      pool,
      `roster:${viewer.personId}`,
      { limit: 12, windowMs: 60 * 60 * 1000 },
      services.now(),
    )
    if (!limited.allowed) throw new HttpError(429, 'Too many roster locks this hour.')

    for (const tag of services.config.homeClanTags) {
      const members = await services.clash.getClanMembers(tag).catch(() => null)
      if (!members) {
        failed.push(tag)
        continue
      }

      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        await client.query('DELETE FROM roster_players WHERE clan_tag = $1', [tag])
        for (const member of members.members) {
          await client.query(
            'INSERT INTO roster_players (clan_tag, player_tag, name) VALUES ($1, $2, $3)',
            [tag, member.tag, member.name],
          )
        }
        await client.query(
          `INSERT INTO rosters (clan_tag, locked_at, locked_by) VALUES ($1, now(), $2)
           ON CONFLICT (clan_tag) DO UPDATE SET locked_at = now(), locked_by = EXCLUDED.locked_by`,
          [tag, viewer.personId],
        )
        await client.query('COMMIT')
        locked += 1
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined)
        throw error
      } finally {
        client.release()
      }
    }

    await record(pool, viewer.personId, 'roster.lock-all', null)
    return c.json({ ok: failed.length === 0, locked, failed })
  })

  defineRoute(app, 'PUT', '/api/leaders/players/:clan/:player/:kind', async (c) => {
    const viewer = c.get('viewer')!
    const clan = normaliseTag(pathParam(c, 'clan'))
    const player = normaliseTag(pathParam(c, 'player'))
    const kind = pathParam(c, 'kind')

    if (
      !clan ||
      !services.config.homeClanTags.includes(clan) ||
      !player ||
      (kind !== 'flagged' && kind !== 'handled')
    ) {
      throw new HttpError(404, 'Not found.')
    }

    const body = await readJson(c, object({ note: text({ min: 1, max: 200 }) }))

    const limited = await hit(
      pool,
      `mark:${viewer.personId}`,
      { limit: 60, windowMs: 60 * 60 * 1000 },
      services.now(),
    )
    if (!limited.allowed) throw new HttpError(429, 'Too many player marks this hour.')

    const roster = await pool.query<{ name: string }>(
      'SELECT name FROM roster_players WHERE clan_tag = $1 AND player_tag = $2',
      [clan, player],
    )

    const name = roster.rows[0]?.name ?? 'Player'

    await pool.query(
      `INSERT INTO player_marks (clan_tag, player_tag, name, kind, note, by_person, at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (clan_tag, player_tag, kind) DO UPDATE SET
         note = EXCLUDED.note, name = EXCLUDED.name, by_person = EXCLUDED.by_person, at = now()`,
      [clan, player, name, kind, body.note, viewer.personId],
    )

    await record(pool, viewer.personId, `mark.${kind}`, `${clan}/${player}`)
    return c.json({ ok: true })
  })

  defineRoute(app, 'DELETE', '/api/leaders/players/:clan/:player/:kind', async (c) => {
    const viewer = c.get('viewer')!
    const clan = normaliseTag(pathParam(c, 'clan'))
    const player = normaliseTag(pathParam(c, 'player'))
    const kind = pathParam(c, 'kind')

    if (
      !clan ||
      !services.config.homeClanTags.includes(clan) ||
      !player ||
      (kind !== 'flagged' && kind !== 'handled')
    ) {
      throw new HttpError(404, 'Not found.')
    }

    const result = await pool.query(
      'DELETE FROM player_marks WHERE clan_tag = $1 AND player_tag = $2 AND kind = $3',
      [clan, player, kind],
    )

    if (result.rowCount === 0) throw new HttpError(404, 'Not found.')

    await record(pool, viewer.personId, `mark.${kind}.remove`, `${clan}/${player}`)
    return c.json({ ok: true })
  })
}
