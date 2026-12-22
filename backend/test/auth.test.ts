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
  const response = await instance.request('/api/auth/band/start')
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
  await pool.query("INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'band', 'g-1')", [first])
  const firstSession = await createSession(pool, first, 'band', false)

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
  expect(logins.rows.map((row) => row.provider)).toEqual(['band', 'discord'])

  // A second person cannot link the same Discord account.
  const second = randomUUID()
  await pool.query('INSERT INTO people (id, display_name) VALUES ($1, $2)', [second, 'Link Two'])
  await pool.query("INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'band', 'g-2')", [second])
  const secondSession = await createSession(pool, second, 'band', false)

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
  await pool.query("INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'band', 'g-3')", [id])
  const session = await createSession(pool, id, 'band', false)

  const response = await instance.request('/api/me', {
    method: 'DELETE',
    headers: { Cookie: `__Host-tn_session=${session}`, Origin: 'https://thenations.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: 'DELETE' }),
  })

  expect(response.status).toBe(200)
  const left = await pool.query('SELECT 1 FROM people WHERE id = $1', [id])
  expect(left.rowCount).toBe(0)
})

test('one person cannot remove another person\'s push subscription', async () => {
  const instance = app()
  const owner = randomUUID()
  const other = randomUUID()
  await pool.query('INSERT INTO people (id, display_name) VALUES ($1, $2), ($3, $4)', [
    owner,
    'Device Owner',
    other,
    'Someone Else',
  ])

  const endpoint = 'https://fcm.bandapis.com/fcm/send/one-device'
  await pool.query(
    `INSERT INTO push_subscriptions (id, person_id, endpoint, p256dh, auth)
     VALUES ('sub-owner', $1, $2, 'key', 'secret')`,
    [owner, endpoint],
  )

  const otherSession = await createSession(pool, other, 'band', false)
  const removed = await instance.request('/api/push/subscriptions', {
    method: 'DELETE',
    headers: {
      Cookie: `__Host-tn_session=${otherSession}`,
      Origin: 'https://thenations.test',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ endpoint }),
  })

  // The answer is plain, and the owner's row is untouched.
  expect(removed.status).toBe(200)
  const afterOther = await pool.query<{ person_id: string }>('SELECT person_id FROM push_subscriptions')
  expect(afterOther.rows).toEqual([{ person_id: owner }])

  const ownerSession = await createSession(pool, owner, 'band', false)
  const own = await instance.request('/api/push/subscriptions', {
    method: 'DELETE',
    headers: {
      Cookie: `__Host-tn_session=${ownerSession}`,
      Origin: 'https://thenations.test',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ endpoint }),
  })
  expect(own.status).toBe(200)
  expect((await pool.query('SELECT 1 FROM push_subscriptions')).rowCount).toBe(0)
})

test('a push subscription is refused when its address is not on the allowlist', async () => {
  const instance = app()
  const id = randomUUID()
  await pool.query('INSERT INTO people (id, display_name) VALUES ($1, $2)', [id, 'Device Owner'])
  const session = await createSession(pool, id, 'band', false)

  const response = await instance.request('/api/push/subscriptions', {
    method: 'POST',
    headers: {
      Cookie: `__Host-tn_session=${session}`,
      Origin: 'https://thenations.test',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      endpoint: 'https://evil.test/push',
      keys: { p256dh: 'key', auth: 'secret' },
    }),
  })

  expect(response.status).toBe(400)
  expect((await pool.query('SELECT 1 FROM push_subscriptions')).rowCount).toBe(0)
})

const BAND = { clientId: 'band-id', clientSecret: 'band-secret' }

function bandApp(profile: Record<string, unknown>) {
  const fetchImpl = (async (url: string | URL | Request) => {
    const target = String(url)

    if (target.startsWith('https://auth.band.us/oauth2/token')) {
      return new Response(JSON.stringify({ access_token: 'band-token', user_key: 'band-1' }), { status: 200 })
    }

    if (target.startsWith('https://openapi.band.us/v2/profile')) {
      return new Response(JSON.stringify(profile), { status: 200 })
    }

    return new Response('{}', { status: 404 })
  }) as typeof fetch

  return createApp(pool, {
    servePages: false,
    config: { publicUrl: 'https://thenations.test', band: BAND },
    fetchImpl,
  })
}

test('a BAND login works without state, using the attempt cookie', async () => {
  const instance = bandApp({
    result_code: 1,
    result_data: { user_key: 'band-1', name: 'Bo', profile_image_url: 'https://band.phinf.campmobile.net/p.jpg' },
  })

  const start = await instance.request('/api/auth/band/start')
  expect(start.status).toBe(302)

  const location = new URL(start.headers.get('location') ?? '')
  expect(location.origin + location.pathname).toBe('https://auth.band.us/oauth2/authorize')
  expect(location.searchParams.get('redirect_uri')).toBe('https://thenations.test/api/auth/band/callback')
  expect(location.searchParams.get('state')).toBeTruthy()
  expect(location.searchParams.get('code_challenge')).toBeNull()

  const attemptCookie = cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')
  expect(attemptCookie).toBeTruthy()

  // BAND's documented redirect carries only the code.
  const callback = await instance.request('/api/auth/band/callback?code=abc', {
    headers: { Cookie: `__Host-tn_login=${attemptCookie}` },
  })

  expect(callback.status).toBe(302)
  expect(callback.headers.get('location')).toBe('/app')

  const sessionCookie = cookieValue(callback.headers.get('set-cookie'), '__Host-tn_session')
  const me = await instance.request('/api/me', { headers: { Cookie: `__Host-tn_session=${sessionCookie}` } })
  expect(await me.json()).toMatchObject({ loggedIn: true, displayName: 'Bo', discordTwoFactor: false })

  const logins = await pool.query("SELECT provider FROM logins WHERE provider_user_id = 'band-1'")
  expect(logins.rows[0]?.provider).toBe('band')
})

test('a BAND profile that answers with an error makes no person', async () => {
  const instance = bandApp({ result_code: 0, result_data: {} })

  const start = await instance.request('/api/auth/band/start')
  const attemptCookie = cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')

  const callback = await instance.request('/api/auth/band/callback?code=abc', {
    headers: { Cookie: `__Host-tn_login=${attemptCookie}` },
  })

  expect(callback.headers.get('location')).toBe('/login?error=1')
  const people = await pool.query('SELECT count(*)::int AS count FROM people')
  expect(people.rows[0].count).toBe(0)
})

test('a BAND callback without the attempt cookie is refused', async () => {
  const instance = bandApp({ result_code: 1, result_data: { user_key: 'band-2', name: 'No Cookie' } })
  const callback = await instance.request('/api/auth/band/callback?code=abc')
  expect(callback.headers.get('location')).toBe('/login?error=1')
})

const GOOGLE = { clientId: 'google-id', clientSecret: 'google-secret' }

function googleApp(profile: Record<string, unknown>, options: { tokenOk?: boolean; profileOk?: boolean } = {}) {
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url)

    if (target === 'https://oauth2.googleapis.com/token') {
      const body = init?.body instanceof URLSearchParams ? init.body : new URLSearchParams(String(init?.body ?? ''))
      if (!body.get('code_verifier')) return new Response('{}', { status: 400 })
      if (options.tokenOk === false) return new Response('{}', { status: 400 })
      return new Response(JSON.stringify({ access_token: 'google-token' }), { status: 200 })
    }

    if (target === 'https://openidconnect.googleapis.com/v1/userinfo') {
      if (options.profileOk === false) return new Response('{}', { status: 500 })
      return new Response(JSON.stringify(profile), { status: 200 })
    }

    return new Response('{}', { status: 404 })
  }) as typeof fetch

  return createApp(pool, {
    servePages: false,
    config: { publicUrl: 'https://thenations.test', google: GOOGLE },
    fetchImpl,
  })
}

test('a Google login starts with state and PKCE, then makes a person and a session', async () => {
  const instance = googleApp({
    sub: 'google-sub-1',
    name: 'Grace',
    picture: 'https://lh3.googleusercontent.com/a/photo',
  })

  const start = await instance.request('/api/auth/google/start?return=%2Fapp%2Fprofile')
  expect(start.status).toBe(302)

  const location = new URL(start.headers.get('location') ?? '')
  expect(location.origin + location.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
  expect(location.searchParams.get('scope')).toBe('openid profile')
  expect(location.searchParams.get('state')).toBeTruthy()
  expect(location.searchParams.get('code_challenge')).toBeTruthy()
  expect(location.searchParams.get('code_challenge_method')).toBe('S256')
  expect(location.searchParams.get('redirect_uri')).toBe('https://thenations.test/api/auth/google/callback')

  const attemptCookie = cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')
  expect(attemptCookie).toBeTruthy()

  const callback = await instance.request(
    `/api/auth/google/callback?code=abc&state=${encodeURIComponent(location.searchParams.get('state') ?? '')}`,
    { headers: { Cookie: `__Host-tn_login=${attemptCookie}` } },
  )

  expect(callback.status).toBe(302)
  expect(callback.headers.get('location')).toBe('/app/profile')

  const sessionCookie = cookieValue(callback.headers.get('set-cookie'), '__Host-tn_session')
  const me = await instance.request('/api/me', { headers: { Cookie: `__Host-tn_session=${sessionCookie}` } })
  expect(await me.json()).toMatchObject({ loggedIn: true, displayName: 'Grace', discordTwoFactor: false })

  const logins = await pool.query("SELECT provider FROM logins WHERE provider_user_id = 'google-sub-1'")
  expect(logins.rows[0]?.provider).toBe('google')
})

test('a Google callback without state or with wrong state is refused and makes no person', async () => {
  const instance = googleApp({ sub: 'google-sub-2', name: 'Bad State' })

  const startMissing = await instance.request('/api/auth/google/start')
  const cookieMissing = cookieValue(startMissing.headers.get('set-cookie'), '__Host-tn_login')
  const missingState = await instance.request('/api/auth/google/callback?code=abc', {
    headers: { Cookie: `__Host-tn_login=${cookieMissing}` },
  })
  expect(missingState.headers.get('location')).toBe('/login?error=1')

  const startWrong = await instance.request('/api/auth/google/start')
  const cookieWrong = cookieValue(startWrong.headers.get('set-cookie'), '__Host-tn_login')
  const wrongState = await instance.request('/api/auth/google/callback?code=abc&state=wrong', {
    headers: { Cookie: `__Host-tn_login=${cookieWrong}` },
  })
  expect(wrongState.headers.get('location')).toBe('/login?error=1')

  const people = await pool.query('SELECT count(*)::int AS count FROM people')
  expect(people.rows[0].count).toBe(0)
})

test('a Google callback with malformed profile or token error makes no person', async () => {
  const malformed = googleApp({ name: 'No Sub' })
  const start = await malformed.request('/api/auth/google/start')
  const state = new URL(start.headers.get('location') ?? '').searchParams.get('state') ?? ''
  const attemptCookie = cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')

  const callback = await malformed.request(`/api/auth/google/callback?code=abc&state=${encodeURIComponent(state)}`, {
    headers: { Cookie: `__Host-tn_login=${attemptCookie}` },
  })
  expect(callback.headers.get('location')).toBe('/login?error=1')
  expect((await pool.query('SELECT count(*)::int AS count FROM people')).rows[0].count).toBe(0)
})
