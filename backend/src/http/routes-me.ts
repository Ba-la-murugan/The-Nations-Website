import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import type { Pool } from 'pg'
import { getCookie, setCookie } from 'hono/cookie'
import type { RegistrationResponseJSON } from '@simplewebauthn/server'
import type { Env } from '../app.ts'
import { defineRoute } from './routes.ts'
import { readJson } from './body.ts'
import { HttpError } from './errors.ts'
import { choose, list, object, text, yesOrNo } from './validate.ts'
import { normaliseTag } from '../lib/tags.ts'
import { hit } from './rate-limit.ts'
import { readPage } from './routes-public.ts'
import type { Services } from '../services.ts'
import { unreadNotifications } from '../auth/viewer.ts'
import { clearedCookie, PASSKEY_COOKIE, passkeyCookie, SESSION_COOKIE } from '../auth/sessions.ts'
import {
  finishPasskeyRegistration,
  listPasskeys,
  startPasskeyRegistration,
} from '../auth/passkeys.ts'
import { pathParam } from './params.ts'
import { isFresh, readCache, writeCache } from '../data/cache.ts'

const PLAYER_ICON_TTL = 10 * 60 * 1000

type PlayerMeta = {
  clanBadgeUrl: string | null
  leagueName: string | null
  leagueIconUrl: string | null
}

const KINDS = ['cwl-open', 'announcement', 'role', 'upgrade', 'help'] as const

const accountBody = object({
  tag: text({ min: 1, max: 20 }),
  token: text({ min: 1, max: 200, trim: false }),
})

const pushBody = object({
  endpoint: text({ min: 1, max: 1_000 }),
  keys: object({
    p256dh: text({ min: 1, max: 500 }),
    auth: text({ min: 1, max: 200 }),
  }),
})

type AccountRow = {
  tag: string
  name: string | null
  town_hall: number | null
  clan_tag: string | null
  clan_name: string | null
  rank: string | null
  primary_account: boolean
  proven_at: Date
}

type NotificationRow = {
  id: string
  kind: string
  body: string
  link: string | null
  read: boolean
  created_at: Date
}

export function registerMeRoutes(app: Hono<Env>, pool: Pool, services: Services): void {
  defineRoute(app, 'GET', '/api/me', async (c) => {
    const viewer = c.get('viewer')

    if (!viewer) {
      return c.json({
        loggedIn: false,
        displayName: null,
        pictureUrl: null,
        level: 'guest',
        role: 'none',
        cwlTeam: false,
        recentLogin: false,
        discordTwoFactor: false,
        unreadNotifications: 0,
      })
    }

    const unread = await unreadNotifications(pool, viewer.personId).catch(() => 0)

    return c.json({
      loggedIn: true,
      displayName: viewer.displayName,
      pictureUrl: viewer.pictureUrl,
      level: viewer.level,
      role: viewer.role,
      cwlTeam: viewer.cwlTeam,
      recentLogin: viewer.recentLogin,
      discordTwoFactor: viewer.discordTwoFactor,
      unreadNotifications: unread,
    })
  })

  defineRoute(app, 'GET', '/api/me/logins', async (c) => {
    const viewer = c.get('viewer')!

    const result = await pool.query<{ provider: string; created_at: Date }>(
      'SELECT provider, created_at FROM logins WHERE person_id = $1 ORDER BY created_at',
      [viewer.personId],
    )

    return c.json({
      logins: result.rows.map((row) => ({
        provider: row.provider,
        createdAt: new Date(row.created_at).toISOString(),
      })),
    })
  })

  defineRoute(app, 'DELETE', '/api/me/logins/:provider', async (c) => {
    const viewer = c.get('viewer')!
    const provider = pathParam(c, 'provider')
    if (provider !== 'discord' && provider !== 'google' && provider !== 'band') throw new HttpError(404, 'Not found.')

    const count = await pool.query<{ count: string }>(
      `SELECT (
         (SELECT count(*) FROM logins WHERE person_id = $1) +
         (SELECT count(*) FROM passkeys WHERE person_id = $1)
       )::text AS count`,
      [viewer.personId],
    )

    if (Number(count.rows[0]?.count ?? 0) <= 1) {
      throw new HttpError(400, 'One login must stay. Link another before unlinking this one.')
    }

    const result = await pool.query('DELETE FROM logins WHERE person_id = $1 AND provider = $2', [
      viewer.personId,
      provider,
    ])

    if (result.rowCount === 0) throw new HttpError(404, 'Not found.')

    await record(pool, viewer.personId, 'login.unlink', provider)
    return c.json({ ok: true })
  })

  defineRoute(app, 'GET', '/api/me/passkeys', async (c) => {
    const viewer = c.get('viewer')!
    return c.json({ passkeys: await listPasskeys(pool, viewer.personId) })
  })

  defineRoute(app, 'POST', '/api/me/passkeys/register/start', async (c) => {
    const viewer = c.get('viewer')!
    if (!viewer.recentLogin) {
      throw new HttpError(401, 'Log in again to do this.', 'recent-login')
    }
    if (!services.config.publicUrl) {
      throw new HttpError(503, 'Passkeys need the site address to be set up.', 'login-unavailable')
    }

    const limited = await hit(
      pool,
      `passkey-reg:${viewer.personId}`,
      { limit: 10, windowMs: 60_000 },
      services.now(),
    )
    if (!limited.allowed) throw new HttpError(429, 'Too many requests. Please wait a moment.')

    const body = await readJson(
      c,
      object({ label: text({ min: 0, max: 80 }) }, { optional: ['label'] }),
    )
    const label = body.label?.trim() || 'Passkey'

    const started = await startPasskeyRegistration(pool, {
      personId: viewer.personId,
      displayName: viewer.displayName,
      label,
      publicUrl: services.config.publicUrl,
      now: services.now(),
    })

    setCookie(c, PASSKEY_COOKIE, started.token, passkeyCookie(started.token))
    return c.json({ options: started.options })
  })

  defineRoute(app, 'POST', '/api/me/passkeys/register/finish', async (c) => {
    const viewer = c.get('viewer')!
    if (!viewer.recentLogin) {
      throw new HttpError(401, 'Log in again to do this.', 'recent-login')
    }
    if (!services.config.publicUrl) {
      throw new HttpError(503, 'Passkeys need the site address to be set up.', 'login-unavailable')
    }

    const token = getCookie(c, PASSKEY_COOKIE)
    setCookie(c, PASSKEY_COOKIE, '', clearedCookie())
    if (!token) throw new HttpError(400, 'Passkey setup expired. Try again.')

    let payload: unknown
    try {
      payload = await c.req.json()
    } catch {
      throw new HttpError(400, 'That request could not be read.')
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new HttpError(400, 'That request could not be read.')
    }

    const response = (payload as Record<string, unknown>).response
    if (
      !response ||
      typeof response !== 'object' ||
      Array.isArray(response) ||
      typeof (response as { id?: unknown }).id !== 'string'
    ) {
      throw new HttpError(400, 'Passkey response is missing.')
    }

    let created
    try {
      created = await finishPasskeyRegistration(pool, {
        token,
        personId: viewer.personId,
        response: response as RegistrationResponseJSON,
        publicUrl: services.config.publicUrl,
        now: services.now(),
      })
    } catch (error) {
      console.error('passkey register failed:', error instanceof Error ? error.message : error)
      throw new HttpError(400, 'Could not verify that passkey. Try again.')
    }

    if (!created) throw new HttpError(400, 'Could not verify that passkey. Try again.')

    await record(pool, viewer.personId, 'passkey.add', created.id)
    return c.json({ ok: true, passkey: created })
  })

  defineRoute(app, 'DELETE', '/api/me/passkeys/:id', async (c) => {
    const viewer = c.get('viewer')!
    const id = pathParam(c, 'id')
    if (!id) throw new HttpError(404, 'Not found.')

    const count = await pool.query<{ count: string }>(
      `SELECT (
         (SELECT count(*) FROM logins WHERE person_id = $1) +
         (SELECT count(*) FROM passkeys WHERE person_id = $1)
       )::text AS count`,
      [viewer.personId],
    )

    if (Number(count.rows[0]?.count ?? 0) <= 1) {
      throw new HttpError(400, 'One login must stay. Link another before removing this passkey.')
    }

    const result = await pool.query('DELETE FROM passkeys WHERE id = $1 AND person_id = $2', [
      id,
      viewer.personId,
    ])
    if (result.rowCount === 0) throw new HttpError(404, 'Not found.')

    await record(pool, viewer.personId, 'passkey.remove', id)
    return c.json({ ok: true })
  })

  defineRoute(app, 'GET', '/api/me/accounts', async (c) => {
    const viewer = c.get('viewer')!

    const result = await pool.query<AccountRow>(
      `SELECT tag, name, town_hall, clan_tag, clan_name, rank, primary_account, proven_at
         FROM clash_accounts WHERE person_id = $1 ORDER BY primary_account DESC, proven_at`,
      [viewer.personId],
    )

    const now = services.now()
    const enriched = await Promise.all(
      result.rows.map(async (row) => {
        let meta: PlayerMeta = { clanBadgeUrl: null, leagueName: null, leagueIconUrl: null }
        if (services.clash) {
          const cacheKey = `player-icons:${row.tag}`
          const cached = await readCache<PlayerMeta>(pool, cacheKey).catch(() => null)
          if (cached && isFresh(cached.fetchedAt, PLAYER_ICON_TTL, now)) {
            meta = cached.value
          } else {
            const live = await services.clash.getPlayer(row.tag).catch(() => null)
            if (live) {
              meta = {
                clanBadgeUrl: live.clanBadgeUrl ?? null,
                leagueName: live.leagueName ?? null,
                leagueIconUrl: live.leagueIconUrl ?? null,
              }
              await writeCache(pool, cacheKey, meta).catch(() => undefined)
            } else if (cached) {
              meta = cached.value
            }
          }
        }
        return {
          tag: row.tag,
          name: row.name,
          townHall: row.town_hall,
          clanTag: row.clan_tag,
          clanName: row.clan_name,
          clanBadgeUrl: meta.clanBadgeUrl,
          leagueName: meta.leagueName,
          leagueIconUrl: meta.leagueIconUrl,
          rank: row.rank,
          primary: row.primary_account,
          provenAt: new Date(row.proven_at).toISOString(),
        }
      }),
    )

    return c.json({ accounts: enriched })
  })

  defineRoute(app, 'POST', '/api/me/accounts', async (c) => {
    const viewer = c.get('viewer')!
    const body = await readJson(c, accountBody)
    const tag = normaliseTag(body.tag)

    if (!tag) throw new HttpError(400, 'That player tag is not valid.')
    if (!services.clash) throw new HttpError(503, 'The game is not set up yet.', 'game-unavailable')

    const limited = await hit(
      pool,
      `verify:${viewer.personId}:${tag}`,
      { limit: 5, windowMs: 10 * 60 * 1000 },
      services.now(),
    )
    if (!limited.allowed) throw new HttpError(429, 'Too many tries. Wait ten minutes and try again.')

    const matched = await services.clash.verifyPlayerToken(tag, body.token)
    if (!matched) throw new HttpError(400, 'That token did not match. Get a new one in the game and try again.')

    const owner = await pool.query<{ person_id: string }>(
      'SELECT person_id FROM clash_accounts WHERE tag = $1',
      [tag],
    )
    if (owner.rows[0] && owner.rows[0].person_id !== viewer.personId) {
      throw new HttpError(409, 'This account is linked to another Nations member. Ask a leader for help.')
    }

    const player = await services.clash.getPlayer(tag).catch(() => null)
    const now = services.now()
    const inHome = player?.clanTag ? services.config.homeClanTags.includes(player.clanTag) : false

    const hasPrimary = await pool.query(
      'SELECT 1 FROM clash_accounts WHERE person_id = $1 AND primary_account LIMIT 1',
      [viewer.personId],
    )

    await pool.query(
      `INSERT INTO clash_accounts (tag, person_id, proven_at, name, town_hall, clan_tag, clan_name, rank,
         refreshed_at, primary_account, home_seen_at, home_rank)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $3, $9, $10, $11)
       ON CONFLICT (tag) DO UPDATE SET
         person_id = EXCLUDED.person_id, proven_at = EXCLUDED.proven_at, name = EXCLUDED.name,
         town_hall = EXCLUDED.town_hall, clan_tag = EXCLUDED.clan_tag, clan_name = EXCLUDED.clan_name,
         rank = EXCLUDED.rank, refreshed_at = EXCLUDED.refreshed_at,
         home_seen_at = EXCLUDED.home_seen_at, home_rank = EXCLUDED.home_rank`,
      [
        tag,
        viewer.personId,
        now,
        player?.name ?? null,
        player?.townHall ?? null,
        player?.clanTag ?? null,
        player?.clanName ?? null,
        player?.role ?? null,
        hasPrimary.rowCount === 0,
        inHome ? now : null,
        inHome ? (player?.role ?? null) : null,
      ],
    )

    await record(pool, viewer.personId, 'clash.link', tag)

    return c.json({
      ok: true,
      account: { tag, name: player?.name ?? null, townHall: player?.townHall ?? null },
    })
  })

  defineRoute(app, 'DELETE', '/api/me/accounts/:tag', async (c) => {
    const viewer = c.get('viewer')!
    const tag = normaliseTag(pathParam(c, 'tag'))
    if (!tag) throw new HttpError(404, 'Not found.')

    const result = await pool.query('DELETE FROM clash_accounts WHERE tag = $1 AND person_id = $2', [
      tag,
      viewer.personId,
    ])
    if (result.rowCount === 0) throw new HttpError(404, 'Not found.')

    await pool.query(
      `UPDATE clash_accounts SET primary_account = true
        WHERE tag = (SELECT tag FROM clash_accounts WHERE person_id = $1 ORDER BY proven_at LIMIT 1)
          AND NOT EXISTS (SELECT 1 FROM clash_accounts WHERE person_id = $1 AND primary_account)`,
      [viewer.personId],
    )

    await record(pool, viewer.personId, 'clash.unlink', tag)
    return c.json({ ok: true })
  })

  defineRoute(app, 'PUT', '/api/me/accounts/:tag/primary', async (c) => {
    const viewer = c.get('viewer')!
    const tag = normaliseTag(pathParam(c, 'tag'))
    if (!tag) throw new HttpError(404, 'Not found.')

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const owned = await client.query(
        'SELECT 1 FROM clash_accounts WHERE tag = $1 AND person_id = $2 FOR UPDATE',
        [tag, viewer.personId],
      )
      if (owned.rowCount === 0) throw new HttpError(404, 'Not found.')

      await client.query('UPDATE clash_accounts SET primary_account = false WHERE person_id = $1', [
        viewer.personId,
      ])
      await client.query(
        'UPDATE clash_accounts SET primary_account = true WHERE tag = $1 AND person_id = $2',
        [tag, viewer.personId],
      )
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }

    return c.json({ ok: true })
  })

  defineRoute(app, 'DELETE', '/api/me', async (c) => {
    const viewer = c.get('viewer')!
    if (!viewer.recentLogin) throw new HttpError(401, 'Log in again to do this.', 'recent-login')

    await readJson(c, object({ confirm: choose(['DELETE'] as const) }))

    await record(pool, viewer.personId, 'account.delete', viewer.personId)
    await pool.query('DELETE FROM people WHERE id = $1', [viewer.personId])
    setCookie(c, SESSION_COOKIE, '', clearedCookie())

    return c.json({ ok: true })
  })

  defineRoute(app, 'GET', '/api/notifications', async (c) => {
    const viewer = c.get('viewer')!
    const page = readPage(c.req.query('page'))

    const result = await pool.query<NotificationRow>(
      `SELECT id, kind, body, link, read, created_at FROM notifications
        WHERE person_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [viewer.personId, 21, (page - 1) * 20],
    )

    const unread = await unreadNotifications(pool, viewer.personId)

    return c.json({
      items: result.rows.slice(0, 20).map((row) => ({
        id: row.id,
        kind: row.kind,
        body: row.body,
        link: row.link,
        read: row.read,
        createdAt: new Date(row.created_at).toISOString(),
      })),
      unread,
      page,
      hasMore: result.rows.length > 20,
    })
  })

  defineRoute(app, 'POST', '/api/notifications/read', async (c) => {
    const viewer = c.get('viewer')!
    const body = await readJson(
      c,
      object(
        { all: yesOrNo(), ids: list(text({ min: 1, max: 100 }), { max: 200 }) },
        { optional: ['all', 'ids'] },
      ),
    )

    if (body.all) {
      await pool.query('UPDATE notifications SET read = true WHERE person_id = $1', [viewer.personId])
    } else if (body.ids && body.ids.length > 0) {
      await pool.query(
        'UPDATE notifications SET read = true WHERE person_id = $1 AND id = ANY($2::text[])',
        [viewer.personId, body.ids],
      )
    }

    return c.json({ ok: true })
  })

  defineRoute(app, 'GET', '/api/notifications/settings', async (c) => {
    const viewer = c.get('viewer')!
    return c.json({ settings: await readSettings(pool, viewer.personId) })
  })

  defineRoute(app, 'PUT', '/api/notifications/settings', async (c) => {
    const viewer = c.get('viewer')!
    const body = await readJson(c, object({ kind: choose(KINDS), on: yesOrNo() }))

    await pool.query(
      `INSERT INTO notification_settings (person_id, kind, on_value) VALUES ($1, $2, $3)
       ON CONFLICT (person_id, kind) DO UPDATE SET on_value = EXCLUDED.on_value`,
      [viewer.personId, body.kind, body.on],
    )

    return c.json({ settings: await readSettings(pool, viewer.personId) })
  })

  defineRoute(app, 'GET', '/api/push/key', (c) => {
    if (!services.config.push) throw new HttpError(503, 'Push is not set up yet.', 'push-unavailable')
    return c.json({ key: services.config.push.publicKey })
  })

  defineRoute(app, 'POST', '/api/push/subscriptions', async (c) => {
    const viewer = c.get('viewer')!
    const body = await readJson(c, pushBody)

    if (!body.endpoint.startsWith('https://')) throw new HttpError(400, 'That push address is not valid.')
    if (!pushEndpointAllowed(body.endpoint)) {
      throw new HttpError(400, 'That push service is not on the list.')
    }

    const today = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM push_subscriptions
        WHERE person_id = $1 AND created_at > now() - interval '1 day'`,
      [viewer.personId],
    )

    if (Number(today.rows[0]?.count ?? 0) >= 10) throw new HttpError(429, 'Too many devices today.')

    await pool.query(
      `INSERT INTO push_subscriptions (id, person_id, endpoint, p256dh, auth)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (endpoint) DO UPDATE SET person_id = EXCLUDED.person_id,
         p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [randomUUID(), viewer.personId, body.endpoint, body.keys.p256dh, body.keys.auth],
    )

    return c.json({ ok: true })
  })

  defineRoute(app, 'DELETE', '/api/push/subscriptions', async (c) => {
    const viewer = c.get('viewer')!
    const body = await readJson(c, object({ endpoint: text({ min: 1, max: 1_000 }) }))

    await pool.query('DELETE FROM push_subscriptions WHERE person_id = $1 AND endpoint = $2', [
      viewer.personId,
      body.endpoint,
    ])
    return c.json({ ok: true })
  })

  // S20's tracker waits on T-P9-01; these answer plainly instead of pretending.
  const trackerUnavailable = () => {
    throw new HttpError(503, 'The upgrade tracker is not open yet.', 'tracker-unavailable')
  }

  defineRoute(app, 'GET', '/api/me/villages', () => trackerUnavailable())
  defineRoute(app, 'POST', '/api/me/villages', () => trackerUnavailable())
  defineRoute(app, 'DELETE', '/api/me/villages/:id', () => trackerUnavailable())
  defineRoute(app, 'PUT', '/api/me/villages/:id/items/:item/:copy', () => trackerUnavailable())
  defineRoute(app, 'GET', '/api/me/villages/:id/plan', () => trackerUnavailable())
  defineRoute(app, 'PUT', '/api/me/villages/:id/plan', () => trackerUnavailable())
}

// SECURITY T20: only the real push services are accepted. The site never fetches
// a subscriber's address itself, so this is a write-time allowlist, not SSRF.
export function pushEndpointAllowed(endpoint: string): boolean {
  try {
    const url = new URL(endpoint)
    if (url.protocol !== 'https:') return false

    return (
      url.hostname === 'fcm.googleapis.com' ||
      url.hostname === 'updates.push.services.mozilla.com' ||
      url.hostname === 'push.services.mozilla.com' ||
      url.hostname === 'web.push.apple.com' ||
      url.hostname.endsWith('.notify.windows.com') ||
      url.hostname.endsWith('.push.apple.com')
    )
  } catch {
    return false
  }
}

async function readSettings(pool: Pool, personId: string): Promise<Record<string, boolean>> {  const result = await pool.query<{ kind: string; on_value: boolean }>(
    'SELECT kind, on_value FROM notification_settings WHERE person_id = $1',
    [personId],
  )

  const settings: Record<string, boolean> = Object.fromEntries(KINDS.map((kind) => [kind, true]))
  for (const row of result.rows) settings[row.kind] = row.on_value
  return settings
}

export async function record(
  pool: Pool,
  actorId: string | null,
  action: string,
  target: string | null,
  fields: string[] = [],
): Promise<void> {
  await pool
    .query(
      'INSERT INTO change_record (id, actor_id, action, target, fields) VALUES ($1, $2, $3, $4, $5)',
      [randomUUID(), actorId, action, target, fields],
    )
    .catch(() => {
      // The record is important but must not break the action it describes.
    })
}
