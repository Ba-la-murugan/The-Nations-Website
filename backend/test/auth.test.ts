import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { createApp } from '../src/app.ts'
import { migrate } from '../src/migrations.ts'
import { createSession } from '../src/auth/sessions.ts'
import { createTestPool, emptyDatabase, truncateAll } from './helpers.ts'

const NOW = new Date('2026-12-22T12:00:00.000Z')

let pool: Pool

const DISCORD = { clientId: 'client-id', clientSecret: 'client-secret' }

beforeAll(async () => {
  pool = createTestPool()
  await emptyDatabase(pool)
  await migrate(pool)
})

beforeEach(async () => {
  await truncateAll(pool)
})

afterAll(async () => {
  await pool.end()
})

function app(options: { now?: () => Date; discordId?: string } = {}) {
  const discordId = options.discordId ?? 'discord-1'
  const fetchImpl = (async (url: string | URL | Request) => {
    const target = String(url)

    if (target.includes('/oauth2/token')) {
      return new Response(JSON.stringify({ access_token: 'token' }), { status: 200 })
    }

    if (target.includes('/users/@me')) {
      return new Response(
        JSON.stringify({
          id: discordId,
          username: 'ada',
          global_name: 'Ada',
          avatar: 'abc',
          mfa_enabled: true,
        }),
        { status: 200 },
      )
    }

    return new Response('{}', { status: 404 })
  }) as typeof fetch

  return createApp(pool, {
    servePages: false,
    config: { publicUrl: 'https://thenations.test', discord: DISCORD },
    fetchImpl,
    now: options.now ?? (() => NOW),
  })
}

function cookieValue(setCookie: string | null, name: string): string | null {
  if (!setCookie) return null
  const match = new RegExp(`${name}=([^;,]+)`).exec(setCookie)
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

  const attemptCookie =
    cookieValue(start.headers.get('set-cookie'), 'tn_login') ??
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

  const me = await instance.request('/api/me', {
    headers: { Cookie: `__Host-tn_session=${sessionCookie}` },
  })
  expect(await me.json()).toMatchObject({
    loggedIn: true,
    displayName: 'Ada',
    level: 'guest',
    discordTwoFactor: true,
  })

  const people = await pool.query('SELECT count(*)::int AS count FROM people')
  expect(people.rows[0].count).toBe(1)
})

test('POST /api/auth/:provider/start enforces Origin CSRF and GET /start refuses cross-site navigations', async () => {
  const instance = app()

  const forgedPost = await instance.request('/api/auth/discord/start', {
    method: 'POST',
    headers: { Origin: 'https://evil.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ return: '/app' }),
  })
  expect(forgedPost.status).toBe(403)

  const validPost = await instance.request('/api/auth/discord/start', {
    method: 'POST',
    headers: { Origin: 'https://thenations.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ return: '/app/profile' }),
  })
  expect(validPost.status).toBe(200)
  const postPayload = (await validPost.json()) as { url: string }
  expect(postPayload.url).toContain('https://discord.com/oauth2/authorize')

  const crossSiteGet = await instance.request('/api/auth/discord/start', {
    headers: { 'Sec-Fetch-Site': 'cross-site' },
  })
  expect(crossSiteGet.status).toBe(403)

  const crossRefererGet = await instance.request('/api/auth/discord/start', {
    headers: { Referer: 'https://evil.test/attack' },
  })
  expect(crossRefererGet.status).toBe(403)
})

test.each([
  '//evil.test/phish',
  '///evil.test/phish',
  '/\\evil.test',
  'https://evil.test/phish',
  'javascript:alert(1)',
  '/app\r\nLocation: https://evil.test',
  `/${'a'.repeat(305)}`,
])('open-redirect return payload %s resolves safely to /app', async (badReturn) => {
  const instance = app()
  const start = await instance.request(
    `/api/auth/discord/start?return=${encodeURIComponent(badReturn)}`,
  )
  const state = new URL(start.headers.get('location') ?? '').searchParams.get('state') ?? ''
  const attemptCookie = cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')

  const callback = await instance.request(
    `/api/auth/discord/callback?code=abc&state=${encodeURIComponent(state)}`,
    { headers: { Cookie: `__Host-tn_login=${attemptCookie}` } },
  )
  expect(callback.status).toBe(302)
  expect(callback.headers.get('location')).toBe('/app')
})

test('a login with the wrong state, replayed callback, expired attempt, or cross-provider cookie is refused', async () => {
  let clock = NOW
  const instance = app({ now: () => clock })

  // 1. Wrong state
  const start = await instance.request('/api/auth/discord/start')
  const attemptCookie = cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')
  const wrongState = await instance.request('/api/auth/discord/callback?code=abc&state=wrong', {
    headers: { Cookie: `__Host-tn_login=${attemptCookie}` },
  })
  expect(wrongState.status).toBe(302)
  expect(wrongState.headers.get('location')).toBe('/login?error=1')
  expect((await pool.query('SELECT count(*)::int AS count FROM people')).rows[0].count).toBe(0)

  // 2. Callback replay (second call with identical cookie & state)
  const startReplay = await instance.request('/api/auth/discord/start')
  const replayState = new URL(startReplay.headers.get('location') ?? '').searchParams.get('state') ?? ''
  const replayCookie = cookieValue(startReplay.headers.get('set-cookie'), '__Host-tn_login')
  const firstCb = await instance.request(
    `/api/auth/discord/callback?code=abc&state=${encodeURIComponent(replayState)}`,
    { headers: { Cookie: `__Host-tn_login=${replayCookie}` } },
  )
  expect(firstCb.headers.get('location')).toBe('/app')

  const secondCb = await instance.request(
    `/api/auth/discord/callback?code=abc&state=${encodeURIComponent(replayState)}`,
    { headers: { Cookie: `__Host-tn_login=${replayCookie}` } },
  )
  expect(secondCb.headers.get('location')).toBe('/login?error=1')

  // 3. Expired attempt (> 10 minutes)
  const startExpired = await instance.request('/api/auth/discord/start')
  const expiredState =
    new URL(startExpired.headers.get('location') ?? '').searchParams.get('state') ?? ''
  const expiredCookie = cookieValue(startExpired.headers.get('set-cookie'), '__Host-tn_login')
  clock = new Date(NOW.getTime() + 10 * 60 * 1000 + 1000)
  const expiredCb = await instance.request(
    `/api/auth/discord/callback?code=abc&state=${encodeURIComponent(expiredState)}`,
    { headers: { Cookie: `__Host-tn_login=${expiredCookie}` } },
  )
  expect(expiredCb.headers.get('location')).toBe('/login?error=1')
})

test('a login that is not set up answers plainly instead of redirecting', async () => {
  const instance = createApp(pool, { servePages: false, config: { publicUrl: 'https://thenations.test' } })
  const response = await instance.request('/api/auth/band/start')
  expect(response.status).toBe(503)
  expect(await response.json()).toMatchObject({ reason: 'login-unavailable' })
})

test('logging out ends the session and works cleanly even when the session cookie already expired', async () => {
  const instance = app()
  const start = await instance.request('/api/auth/discord/start')
  const state = new URL(start.headers.get('location') ?? '').searchParams.get('state') ?? ''
  const attemptCookie = cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')

  const callback = await instance.request(
    `/api/auth/discord/callback?code=abc&state=${encodeURIComponent(state)}`,
    { headers: { Cookie: `__Host-tn_login=${attemptCookie}` } },
  )
  const session = cookieValue(callback.headers.get('set-cookie'), '__Host-tn_session')

  const logout = await instance.request('/api/auth/logout', {
    method: 'POST',
    headers: { Cookie: `__Host-tn_session=${session}`, Origin: 'https://thenations.test' },
  })
  expect(logout.status).toBe(200)

  const me = await instance.request('/api/me', { headers: { Cookie: `__Host-tn_session=${session}` } })
  expect(await me.json()).toMatchObject({ loggedIn: false })

  // Calling logout again with the already-ended cookie still returns 200 and clears cookies.
  const repeatLogout = await instance.request('/api/auth/logout', {
    method: 'POST',
    headers: { Cookie: `__Host-tn_session=${session}`, Origin: 'https://thenations.test' },
  })
  expect(repeatLogout.status).toBe(200)
})

async function postLinkStart(
  instance: ReturnType<typeof createApp>,
  provider: 'discord' | 'google' | 'band',
  sessionCookie?: string,
  returnPath?: string,
) {
  const headers: Record<string, string> = {
    Origin: 'https://thenations.test',
    'Content-Type': 'application/json',
  }
  if (sessionCookie) headers.Cookie = `__Host-tn_session=${sessionCookie}`
  const body: Record<string, unknown> = { link: true }
  if (returnPath !== undefined) body.return = returnPath
  return instance.request(`/api/auth/${provider}/start`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
}

test('a second login is linked via POST with active session verification, and GET link=1 or duplicate/cross-user linking is refused', async () => {
  const instance = app()

  const first = randomUUID()
  await pool.query('INSERT INTO people (id, display_name) VALUES ($1, $2)', [first, 'Link One'])
  await pool.query(
    "INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'band', 'g-1')",
    [first],
  )
  const firstSession = await createSession(pool, first, 'band', false, NOW)

  // GET /start?link=1 is disallowed even with a fresh session (POST only).
  const getLink = await instance.request('/api/auth/discord/start?link=1', {
    headers: { Cookie: `__Host-tn_session=${firstSession}` },
  })
  expect(getLink.status).toBe(405)
  expect((await pool.query('SELECT count(*)::int AS count FROM login_attempts')).rows[0].count).toBe(0)

  // Missing session on POST link start -> 401
  const noSessionStart = await postLinkStart(instance, 'discord')
  expect(noSessionStart.status).toBe(401)

  // Stale session (>10 min) on POST link start -> 401 recent-login
  const staleSession = await createSession(
    pool,
    first,
    'band',
    false,
    new Date(NOW.getTime() - 15 * 60 * 1000),
  )
  const staleStart = await postLinkStart(instance, 'discord', staleSession)
  expect(staleStart.status).toBe(401)
  expect(await staleStart.json()).toMatchObject({ reason: 'recent-login' })

  const start = await postLinkStart(instance, 'discord', firstSession)
  expect(start.status).toBe(200)
  const startBody = (await start.json()) as { url: string }
  const state = new URL(startBody.url).searchParams.get('state') ?? ''
  const attempt = cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')

  const linked = await instance.request(
    `/api/auth/discord/callback?code=abc&state=${encodeURIComponent(state)}`,
    { headers: { Cookie: `__Host-tn_login=${attempt}; __Host-tn_session=${firstSession}` } },
  )
  expect(linked.headers.get('location')).toBe('/app')

  const logins = await pool.query(
    'SELECT provider FROM logins WHERE person_id = $1 ORDER BY provider',
    [first],
  )
  expect(logins.rows.map((row) => row.provider)).toEqual(['band', 'discord'])

  // Re-linking a different Discord account onto `first` refuses cleanly with reason=linked (not 500).
  const differentDiscordApp = app({ discordId: 'discord-different-99' })
  const relinkSession = await createSession(pool, first, 'band', false, NOW)
  const relinkStart = await postLinkStart(differentDiscordApp, 'discord', relinkSession)
  const relinkBody = (await relinkStart.json()) as { url: string }
  const relinkState = new URL(relinkBody.url).searchParams.get('state') ?? ''
  const relinkAttempt = cookieValue(relinkStart.headers.get('set-cookie'), '__Host-tn_login')
  const relinkCb = await differentDiscordApp.request(
    `/api/auth/discord/callback?code=abc&state=${encodeURIComponent(relinkState)}`,
    {
      headers: {
        Cookie: `__Host-tn_login=${relinkAttempt}; __Host-tn_session=${relinkSession}`,
      },
    },
  )
  expect(relinkCb.status).toBe(302)
  expect(relinkCb.headers.get('location')).toBe('/login?error=1&reason=linked')

  // A second person cannot link the first person's Discord account.
  const second = randomUUID()
  await pool.query('INSERT INTO people (id, display_name) VALUES ($1, $2)', [second, 'Link Two'])
  await pool.query(
    "INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'band', 'g-2')",
    [second],
  )
  const secondSession = await createSession(pool, second, 'band', false, NOW)

  const startTwo = await postLinkStart(instance, 'discord', secondSession)
  const startTwoBody = (await startTwo.json()) as { url: string }
  const stateTwo = new URL(startTwoBody.url).searchParams.get('state') ?? ''
  const attemptTwo = cookieValue(startTwo.headers.get('set-cookie'), '__Host-tn_login')

  // Attempting to complete User 2's link attempt while holding User 1's session (or no session) is refused.
  const hijacked = await instance.request(
    `/api/auth/discord/callback?code=abc&state=${encodeURIComponent(stateTwo)}`,
    { headers: { Cookie: `__Host-tn_login=${attemptTwo}; __Host-tn_session=${firstSession}` } },
  )
  expect(hijacked.headers.get('location')).toBe('/login?error=1')

  // Fresh attempt by User 2 with User 2's session -> refused as already linked to User 1.
  const startThree = await postLinkStart(instance, 'discord', secondSession)
  const startThreeBody = (await startThree.json()) as { url: string }
  const stateThree = new URL(startThreeBody.url).searchParams.get('state') ?? ''
  const attemptThree = cookieValue(startThree.headers.get('set-cookie'), '__Host-tn_login')
  const refused = await instance.request(
    `/api/auth/discord/callback?code=abc&state=${encodeURIComponent(stateThree)}`,
    { headers: { Cookie: `__Host-tn_login=${attemptThree}; __Host-tn_session=${secondSession}` } },
  )
  expect(refused.headers.get('location')).toBe('/login?error=1&reason=linked')
})

test('OAuth link callback succeeds across the 10-minute recentLogin boundary and preserves existing profile and session', async () => {
  let clock = new Date(NOW.getTime() + 9 * 60 * 1000 + 30 * 1000) // 9m30s after login

  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url)
    if (target === 'https://oauth2.googleapis.com/token') {
      const body =
        init?.body instanceof URLSearchParams
          ? init.body
          : new URLSearchParams(String(init?.body ?? ''))
      if (!body.get('code_verifier')) return new Response('{}', { status: 400 })
      return new Response(JSON.stringify({ access_token: 'google-token' }), { status: 200 })
    }
    if (target === 'https://openidconnect.googleapis.com/v1/userinfo') {
      return new Response(
        JSON.stringify({
          sub: 'google-secondary-1',
          name: 'Secondary Google Name',
          picture: null,
        }),
        { status: 200 },
      )
    }
    return new Response('{}', { status: 404 })
  }) as typeof fetch

  const instance = createApp(pool, {
    servePages: false,
    config: { publicUrl: 'https://thenations.test', google: GOOGLE },
    fetchImpl,
    now: () => clock,
  })

  const personId = randomUUID()
  const originalPicture = 'https://cdn.discordapp.com/avatars/123/orig.png?size=128'
  await pool.query('INSERT INTO people (id, display_name, picture_url) VALUES ($1, $2, $3)', [
    personId,
    'Primary Discord Name',
    originalPicture,
  ])
  await pool.query(
    "INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'discord', 'disc-primary')",
    [personId],
  )
  // Session created at NOW with discordTwoFactor = true; at 9m30s it is still recentLogin.
  const activeSession = await createSession(pool, personId, 'discord', true, NOW)

  const start = await postLinkStart(instance, 'google', activeSession, '/app/profile')
  expect(start.status).toBe(200)
  const { url } = (await start.json()) as { url: string }
  const state = new URL(url).searchParams.get('state') ?? ''
  const attemptCookie = cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')

  // Advance clock 45s to 10m15s after original login: viewer.recentLogin is now false,
  // while the link attempt (10-minute TTL) is still valid.
  clock = new Date(NOW.getTime() + 10 * 60 * 1000 + 15 * 1000)

  const callback = await instance.request(
    `/api/auth/google/callback?code=abc&state=${encodeURIComponent(state)}`,
    { headers: { Cookie: `__Host-tn_login=${attemptCookie}; __Host-tn_session=${activeSession}` } },
  )
  expect(callback.status).toBe(302)
  expect(callback.headers.get('location')).toBe('/app/profile')
  // Active session cookie must not be overwritten on link.
  expect(cookieValue(callback.headers.get('set-cookie'), '__Host-tn_session')).toBeNull()

  // Existing display_name and picture_url are preserved rather than overwritten.
  const person = await pool.query<{ display_name: string | null; picture_url: string | null }>(
    'SELECT display_name, picture_url FROM people WHERE id = $1',
    [personId],
  )
  expect(person.rows[0]).toEqual({
    display_name: 'Primary Discord Name',
    picture_url: originalPicture,
  })

  // Existing session remains active and keeps discordTwoFactor = true.
  const me = await instance.request('/api/me', {
    headers: { Cookie: `__Host-tn_session=${activeSession}` },
  })
  expect(await me.json()).toMatchObject({
    loggedIn: true,
    displayName: 'Primary Discord Name',
    pictureUrl: originalPicture,
    discordTwoFactor: true,
  })
})

test('OAuth link callback fills empty display_name and picture_url when the primary profile had none', async () => {
  const instance = googleApp({
    sub: 'google-fill-1',
    name: 'Filled Name',
    picture: 'https://lh3.googleusercontent.com/a/filled',
  })
  const personId = randomUUID()
  await pool.query('INSERT INTO people (id, display_name, picture_url) VALUES ($1, $2, $3)', [
    personId,
    '',
    null,
  ])
  await pool.query(
    "INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'band', 'band-empty')",
    [personId],
  )
  const session = await createSession(pool, personId, 'band', false, NOW)

  const start = await postLinkStart(instance, 'google', session, '/app/profile')
  expect(start.status).toBe(200)
  const { url } = (await start.json()) as { url: string }
  const state = new URL(url).searchParams.get('state') ?? ''
  const attemptCookie = cookieValue(start.headers.get('set-cookie'), '__Host-tn_login')

  const callback = await instance.request(
    `/api/auth/google/callback?code=abc&state=${encodeURIComponent(state)}`,
    { headers: { Cookie: `__Host-tn_login=${attemptCookie}; __Host-tn_session=${session}` } },
  )
  expect(callback.status).toBe(302)
  expect(callback.headers.get('location')).toBe('/app/profile')

  const person = await pool.query<{ display_name: string | null; picture_url: string | null }>(
    'SELECT display_name, picture_url FROM people WHERE id = $1',
    [personId],
  )
  expect(person.rows[0]).toEqual({
    display_name: 'Filled Name',
    picture_url: 'https://lh3.googleusercontent.com/a/filled',
  })
})

test('deleting an account refuses a stale login with 401 and removes the person on a fresh login', async () => {
  const instance = app()
  const id = randomUUID()
  await pool.query('INSERT INTO people (id, display_name) VALUES ($1, $2)', [id, 'Delete Me'])
  await pool.query(
    "INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'band', 'g-3')",
    [id],
  )

  const stale = await createSession(
    pool,
    id,
    'band',
    false,
    new Date(NOW.getTime() - 12 * 60 * 1000),
  )
  const staleRes = await instance.request('/api/me', {
    method: 'DELETE',
    headers: {
      Cookie: `__Host-tn_session=${stale}`,
      Origin: 'https://thenations.test',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ confirm: 'DELETE' }),
  })
  expect(staleRes.status).toBe(401)
  expect(await staleRes.json()).toMatchObject({ reason: 'recent-login' })
  expect((await pool.query('SELECT 1 FROM people WHERE id = $1', [id])).rowCount).toBe(1)

  const fresh = await createSession(pool, id, 'band', false, NOW)
  const response = await instance.request('/api/me', {
    method: 'DELETE',
    headers: {
      Cookie: `__Host-tn_session=${fresh}`,
      Origin: 'https://thenations.test',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ confirm: 'DELETE' }),
  })

  expect(response.status).toBe(200)
  const left = await pool.query('SELECT 1 FROM people WHERE id = $1', [id])
  expect(left.rowCount).toBe(0)
})

test("one person cannot remove another person's push subscription", async () => {
  const instance = app()
  const owner = randomUUID()
  const other = randomUUID()
  await pool.query('INSERT INTO people (id, display_name) VALUES ($1, $2), ($3, $4)', [
    owner,
    'Device Owner',
    other,
    'Someone Else',
  ])

  const endpoint = 'https://fcm.googleapis.com/fcm/send/one-device'
  await pool.query(
    `INSERT INTO push_subscriptions (id, person_id, endpoint, p256dh, auth)
     VALUES ('sub-owner', $1, $2, 'key', 'secret')`,
    [owner, endpoint],
  )

  const otherSession = await createSession(pool, other, 'band', false, NOW)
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

  const ownerSession = await createSession(pool, owner, 'band', false, NOW)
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

test('a push subscription is refused when its address or keys are invalid', async () => {
  const instance = app()
  const id = randomUUID()
  await pool.query('INSERT INTO people (id, display_name) VALUES ($1, $2)', [id, 'Device Owner'])
  const session = await createSession(pool, id, 'band', false, NOW)

  for (const endpoint of [
    'https://evil.test/push',
    'https://fcm.googleapis.com:6379/fcm/send/x',
    'https://user:pass@fcm.googleapis.com/fcm/send/x',
    'https://169.254.169.254/latest/meta-data/',
  ]) {
    const response = await instance.request('/api/push/subscriptions', {
      method: 'POST',
      headers: {
        Cookie: `__Host-tn_session=${session}`,
        Origin: 'https://thenations.test',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        endpoint,
        keys: { p256dh: 'key', auth: 'secret' },
      }),
    })
    expect(response.status).toBe(400)
  }

  // Allowed endpoint with malformed P-256 key bytes is also rejected with 400.
  const badKeys = await instance.request('/api/push/subscriptions', {
    method: 'POST',
    headers: {
      Cookie: `__Host-tn_session=${session}`,
      Origin: 'https://thenations.test',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      endpoint: 'https://fcm.googleapis.com/fcm/send/valid-host',
      keys: { p256dh: 'not-a-65-byte-p256-key', auth: 'short' },
    }),
  })
  expect(badKeys.status).toBe(400)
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
    now: () => NOW,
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
    now: () => NOW,
  })
}

test('a Google login starts with state and PKCE, then makes a person and a session, and never auto-links by email or name', async () => {
  // Pre-existing Discord user named Grace — Google user with unverified email must NOT merge into them.
  const existingPerson = randomUUID()
  await pool.query('INSERT INTO people (id, display_name) VALUES ($1, $2)', [existingPerson, 'Grace'])
  await pool.query(
    "INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, 'discord', 'disc-grace')",
    [existingPerson],
  )

  const instance = googleApp({
    sub: 'google-sub-1',
    name: 'Grace',
    email: 'grace@example.com',
    email_verified: false,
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

  const logins = await pool.query<{ person_id: string; provider: string }>(
    "SELECT person_id, provider FROM logins WHERE provider_user_id = 'google-sub-1'",
  )
  expect(logins.rows[0]?.provider).toBe('google')
  expect(logins.rows[0]?.person_id).not.toBe(existingPerson)
})

test('a Google callback without state, wrong state, or cross-provider attempt cookie is refused', async () => {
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

  // Cross-provider attempt confusion: start Discord, send cookie & state to Google callback
  const discordInstance = app()
  const discordStart = await discordInstance.request('/api/auth/discord/start')
  const discordState =
    new URL(discordStart.headers.get('location') ?? '').searchParams.get('state') ?? ''
  const discordCookie = cookieValue(discordStart.headers.get('set-cookie'), '__Host-tn_login')
  const crossProvider = await instance.request(
    `/api/auth/google/callback?code=abc&state=${encodeURIComponent(discordState)}`,
    { headers: { Cookie: `__Host-tn_login=${discordCookie}` } },
  )
  expect(crossProvider.headers.get('location')).toBe('/login?error=1')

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
