import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { createApp } from '../src/app.ts'
import { migrate } from '../src/migrations.ts'
import { createSession } from '../src/auth/sessions.ts'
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

test('a second login is linked, and a login that belongs to someone else is refused', async () => {
  const instance = app()

  const first = randomUUID()
  await pool.query('INSERT INTO people (id, display_name) VALUES ($1, $2)', [first, 'Link One'])
  await pool.query("INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'google', 'g-1')", [first])
  const firstSession = await createSession(pool, first, 'google', false)

  const start = await instance.request('/api/auth/discord/start?link=1', {
    headers: { Cookie: `__Host-tn_session=${firstSession}` },
  })
  expect(start.status).toBe(302)
  const state = new URL(start.headers.get('location') ?? '').searchParams.get('state') ?? ''
  const attempt = cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')

  const linked = await instance.request(`/api/auth/discord/callback?code=abc&state=${encodeURIComponent(state)}`, {
    headers: { Cookie: `__Host-tn_login=${attempt}` },
  })
  expect(linked.headers.get('location')).toBe('/app')

  const logins = await pool.query('SELECT provider FROM logins WHERE person_id = $1 ORDER BY provider', [first])
  expect(logins.rows.map((row) => row.provider)).toEqual(['discord', 'google'])

  // A second person cannot link the same Discord account.
  const second = randomUUID()
  await pool.query('INSERT INTO people (id, display_name) VALUES ($1, $2)', [second, 'Link Two'])
  await pool.query("INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'google', 'g-2')", [second])
  const secondSession = await createSession(pool, second, 'google', false)

  const startTwo = await instance.request('/api/auth/discord/start?link=1', {
    headers: { Cookie: `__Host-tn_session=${secondSession}` },
  })
  const stateTwo = new URL(startTwo.headers.get('location') ?? '').searchParams.get('state') ?? ''
  const attemptTwo = cookieValue(startTwo.headers.get('set-cookie'), '__Host-tn_login')

  const refused = await instance.request(
    `/api/auth/discord/callback?code=abc&state=${encodeURIComponent(stateTwo)}`,
    { headers: { Cookie: `__Host-tn_login=${attemptTwo}` } },
  )
  expect(refused.headers.get('location')).toBe('/login?error=1&reason=linked')
})

test('deleting an account needs a recent login and removes the person', async () => {
  const instance = app()
  const id = randomUUID()
  await pool.query('INSERT INTO people (id, display_name) VALUES ($1, $2)', [id, 'Delete Me'])
  await pool.query("INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'google', 'g-3')", [id])
  const session = await createSession(pool, id, 'google', false)

  const response = await instance.request('/api/me', {
    method: 'DELETE',
    headers: { Cookie: `__Host-tn_session=${session}`, Origin: 'https://thenations.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: 'DELETE' }),
  })

  expect(response.status).toBe(200)
  const left = await pool.query('SELECT 1 FROM people WHERE id = $1', [id])
  expect(left.rowCount).toBe(0)
})
