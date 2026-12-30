import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import type { Pool } from 'pg'
import { getCookie, setCookie } from 'hono/cookie'
import type { RegistrationResponseJSON } from '@simplewebauthn/server'
import type { Env } from '../app.ts'
import { ClashUnavailable } from '../clash/client.ts'
import { forPerson, type Queryable } from '../db.ts'
import { defineRoute } from './routes.ts'
import { readJson, SMALL_BODY } from './body.ts'
import { HttpError } from './errors.ts'
import { choose, list, object, text, unknownObject, yesOrNo } from './validate.ts'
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
import { logError } from '../log.ts'
import { isValidPushKeys, pushEndpointAllowed } from '../push.ts'
import { pathParam } from './params.ts'
import { isFresh, readCache, writeCache } from '../data/cache.ts'

export { pushEndpointAllowed }

const PLAYER_ICON_TTL = 10 * 60 * 1000
const MAX_PASSKEYS_PER_PERSON = 20
const MAX_ACCOUNTS_PER_PERSON = 25
const TRANSPORTS = ['ble', 'cable', 'hybrid', 'internal', 'nfc', 'smart-card', 'usb'] as const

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

const passkeyRegisterBody = object({
  response: object(
    {
      id: text({ min: 1, max: 1024, trim: false }),
      rawId: text({ min: 1, max: 1024, trim: false }),
      type: choose(['public-key'] as const),
      authenticatorAttachment: choose(['platform', 'cross-platform'] as const),
      clientExtensionResults: unknownObject(),
      response: object(
        {
          clientDataJSON: text({ min: 1, max: 4096, trim: false }),
          attestationObject: text({ min: 1, max: 12_288, trim: false }),
          transports: list(choose(TRANSPORTS), { max: 8 }),
          publicKeyAlgorithm: text({ max: 32 }),
          publicKey: text({ max: 4096, trim: false }),
          authenticatorData: text({ max: 4096, trim: false }),
        },
        {
          optional: [
            'transports',
            'publicKeyAlgorithm',
            'publicKey',
            'authenticatorData',
          ],
        },
      ),
    },
    { optional: ['rawId', 'type', 'authenticatorAttachment', 'clientExtensionResults', 'response'] },
  ),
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
    const scoped = forPerson(pool, viewer.personId)

    const result = await scoped.query<{ provider: string; created_at: Date }>(
      'SELECT provider, created_at FROM logins WHERE person_id = $1 ORDER BY created_at ASC, provider ASC',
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
    if (provider !== 'discord' && provider !== 'google' && provider !== 'band') {
      throw new HttpError(404, 'Not found.')
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const scoped = forPerson(client, viewer.personId)
      await scoped.query('SELECT 1 FROM people WHERE id = $1 FOR UPDATE')

      const count = await scoped.query<{ count: string }>(
        `SELECT (
           (SELECT count(*) FROM logins WHERE person_id = $1) +
           (SELECT count(*) FROM passkeys WHERE person_id = $1)
         )::text AS count`,
      )

      if (Number(count.rows[0]?.count ?? 0) <= 1) {
        throw new HttpError(400, 'One login must stay. Link another before unlinking this one.')
      }

      const result = await scoped.query(
        'DELETE FROM logins WHERE person_id = $1 AND provider = $2',
        [provider],
      )
      if (result.rowCount === 0) throw new HttpError(404, 'Not found.')

      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }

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

    const existingCount = await forPerson(pool, viewer.personId).query<{ count: string }>(
      'SELECT count(*)::text AS count FROM passkeys WHERE person_id = $1',
    )
    if (Number(existingCount.rows[0]?.count ?? 0) >= MAX_PASSKEYS_PER_PERSON) {
      throw new HttpError(400, 'Remove an unused passkey before adding another.')
    }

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

    const body = await readJson(c, passkeyRegisterBody, SMALL_BODY)
    if (!token) throw new HttpError(400, 'Passkey setup expired. Try again.')
    if (!body.response.response) {
      throw new HttpError(400, 'Passkey response is missing.')
    }

    let created
    try {
      created = await finishPasskeyRegistration(pool, {
        token,
        personId: viewer.personId,
        response: body.response as unknown as RegistrationResponseJSON,
        publicUrl: services.config.publicUrl,
        now: services.now(),
      })
    } catch (error) {
      logError('auth.passkey_register', error, { requestId: c.get('requestId') })
      throw new HttpError(400, 'Could not verify that passkey. Try again.')
    }

    if (!created) throw new HttpError(400, 'Could not verify that passkey. Try again.')

    await record(pool, viewer.personId, 'passkey.add', created.id)
    return c.json({ ok: true, passkey: created })
  })

  defineRoute(app, 'DELETE', '/api/me/passkeys/:id', async (c) => {
    const viewer = c.get('viewer')!
    const id = pathParam(c, 'id')
    if (!id || id.length > 1024) throw new HttpError(404, 'Not found.')

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const scoped = forPerson(client, viewer.personId)
      await scoped.query('SELECT 1 FROM people WHERE id = $1 FOR UPDATE')

      const count = await scoped.query<{ count: string }>(
        `SELECT (
           (SELECT count(*) FROM logins WHERE person_id = $1) +
           (SELECT count(*) FROM passkeys WHERE person_id = $1)
         )::text AS count`,
      )

      if (Number(count.rows[0]?.count ?? 0) <= 1) {
        throw new HttpError(400, 'One login must stay. Link another before removing this passkey.')
      }

      const result = await scoped.query(
        'DELETE FROM passkeys WHERE person_id = $1 AND id = $2',
        [id],
      )
      if (result.rowCount === 0) throw new HttpError(404, 'Not found.')

      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }

    await record(pool, viewer.personId, 'passkey.remove', id)
    return c.json({ ok: true })
  })

  defineRoute(app, 'GET', '/api/me/accounts', async (c) => {
    const viewer = c.get('viewer')!
    const scoped = forPerson(pool, viewer.personId)

    const result = await scoped.query<AccountRow>(
      `SELECT tag, name, town_hall, clan_tag, clan_name, rank, primary_account, proven_at
         FROM clash_accounts WHERE person_id = $1
         ORDER BY primary_account DESC, proven_at ASC, tag ASC
         LIMIT $2`,
      [MAX_ACCOUNTS_PER_PERSON],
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

    const now = services.now()
    const userLimited = await hit(
      pool,
      `verify-user:${viewer.personId}`,
      { limit: 15, windowMs: 10 * 60 * 1000 },
      now,
    )
    if (!userLimited.allowed) {
      throw new HttpError(429, 'Too many tries. Wait ten minutes and try again.')
    }

    const limited = await hit(
      pool,
      `verify:${viewer.personId}:${tag}`,
      { limit: 5, windowMs: 10 * 60 * 1000 },
      now,
    )
    if (!limited.allowed) throw new HttpError(429, 'Too many tries. Wait ten minutes and try again.')

    let matched = false
    try {
      matched = await services.clash.verifyPlayerToken(tag, body.token)
    } catch (error) {
      if (error instanceof ClashUnavailable) {
        throw new HttpError(503, error.message, 'game-unavailable')
      }
      throw error
    }
    if (!matched) {
      throw new HttpError(400, 'That token did not match. Get a new one in the game and try again.')
    }

    const owner = await pool.query<{ person_id: string }>(
      'SELECT person_id FROM clash_accounts WHERE tag = $1',
      [tag],
    )
    if (owner.rows[0] && owner.rows[0].person_id !== viewer.personId) {
      throw new HttpError(409, 'This account is linked to another Nations member. Ask a leader for help.')
    }

    const player = await services.clash.getPlayer(tag).catch(() => null)
    const inHome = player?.clanTag ? services.config.homeClanTags.includes(player.clanTag) : false

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const scoped = forPerson(client, viewer.personId)
      await scoped.query('SELECT 1 FROM people WHERE id = $1 FOR UPDATE')

      const countRes = await scoped.query<{ count: string; already_owned: boolean }>(
        `SELECT count(*)::text AS count,
                bool_or(tag = $2) AS already_owned
           FROM clash_accounts WHERE person_id = $1`,
        [tag],
      )
      const existingCount = Number(countRes.rows[0]?.count ?? 0)
      const alreadyOwned = countRes.rows[0]?.already_owned === true
      if (!alreadyOwned && existingCount >= MAX_ACCOUNTS_PER_PERSON) {
        throw new HttpError(400, 'Too many linked Clash accounts on one profile.')
      }

      const hasPrimary = await scoped.query(
        'SELECT 1 FROM clash_accounts WHERE person_id = $1 AND primary_account LIMIT 1',
      )

      const upserted = await client.query(
        `INSERT INTO clash_accounts (
           tag, person_id, proven_at, name, town_hall, clan_tag, clan_name, rank,
           refreshed_at, primary_account, home_seen_at, home_rank
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $3, $9, $10, $11)
         ON CONFLICT (tag) DO UPDATE SET
           proven_at = EXCLUDED.proven_at,
           name = COALESCE(EXCLUDED.name, clash_accounts.name),
           town_hall = COALESCE(EXCLUDED.town_hall, clash_accounts.town_hall),
           clan_tag = CASE WHEN $12 THEN EXCLUDED.clan_tag ELSE clash_accounts.clan_tag END,
           clan_name = CASE WHEN $12 THEN EXCLUDED.clan_name ELSE clash_accounts.clan_name END,
           rank = CASE WHEN $12 THEN EXCLUDED.rank ELSE clash_accounts.rank END,
           refreshed_at = CASE WHEN $12 THEN EXCLUDED.refreshed_at ELSE clash_accounts.refreshed_at END,
           home_seen_at = CASE
             WHEN $12 AND EXCLUDED.home_seen_at IS NOT NULL THEN EXCLUDED.home_seen_at
             ELSE clash_accounts.home_seen_at
           END,
           home_rank = CASE
             WHEN $12 AND EXCLUDED.home_seen_at IS NOT NULL THEN EXCLUDED.home_rank
             ELSE clash_accounts.home_rank
           END
         WHERE clash_accounts.person_id = EXCLUDED.person_id`,
        [
          tag,
          viewer.personId,
          now,
          player?.name ?? null,
          player?.townHall ?? null,
          player?.clanTag ?? null,
          player?.clanName ?? null,
          player?.role ?? null,
          !alreadyOwned && hasPrimary.rowCount === 0,
          inHome ? now : null,
          inHome ? (player?.role ?? null) : null,
          player !== null,
        ],
      )

      if (upserted.rowCount === 0) {
        throw new HttpError(
          409,
          'This account is linked to another Nations member. Ask a leader for help.',
        )
      }

      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }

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

    const scoped = forPerson(pool, viewer.personId)
    const result = await scoped.query(
      'DELETE FROM clash_accounts WHERE person_id = $1 AND tag = $2',
      [tag],
    )
    if (result.rowCount === 0) throw new HttpError(404, 'Not found.')

    await scoped.query(
      `UPDATE clash_accounts SET primary_account = true
        WHERE person_id = $1
          AND tag = (SELECT tag FROM clash_accounts WHERE person_id = $1 ORDER BY proven_at ASC, tag ASC LIMIT 1)
          AND NOT EXISTS (SELECT 1 FROM clash_accounts WHERE person_id = $1 AND primary_account)`,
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
      const scoped = forPerson(client, viewer.personId)
      await scoped.query('SELECT 1 FROM people WHERE id = $1 FOR UPDATE')
      const owned = await scoped.query(
        'SELECT 1 FROM clash_accounts WHERE person_id = $1 AND tag = $2 FOR UPDATE',
        [tag],
      )
      if (owned.rowCount === 0) throw new HttpError(404, 'Not found.')

      await scoped.query('UPDATE clash_accounts SET primary_account = false WHERE person_id = $1')
      await scoped.query(
        'UPDATE clash_accounts SET primary_account = true WHERE person_id = $1 AND tag = $2',
        [tag],
      )
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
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
    await forPerson(pool, viewer.personId).query('DELETE FROM people WHERE id = $1')
    setCookie(c, SESSION_COOKIE, '', clearedCookie())

    return c.json({ ok: true })
  })

  defineRoute(app, 'GET', '/api/notifications', async (c) => {
    const viewer = c.get('viewer')!
    const page = readPage(c.req.query('page'))
    const scoped = forPerson(pool, viewer.personId)

    const result = await scoped.query<NotificationRow>(
      `SELECT id, kind, body, link, read, created_at FROM notifications
        WHERE person_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
      [21, (page - 1) * 20],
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
    const scoped = forPerson(pool, viewer.personId)
    const body = await readJson(
      c,
      object(
        { all: yesOrNo(), ids: list(text({ min: 1, max: 100 }), { max: 200 }) },
        { optional: ['all', 'ids'] },
      ),
    )

    if (body.all) {
      await scoped.query('UPDATE notifications SET read = true WHERE person_id = $1')
    } else if (body.ids && body.ids.length > 0) {
      await scoped.query(
        'UPDATE notifications SET read = true WHERE person_id = $1 AND id = ANY($2::text[])',
        [body.ids],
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

    await forPerson(pool, viewer.personId).query(
      `INSERT INTO notification_settings (person_id, kind, on_value) VALUES ($1, $2, $3)
       ON CONFLICT (person_id, kind) DO UPDATE SET on_value = EXCLUDED.on_value`,
      [body.kind, body.on],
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

    if (!body.endpoint.startsWith('https://')) {
      throw new HttpError(400, 'That push address is not valid.')
    }
    if (!pushEndpointAllowed(body.endpoint)) {
      throw new HttpError(400, 'That push service is not on the list.')
    }
    if (!isValidPushKeys(body.keys.p256dh, body.keys.auth)) {
      throw new HttpError(400, 'Those push encryption keys are not valid.')
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const scoped = forPerson(client, viewer.personId)
      await scoped.query('SELECT 1 FROM people WHERE id = $1 FOR UPDATE')

      const today = await scoped.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM push_subscriptions
          WHERE person_id = $1 AND created_at > now() - interval '1 day'`,
      )

      if (Number(today.rows[0]?.count ?? 0) >= 10) {
        throw new HttpError(429, 'Too many devices today.')
      }

      const upserted = await client.query<{ id: string }>(
        `INSERT INTO push_subscriptions (id, person_id, endpoint, p256dh, auth)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (endpoint) DO UPDATE SET
           person_id = EXCLUDED.person_id,
           p256dh = EXCLUDED.p256dh,
           auth = EXCLUDED.auth
         RETURNING id`,
        [randomUUID(), viewer.personId, body.endpoint, body.keys.p256dh, body.keys.auth],
      )

      const subscriptionId = upserted.rows[0]?.id
      if (subscriptionId) {
        // Clear any pending push deliveries queued for a previous account on
        // this shared browser endpoint.
        await client.query(
          `DELETE FROM push_deliveries d
            USING notifications n
            WHERE d.subscription_id = $1
              AND d.notification_id = n.id
              AND n.person_id <> $2`,
          [subscriptionId, viewer.personId],
        )
      }

      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }

    return c.json({ ok: true })
  })

  defineRoute(app, 'DELETE', '/api/push/subscriptions', async (c) => {
    const viewer = c.get('viewer')!
    const body = await readJson(c, object({ endpoint: text({ min: 1, max: 1_000 }) }))

    await forPerson(pool, viewer.personId).query(
      'DELETE FROM push_subscriptions WHERE person_id = $1 AND endpoint = $2',
      [body.endpoint],
    )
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

async function readSettings(
  pool: Queryable,
  personId: string,
): Promise<Record<string, boolean>> {
  const result = await forPerson(pool, personId).query<{ kind: string; on_value: boolean }>(
    'SELECT kind, on_value FROM notification_settings WHERE person_id = $1',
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
