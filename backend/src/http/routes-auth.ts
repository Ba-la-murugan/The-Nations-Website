import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import type { Pool } from 'pg'
import { getCookie, setCookie } from 'hono/cookie'
import type { Env } from '../app.ts'
import { defineRoute } from './routes.ts'
import { HttpError } from './errors.ts'
import { hit, LIMITS } from './rate-limit.ts'
import { consumeAttempt, finishAttempt, safeReturnPath, startAttempt, type Provider } from '../auth/oauth.ts'
import {
  SESSION_COOKIE,
  LOGIN_COOKIE,
  clearedCookie,
  createSession,
  endAllSessions,
  endSession,
  loginCookie,
  sessionCookie,
} from '../auth/sessions.ts'
import type { Services } from '../services.ts'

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


export function registerAuthRoutes(app: Hono<Env>, pool: Pool, services: Services): void {
  defineRoute(app, 'GET', '/api/auth/:provider/start', async (c) => {
    const provider = providerOf(c.req.param('provider'))
    const client = clientFor(services, provider)
    const viewer = c.get('viewer')
    const link = c.req.query('link') === '1'

    if (!services.config.publicUrl) {
      throw new HttpError(503, 'Login needs the site address to be set up.', 'login-unavailable')
    }

    if (link && !viewer) throw new HttpError(401, 'Please log in.')
    if (link && viewer && !viewer.recentLogin) {
      throw new HttpError(401, 'Log in again to do this.', 'recent-login')
    }

    // S17: login starts are 10 a minute per IP address.
    const limited = await hit(pool, `login:${c.get('ip')}`, LIMITS.login, services.now())
    if (!limited.allowed) throw new HttpError(429, 'Too many logins. Wait a moment and try again.')

    const started = await startAttempt(pool, {
      provider,
      client,
      purpose: link ? 'link' : 'login',
      returnPath: safeReturnPath(c.req.query('return')),
      personId: link ? (viewer?.personId ?? null) : null,
      publicUrl: services.config.publicUrl,
      now: services.now(),
    })

    setCookie(c, LOGIN_COOKIE, started.id, loginCookie(started.id))
    return c.redirect(started.url)
  })

  defineRoute(app, 'GET', '/api/auth/:provider/callback', async (c) => {
    const provider = providerOf(c.req.param('provider'))
    const client = clientFor(services, provider)
    const id = getCookie(c, LOGIN_COOKIE)
    const code = c.req.query('code')
    const state = c.req.query('state')
    const now = services.now()

    // Discord and Google echo state; BAND's documented redirect carries only the code,
    // so there the HttpOnly attempt cookie is the only binding (DEVIATIONS D-11).
    if (!id || !code || ((provider === 'discord' || provider === 'google') && !state)) {
      return c.redirect('/login?error=1')
    }

    setCookie(c, LOGIN_COOKIE, '', clearedCookie())

    const attempt = await consumeAttempt(pool, { id, provider, state: state ?? null, now })
    if (!attempt) return c.redirect('/login?error=1')

    let profile
    try {
      profile = await finishAttempt({
        provider,
        client,
        attempt,
        code,
        publicUrl: services.config.publicUrl ?? new URL(c.req.url).origin,
        fetchImpl: services.fetchImpl,
        now,
      })
    } catch (error) {
      // The answer stays generic; the log says which step failed (SEC-K).
      console.error('login failed:', error instanceof Error ? error.message : error)
      return c.redirect('/login?error=1')
    }

    const existing = await pool.query<{ person_id: string }>(
      'SELECT person_id FROM logins WHERE provider = $1 AND provider_user_id = $2',
      [provider, profile.providerUserId],
    )

    let personId: string

    if (attempt.purpose === 'link') {
      personId = attempt.person_id ?? ''
      if (!personId) return c.redirect('/login?error=1')

      const owner = existing.rows[0]?.person_id
      if (owner && owner !== personId) {
        return c.redirect('/login?error=1&reason=linked')
      }

      await pool.query(
        `INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, $2, $3)
         ON CONFLICT (provider, provider_user_id) DO UPDATE SET person_id = EXCLUDED.person_id`,
        [personId, provider, profile.providerUserId],
      )
    } else if (existing.rows[0]) {
      personId = existing.rows[0].person_id
    } else {
      personId = randomUUID()
      await pool.query('INSERT INTO people (id, display_name, picture_url) VALUES ($1, $2, $3)', [
        personId,
        profile.name,
        profile.pictureUrl,
      ])
      await pool.query('INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, $2, $3)', [
        personId,
        provider,
        profile.providerUserId,
      ])
    }

    await pool.query('UPDATE people SET display_name = $2, picture_url = $3 WHERE id = $1', [
      personId,
      profile.name,
      profile.pictureUrl,
    ])

    // Every login makes a new session (S4, S5).
    const previous = getCookie(c, SESSION_COOKIE)
    if (previous) await endSession(pool, previous)

    const token = await createSession(pool, personId, provider, profile.discordTwoFactor, now)
    setCookie(c, SESSION_COOKIE, token, sessionCookie(token))

    return c.redirect(safeReturnPath(attempt.return_path ?? undefined))
  })

  defineRoute(app, 'POST', '/api/auth/logout', async (c) => {
    const token = getCookie(c, SESSION_COOKIE)
    if (token) await endSession(pool, token)

    setCookie(c, SESSION_COOKIE, '', clearedCookie())
    return c.json({ ok: true })
  })

  defineRoute(app, 'POST', '/api/auth/logout-everywhere', async (c) => {
    const viewer = c.get('viewer')
    if (!viewer) throw new HttpError(401, 'Please log in.')

    await endAllSessions(pool, viewer.personId)
    setCookie(c, SESSION_COOKIE, '', clearedCookie())
    return c.json({ ok: true })
  })

}
