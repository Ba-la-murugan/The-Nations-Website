import { randomUUID } from 'node:crypto'
import type { Context, Hono } from 'hono'
import type { Pool } from 'pg'
import { getCookie, setCookie } from 'hono/cookie'
import type {
  AuthenticationExtensionsClientOutputs,
  AuthenticationResponseJSON,
} from '@simplewebauthn/server'
import type { Env } from '../app.ts'
import { forPerson, withTransaction } from '../db.ts'
import { defineRoute } from './routes.ts'
import { readJson, SMALL_BODY } from './body.ts'
import { HttpError } from './errors.ts'
import { hit, LIMITS } from './rate-limit.ts'
import { choose, object, text, unknownObject, yesOrNo } from './validate.ts'
import {
  consumeAttempt,
  finishAttempt,
  safeReturnPath,
  startAttempt,
  type Provider,
} from '../auth/oauth.ts'
import { finishPasskeyLogin, startPasskeyLogin } from '../auth/passkeys.ts'
import {
  SESSION_COOKIE,
  LOGIN_COOKIE,
  PASSKEY_COOKIE,
  clearedCookie,
  createSession,
  endAllSessions,
  endSession,
  loginCookie,
  passkeyCookie,
  sessionCookie,
} from '../auth/sessions.ts'
import { logError } from '../log.ts'
import type { Services } from '../services.ts'

const startOAuthBody = object(
  {
    return: text({ max: 300, trim: false }),
    link: yesOrNo(),
  },
  { optional: ['return', 'link'] },
)

const passkeyLoginBody = object(
  {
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
            authenticatorData: text({ min: 1, max: 4096, trim: false }),
            signature: text({ min: 1, max: 2048, trim: false }),
            userHandle: text({ min: 0, max: 1024, trim: false }),
          },
          { optional: ['userHandle'] },
        ),
      },
      { optional: ['authenticatorAttachment', 'clientExtensionResults'] },
    ),
    returnPath: text({ max: 300, trim: false }),
  },
  { optional: ['returnPath'] },
)

function toClientExtensions(raw?: Record<string, unknown>): AuthenticationExtensionsClientOutputs {
  if (!raw) return {}
  const out: AuthenticationExtensionsClientOutputs = {}
  if (typeof raw.appid === 'boolean') out.appid = raw.appid
  if (typeof raw.hmacCreateSecret === 'boolean') out.hmacCreateSecret = raw.hmacCreateSecret
  if (typeof raw.credProps === 'object' && raw.credProps !== null && !Array.isArray(raw.credProps)) {
    const rk = (raw.credProps as Record<string, unknown>).rk
    if (typeof rk === 'boolean') out.credProps = { rk }
  }
  return out
}

class OAuthTransactionAbort extends Error {
  readonly redirectTo: string
  constructor(redirectTo: string) {
    super(redirectTo)
    this.redirectTo = redirectTo
  }
}

function providerOf(value: string | undefined): Provider {
  if (value === 'discord' || value === 'google' || value === 'band') return value
  throw new HttpError(404, 'Not found.')
}

function clientFor(services: Services, provider: Provider) {
  const client =
    provider === 'discord'
      ? services.config.discord
      : provider === 'google'
        ? services.config.google
        : services.config.band
  if (!client) throw new HttpError(503, 'That login is not set up yet.', 'login-unavailable')
  return client
}

function assertSameOriginNavigation(c: Context<Env>, publicUrl: string | null): void {
  const fetchSite = c.req.header('sec-fetch-site')?.toLowerCase()
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    throw new HttpError(403, 'That request did not come from the site.')
  }

  const referer = c.req.header('referer')
  if (publicUrl && referer) {
    let refererOrigin = ''
    try {
      refererOrigin = new URL(referer).origin
    } catch {
      throw new HttpError(403, 'That request did not come from the site.')
    }
    if (refererOrigin !== new URL(publicUrl).origin) {
      throw new HttpError(403, 'That request did not come from the site.')
    }
  }
}

async function beginOAuth(
  c: Context<Env>,
  pool: Pool,
  services: Services,
  options: { returnRaw: string | undefined; link: boolean },
) {
  const provider = providerOf(c.req.param('provider'))
  const client = clientFor(services, provider)
  const viewer = c.get('viewer')

  if (!services.config.publicUrl) {
    throw new HttpError(503, 'Login needs the site address to be set up.', 'login-unavailable')
  }

  if (options.link && !viewer) throw new HttpError(401, 'Please log in.')
  if (options.link && viewer && !viewer.recentLogin) {
    throw new HttpError(401, 'Log in again to do this.', 'recent-login')
  }

  const now = services.now()

  // S17: login starts are 10 a minute per IP address, plus per-user when linking.
  const limited = await hit(pool, `login:${c.get('ip')}`, LIMITS.login, now)
  if (!limited.allowed) throw new HttpError(429, 'Too many logins. Wait a moment and try again.')

  if (options.link && viewer) {
    const linkLimited = await hit(pool, `login-link:${viewer.personId}`, LIMITS.login, now)
    if (!linkLimited.allowed) {
      throw new HttpError(429, 'Too many logins. Wait a moment and try again.')
    }
  }

  const started = await startAttempt(pool, {
    provider,
    client,
    purpose: options.link ? 'link' : 'login',
    returnPath: safeReturnPath(options.returnRaw),
    personId: options.link ? (viewer?.personId ?? null) : null,
    publicUrl: services.config.publicUrl,
    now,
  })

  setCookie(c, LOGIN_COOKIE, started.id, loginCookie(started.id))
  return started
}

function clearAuthCookies(c: Context<Env>): void {
  setCookie(c, SESSION_COOKIE, '', clearedCookie())
  setCookie(c, LOGIN_COOKIE, '', clearedCookie())
  setCookie(c, PASSKEY_COOKIE, '', clearedCookie())
}

export function registerAuthRoutes(app: Hono<Env>, pool: Pool, services: Services): void {
  // Static auth routes must be registered before parameterized /api/auth/:provider/*
  // routes so Hono does not match :provider = "passkey" on POST /api/auth/passkey/start.
  defineRoute(app, 'POST', '/api/auth/passkey/start', async (c) => {
    if (!services.config.publicUrl) {
      throw new HttpError(503, 'Login needs the site address to be set up.', 'login-unavailable')
    }

    const limited = await hit(pool, `login:${c.get('ip')}`, LIMITS.login, services.now())
    if (!limited.allowed) throw new HttpError(429, 'Too many logins. Wait a moment and try again.')

    const started = await startPasskeyLogin(pool, {
      publicUrl: services.config.publicUrl,
      now: services.now(),
    })

    setCookie(c, PASSKEY_COOKIE, started.token, passkeyCookie(started.token))
    return c.json({ options: started.options })
  })

  defineRoute(app, 'POST', '/api/auth/passkey/finish', async (c) => {
    if (!services.config.publicUrl) {
      throw new HttpError(503, 'Login needs the site address to be set up.', 'login-unavailable')
    }

    const now = services.now()
    const limited = await hit(pool, `login:${c.get('ip')}`, LIMITS.login, now)
    if (!limited.allowed) throw new HttpError(429, 'Too many logins. Wait a moment and try again.')

    const token = getCookie(c, PASSKEY_COOKIE)
    setCookie(c, PASSKEY_COOKIE, '', clearedCookie())

    const body = await readJson(c, passkeyLoginBody, SMALL_BODY)
    if (!token) throw new HttpError(401, 'Passkey sign-in did not work. Try again.')

    const credLimit = await hit(
      pool,
      `passkey-cred:${body.response.id.slice(0, 128)}`,
      LIMITS.login,
      now,
    )
    if (!credLimit.allowed) {
      throw new HttpError(429, 'Too many logins. Wait a moment and try again.')
    }

    const authenticationResponse: AuthenticationResponseJSON = {
      id: body.response.id,
      rawId: body.response.rawId,
      type: body.response.type,
      response: body.response.response,
      clientExtensionResults: toClientExtensions(body.response.clientExtensionResults),
      ...(body.response.authenticatorAttachment
        ? { authenticatorAttachment: body.response.authenticatorAttachment }
        : {}),
    }

    let matched: { personId: string; passkeyId: string } | null = null
    try {
      matched = await finishPasskeyLogin(pool, {
        token,
        response: authenticationResponse,
        publicUrl: services.config.publicUrl,
        now,
      })
    } catch (error) {
      logError('auth.passkey_login', error, { requestId: c.get('requestId') })
      throw new HttpError(401, 'Passkey sign-in did not work. Try again.')
    }

    if (!matched) throw new HttpError(401, 'Passkey sign-in did not work. Try again.')

    const previous = getCookie(c, SESSION_COOKIE)
    if (previous) await endSession(pool, previous)

    const sessionToken = await createSession(pool, matched.personId, 'passkey', false, now)
    setCookie(c, SESSION_COOKIE, sessionToken, sessionCookie(sessionToken))

    return c.json({ ok: true, redirect: safeReturnPath(body.returnPath) })
  })

  defineRoute(app, 'POST', '/api/auth/logout', async (c) => {
    const token = getCookie(c, SESSION_COOKIE)
    if (token) await endSession(pool, token)

    clearAuthCookies(c)
    return c.json({ ok: true })
  })

  defineRoute(app, 'POST', '/api/auth/logout-everywhere', async (c) => {
    const viewer = c.get('viewer')
    if (!viewer) throw new HttpError(401, 'Please log in.')

    await endAllSessions(pool, viewer.personId)
    await forPerson(pool, viewer.personId).query(
      'DELETE FROM push_subscriptions WHERE person_id = $1',
    )
    clearAuthCookies(c)
    return c.json({ ok: true })
  })

  defineRoute(app, 'GET', '/api/auth/:provider/start', async (c) => {
    assertSameOriginNavigation(c, services.config.publicUrl)
    if (c.req.query('link') !== undefined) {
      throw new HttpError(405, 'Use POST to link another login.')
    }
    const started = await beginOAuth(c, pool, services, {
      returnRaw: c.req.query('return'),
      link: false,
    })
    return c.redirect(started.url)
  })

  defineRoute(app, 'POST', '/api/auth/:provider/start', async (c) => {
    const body = await readJson(c, startOAuthBody, SMALL_BODY)
    const started = await beginOAuth(c, pool, services, {
      returnRaw: body.return,
      link: body.link === true,
    })
    return c.json({ url: started.url })
  })

  defineRoute(app, 'GET', '/api/auth/:provider/callback', async (c) => {
    const provider = providerOf(c.req.param('provider'))
    const client = clientFor(services, provider)
    const publicUrl = services.config.publicUrl
    const id = getCookie(c, LOGIN_COOKIE)
    const code = c.req.query('code')
    const state = c.req.query('state')
    const now = services.now()

    if (!publicUrl) return c.redirect('/login?error=1')

    const limited = await hit(pool, `login-cb:${c.get('ip')}`, LIMITS.login, now)
    if (!limited.allowed) return c.redirect('/login?error=1')

    // Discord and Google echo state; BAND's documented redirect carries only the code,
    // so there the HttpOnly attempt cookie is the only binding (DEVIATIONS D-20).
    if (!id || !code || ((provider === 'discord' || provider === 'google') && !state)) {
      return c.redirect('/login?error=1')
    }

    setCookie(c, LOGIN_COOKIE, '', clearedCookie())

    const attempt = await consumeAttempt(pool, { id, provider, state: state ?? null, now })
    if (!attempt) return c.redirect('/login?error=1')

    // Linking a second sign-in requires the same active session that started
    // the link flow (recentLogin was enforced when the 10-minute attempt was
    // created on POST /start, so crossing the 10-minute boundary mid-redirect
    // still completes cleanly).
    if (attempt.purpose === 'link') {
      const viewer = c.get('viewer')
      if (!attempt.person_id || !viewer || viewer.personId !== attempt.person_id) {
        return c.redirect('/login?error=1')
      }
    }

    let profile
    try {
      profile = await finishAttempt({
        provider,
        client,
        attempt,
        code,
        publicUrl,
        fetchImpl: services.fetchImpl,
        now,
      })
    } catch (error) {
      logError('auth.oauth_callback', error, { requestId: c.get('requestId'), provider })
      return c.redirect('/login?error=1')
    }

    let personId = ''

    try {
      personId = await withTransaction(pool, async (dbClient) => {
        let resolvedPersonId = ''
        let linkConflict = false

        const existing = await dbClient.query<{ person_id: string }>(
          'SELECT person_id FROM logins WHERE provider = $1 AND provider_user_id = $2 FOR UPDATE',
          [provider, profile.providerUserId],
        )

        if (attempt.purpose === 'link') {
          resolvedPersonId = attempt.person_id ?? ''
          const owner = existing.rows[0]?.person_id
          if (owner && owner !== resolvedPersonId) {
            linkConflict = true
          } else {
            const sameProvider = await dbClient.query<{ provider_user_id: string }>(
              'SELECT provider_user_id FROM logins WHERE person_id = $1 AND provider = $2 FOR UPDATE',
              [resolvedPersonId, provider],
            )
            if (
              sameProvider.rows[0] &&
              sameProvider.rows[0].provider_user_id !== profile.providerUserId
            ) {
              linkConflict = true
            } else {
              const upserted = await dbClient.query(
                `INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, $2, $3)
                 ON CONFLICT (provider, provider_user_id) DO UPDATE SET person_id = EXCLUDED.person_id
                 WHERE logins.person_id = EXCLUDED.person_id`,
                [resolvedPersonId, provider, profile.providerUserId],
              )
              if (upserted.rowCount === 0) linkConflict = true
            }
          }
        } else if (existing.rows[0]) {
          resolvedPersonId = existing.rows[0].person_id
        } else {
          resolvedPersonId = randomUUID()
          await dbClient.query(
            'INSERT INTO people (id, display_name, picture_url) VALUES ($1, $2, $3)',
            [resolvedPersonId, profile.name, profile.pictureUrl],
          )
          const inserted = await dbClient.query<{ person_id: string }>(
            `INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, $2, $3)
             ON CONFLICT (provider, provider_user_id) DO NOTHING
             RETURNING person_id`,
            [resolvedPersonId, provider, profile.providerUserId],
          )
          if (inserted.rowCount === 0) {
            await dbClient.query('DELETE FROM people WHERE id = $1', [resolvedPersonId])
            const winner = await dbClient.query<{ person_id: string }>(
              'SELECT person_id FROM logins WHERE provider = $1 AND provider_user_id = $2',
              [provider, profile.providerUserId],
            )
            resolvedPersonId = winner.rows[0]?.person_id ?? ''
          }
        }

        if (linkConflict || !resolvedPersonId) {
          throw new OAuthTransactionAbort(
            linkConflict ? '/login?error=1&reason=linked' : '/login?error=1',
          )
        }

        if (attempt.purpose === 'link') {
          await dbClient.query(
            `UPDATE people
                SET display_name = COALESCE(NULLIF(BTRIM(display_name), ''), $2),
                    picture_url = COALESCE(NULLIF(BTRIM(picture_url), ''), $3)
              WHERE id = $1`,
            [resolvedPersonId, profile.name, profile.pictureUrl],
          )
        } else {
          await dbClient.query(
            'UPDATE people SET display_name = $2, picture_url = $3 WHERE id = $1',
            [resolvedPersonId, profile.name, profile.pictureUrl],
          )
        }

        return resolvedPersonId
      })
    } catch (error) {
      if (error instanceof OAuthTransactionAbort) {
        return c.redirect(error.redirectTo)
      }
      logError('auth.oauth_save', error, { requestId: c.get('requestId'), provider })
      return c.redirect('/login?error=1')
    }

    // Preserve the active session (including discordTwoFactor) when linking a
    // second provider; create a fresh session on every sign-in (S4, S5).
    if (attempt.purpose !== 'link') {
      const previous = getCookie(c, SESSION_COOKIE)
      if (previous) await endSession(pool, previous)

      const token = await createSession(pool, personId, provider, profile.discordTwoFactor, now)
      setCookie(c, SESSION_COOKIE, token, sessionCookie(token))
    }

    return c.redirect(safeReturnPath(attempt.return_path ?? undefined))
  })
}
