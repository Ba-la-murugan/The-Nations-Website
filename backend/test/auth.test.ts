import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import type { Pool } from 'pg'
import { createApp } from '../src/app.ts'
import { migrate } from '../src/migrations.ts'
import { createTestPool, emptyDatabase } from './helpers.ts'

let pool: Pool

const DISCORD = { clientId: 'client-id', clientSecret: 'client-secret' }

beforeAll(async () => {
  pool = createTestPool()
  await emptyDatabase(pool)
  await migrate(pool)
})

beforeEach(async () => {
  await pool.query('TRUNCATE people, sessions, logins, login_attempts, rate_limits CASCADE')
})

afterAll(async () => {
  await pool.end()
})

function app() {
  const fetchImpl = (async (url: string | URL | Request) => {
    const target = String(url)

    if (target.includes('/oauth2/token')) {
      return new Response(JSON.stringify({ access_token: 'token' }), { status: 200 })
    }

    if (target.includes('/users/@me')) {
      return new Response(
        JSON.stringify({ id: 'discord-1', username: 'ada', global_name: 'Ada', avatar: 'abc', mfa_enabled: true }),
        { status: 200 },
      )
    }

    return new Response('{}', { status: 404 })
  }) as typeof fetch

  return createApp(pool, {
    servePages: false,
    config: { publicUrl: 'https://thenations.test', discord: DISCORD },
    fetchImpl,
  })
}

function cookieValue(setCookie: string | null, name: string): string | null {
  if (!setCookie) return null
  const match = new RegExp(`${name}=([^;]+)`).exec(setCookie)
  return match ? match[1] : null
}

test('a login starts at the provider with state and PKCE, then makes a person and a session', async () => {
  const instance = app()

  const start = await instance.request('/api/auth/discord/start?return=%2Fapp%2Fprofile')
  expect(start.status).toBe(302)

  const location = new URL(start.headers.get('location') ?? '')
  expect(location.origin + location.pathname).toBe('https://discord.com/oauth2/authorize')
  expect(location.searchParams.get('state')).toBeTruthy()
  expect(location.searchParams.get('code_challenge_method')).toBe('S256')
  expect(location.searchParams.get('redirect_uri')).toBe('https://thenations.test/api/auth/discord/callback')

  const attemptCookie = cookieValue(start.headers.get('set-cookie'), 'tn_login') ??
    cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')
  expect(attemptCookie).toBeTruthy()

  const callback = await instance.request(
    `/api/auth/discord/callback?code=abc&state=${encodeURIComponent(location.searchParams.get('state') ?? '')}`,
    { headers: { Cookie: `__Host-tn_login=${attemptCookie}` } },
  )

  expect(callback.status).toBe(302)
  expect(callback.headers.get('location')).toBe('/app/profile')

  const sessionCookie = cookieValue(callback.headers.get('set-cookie'), '__Host-tn_session')
  expect(sessionCookie).toBeTruthy()

  const me = await instance.request('/api/me', { headers: { Cookie: `__Host-tn_session=${sessionCookie}` } })
  expect(await me.json()).toMatchObject({
    loggedIn: true,
    displayName: 'Ada',
    level: 'guest',
    discordTwoFactor: true,
  })

  const people = await pool.query('SELECT count(*)::int AS count FROM people')
  expect(people.rows[0].count).toBe(1)
})

test('a login with the wrong state is refused and no person is made', async () => {
  const instance = app()
  const start = await instance.request('/api/auth/discord/start')
  const attemptCookie = cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')

  const callback = await instance.request('/api/auth/discord/callback?code=abc&state=wrong', {
    headers: { Cookie: `__Host-tn_login=${attemptCookie}` },
  })

  expect(callback.status).toBe(302)
  expect(callback.headers.get('location')).toBe('/login?error=1')

  const people = await pool.query('SELECT count(*)::int AS count FROM people')
  expect(people.rows[0].count).toBe(0)
})

test('a login that is not set up answers plainly instead of redirecting', async () => {
  const instance = createApp(pool, { servePages: false, config: { publicUrl: 'https://thenations.test' } })
  const response = await instance.request('/api/auth/google/start')
  expect(response.status).toBe(503)
  expect(await response.json()).toMatchObject({ reason: 'login-unavailable' })
})

test('logging out ends the session', async () => {
  const instance = app()
  const start = await instance.request('/api/auth/discord/start')
  const state = new URL(start.headers.get('location') ?? '').searchParams.get('state') ?? ''
  const attemptCookie = cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')

  const callback = await instance.request(`/api/auth/discord/callback?code=abc&state=${encodeURIComponent(state)}`, {
    headers: { Cookie: `__Host-tn_login=${attemptCookie}` },
  })
  const session = cookieValue(callback.headers.get('set-cookie'), '__Host-tn_session')

  const logout = await instance.request('/api/auth/logout', {
    method: 'POST',
    headers: { Cookie: `__Host-tn_session=${session}`, Origin: 'https://thenations.test' },
  })
  expect(logout.status).toBe(200)

  const me = await instance.request('/api/me', { headers: { Cookie: `__Host-tn_session=${session}` } })
  expect(await me.json()).toMatchObject({ loggedIn: false })
})
