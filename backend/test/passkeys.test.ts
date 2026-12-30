import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { createApp } from '../src/app.ts'
import { migrate } from '../src/migrations.ts'
import { createSession } from '../src/auth/sessions.ts'
import { SMALL_BODY } from '../src/http/body.ts'
import { createTestPool, emptyDatabase, truncateAll } from './helpers.ts'

const ORIGIN = 'https://thenations.test'
const NOW = new Date('2026-12-22T12:00:00.000Z')

let pool: Pool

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

function makeApp(now: Date = NOW) {
  return createApp(pool, {
    servePages: false,
    config: { publicUrl: ORIGIN },
    now: () => now,
  })
}

function cookieValue(setCookie: string | null, name: string): string | null {
  if (!setCookie) return null
  const match = new RegExp(`${name}=([^;,]+)`).exec(setCookie)
  return match ? match[1] : null
}

async function seedPerson(name: string, options: { withGoogle?: boolean; withPasskey?: string } = {}) {
  const personId = randomUUID()
  await pool.query('INSERT INTO people (id, display_name) VALUES ($1, $2)', [personId, name])
  if (options.withGoogle) {
    await pool.query(
      'INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, $2, $3)',
      [personId, 'google', `google-${personId}`],
    )
  }
  if (options.withPasskey) {
    await pool.query(
      `INSERT INTO passkeys (id, person_id, label, public_key, counter, device_type, backed_up, transports)
       VALUES ($1, $2, $3, $4, 0, 'multiDevice', true, '{}')`,
      [options.withPasskey, personId, `${name} laptop`, Buffer.from([1, 2, 3, 4])],
    )
  }
  return personId
}

test('unauthenticated requests to personal passkey endpoints are rejected with 401', async () => {
  const app = makeApp()

  expect((await app.request('/api/me/passkeys')).status).toBe(401)
  expect(
    (
      await app.request('/api/me/passkeys/register/start', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: 'Laptop' }),
      })
    ).status,
  ).toBe(401)
  expect(
    (
      await app.request('/api/me/passkeys/register/finish', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ response: { id: 'x' } }),
      })
    ).status,
  ).toBe(401)
  expect(
    (
      await app.request('/api/me/passkeys/some-id', {
        method: 'DELETE',
        headers: { Origin: ORIGIN },
      })
    ).status,
  ).toBe(401)
})

test('passkey registration start requires a recent login and rejects unknown fields', async () => {
  const stale = new Date(NOW.getTime() - 20 * 60 * 1000)
  const personId = await seedPerson('Ada', { withGoogle: true })
  const staleToken = await createSession(pool, personId, 'google', false, stale)
  const freshToken = await createSession(pool, personId, 'google', false, NOW)

  const app = makeApp(NOW)

  const staleRes = await app.request('/api/me/passkeys/register/start', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${staleToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ label: 'Laptop' }),
  })
  expect(staleRes.status).toBe(401)
  expect(await staleRes.json()).toMatchObject({ reason: 'recent-login' })

  // Mass-assignment check: unknown keys must be rejected with 400.
  const extraFieldRes = await app.request('/api/me/passkeys/register/start', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${freshToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ label: 'Laptop', personId: 'someone-else' }),
  })
  expect(extraFieldRes.status).toBe(400)

  const okRes = await app.request('/api/me/passkeys/register/start', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${freshToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ label: 'Windows laptop' }),
  })
  expect(okRes.status).toBe(200)
  const cookie = cookieValue(okRes.headers.get('set-cookie'), '__Host-tn_passkey')
  expect(cookie).toBeTruthy()
  const body = (await okRes.json()) as { options: { rp: { id: string }; challenge: string } }
  expect(body.options.rp.id).toBe('thenations.test')
  expect(body.options.challenge).toBeTruthy()
})

test('passkey finish endpoints enforce Content-Type 415, 16 KB body cap 413, and strict unknown-key rejection 400', async () => {
  const userA = await seedPerson('Ada', { withGoogle: true })
  const userB = await seedPerson('Bob', { withGoogle: true })
  const sessionA = await createSession(pool, userA, 'google', false, NOW)
  const sessionB = await createSession(pool, userB, 'google', false, NOW)
  const app = makeApp(NOW)

  // 1. Login finish body enforcement
  expect(
    (
      await app.request('/api/auth/passkey/finish', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'text/plain' },
        body: '{"response":{"id":"x"}}',
      })
    ).status,
  ).toBe(415)

  expect(
    (
      await app.request('/api/auth/passkey/finish', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ response: { id: 'x'.repeat(SMALL_BODY) } }),
      })
    ).status,
  ).toBe(413)

  expect(
    (
      await app.request('/api/auth/passkey/finish', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ response: { id: 'x' }, role: 'owner' }),
      })
    ).status,
  ).toBe(400)

  // 2. Registration finish body enforcement + cross-user challenge cookie rejection
  expect(
    (
      await app.request('/api/me/passkeys/register/finish', {
        method: 'POST',
        headers: {
          Origin: ORIGIN,
          Cookie: `__Host-tn_session=${sessionA}`,
          'Content-Type': 'text/plain',
        },
        body: '{"response":{"id":"x"}}',
      })
    ).status,
  ).toBe(415)

  expect(
    (
      await app.request('/api/me/passkeys/register/finish', {
        method: 'POST',
        headers: {
          Origin: ORIGIN,
          Cookie: `__Host-tn_session=${sessionA}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ response: { id: 'x'.repeat(SMALL_BODY) } }),
      })
    ).status,
  ).toBe(413)

  expect(
    (
      await app.request('/api/me/passkeys/register/finish', {
        method: 'POST',
        headers: {
          Origin: ORIGIN,
          Cookie: `__Host-tn_session=${sessionA}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ response: { id: 'x' }, personId: userB }),
      })
    ).status,
  ).toBe(400)

  // Cross-user challenge: User A starts registration, User B tries to finish with User A's challenge cookie
  const startedA = await app.request('/api/me/passkeys/register/start', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${sessionA}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ label: 'Ada Key' }),
  })
  const challengeA = cookieValue(startedA.headers.get('set-cookie'), '__Host-tn_passkey')
  const hijackFinish = await app.request('/api/me/passkeys/register/finish', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${sessionB}; __Host-tn_passkey=${challengeA}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      response: {
        id: 'cred-hijack',
        rawId: 'cred-hijack',
        type: 'public-key',
        response: { clientDataJSON: 'e30', attestationObject: 'e30' },
      },
    }),
  })
  expect(hijackFinish.status).toBe(400)
})

test('user B cannot list or delete user A passkey and receives 404', async () => {
  const userA = await seedPerson('Alice', { withGoogle: true, withPasskey: 'cred-alice-1' })
  const userB = await seedPerson('Bob', { withGoogle: true, withPasskey: 'cred-bob-1' })
  const tokenB = await createSession(pool, userB, 'google', false, NOW)

  const app = makeApp()

  const listB = await app.request('/api/me/passkeys', {
    headers: { Cookie: `__Host-tn_session=${tokenB}` },
  })
  expect(listB.status).toBe(200)
  const payload = (await listB.json()) as { passkeys: Record<string, unknown>[] }
  expect(payload.passkeys.map((p) => p.id)).toEqual(['cred-bob-1'])
  // Public key bytes must never be returned in API responses.
  expect(payload.passkeys[0]).not.toHaveProperty('publicKey')
  expect(payload.passkeys[0]).not.toHaveProperty('public_key')

  const delAttempt = await app.request('/api/me/passkeys/cred-alice-1', {
    method: 'DELETE',
    headers: { Origin: ORIGIN, Cookie: `__Host-tn_session=${tokenB}` },
  })
  expect(delAttempt.status).toBe(404)

  const stillThere = await pool.query('SELECT id FROM passkeys WHERE id = $1 AND person_id = $2', [
    'cred-alice-1',
    userA,
  ])
  expect(stillThere.rowCount).toBe(1)
})

test('cannot delete the last remaining sign-in method, even under concurrent unlink + passkey delete race', async () => {
  const personId = await seedPerson('Cara', { withPasskey: 'cred-cara-only' })
  const token = await createSession(pool, personId, 'passkey', false, NOW)
  const app = makeApp()

  const blocked = await app.request('/api/me/passkeys/cred-cara-only', {
    method: 'DELETE',
    headers: { Origin: ORIGIN, Cookie: `__Host-tn_session=${token}` },
  })
  expect(blocked.status).toBe(400)

  // Add a Google login so Cara has 2 sign-in methods, then fire BOTH deletes concurrently.
  await pool.query(
    'INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, $2, $3)',
    [personId, 'google', 'google-cara'],
  )

  const [delPasskey, delGoogle] = await Promise.all([
    app.request('/api/me/passkeys/cred-cara-only', {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: `__Host-tn_session=${token}` },
    }),
    app.request('/api/me/logins/google', {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: `__Host-tn_session=${token}` },
    }),
  ])

  const statuses = [delPasskey.status, delGoogle.status].sort()
  expect(statuses).toEqual([200, 400])

  const remaining = await pool.query<{ count: string }>(
    `SELECT (
       (SELECT count(*) FROM logins WHERE person_id = $1) +
       (SELECT count(*) FROM passkeys WHERE person_id = $1)
     )::text AS count`,
    [personId],
  )
  expect(Number(remaining.rows[0].count)).toBe(1)
})

test('passkey login start sets single-use challenge cookie and rejects invalid, expired, or replayed finish', async () => {
  let clock = NOW
  const app = createApp(pool, {
    servePages: false,
    config: { publicUrl: ORIGIN },
    now: () => clock,
  })

  const start = await app.request('/api/auth/passkey/start', {
    method: 'POST',
    headers: { Origin: ORIGIN },
  })
  expect(start.status).toBe(200)
  const challengeCookie = cookieValue(start.headers.get('set-cookie'), '__Host-tn_passkey')
  expect(challengeCookie).toBeTruthy()

  // Invalid credential ID -> generic 401 and challenge is consumed.
  const finish = await app.request('/api/auth/passkey/finish', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_passkey=${challengeCookie}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ response: { id: 'non-existent-cred' } }),
  })
  expect(finish.status).toBe(401)

  const remainingChallenges = await pool.query('SELECT count(*)::int AS count FROM passkey_challenges')
  expect(remainingChallenges.rows[0].count).toBe(0)

  // Expired challenge (> 5 minutes) -> 401
  const startExp = await app.request('/api/auth/passkey/start', {
    method: 'POST',
    headers: { Origin: ORIGIN },
  })
  const expCookie = cookieValue(startExp.headers.get('set-cookie'), '__Host-tn_passkey')
  clock = new Date(NOW.getTime() + 5 * 60 * 1000 + 1000)
  const expFinish = await app.request('/api/auth/passkey/finish', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_passkey=${expCookie}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ response: { id: 'non-existent-cred' } }),
  })
  expect(expFinish.status).toBe(401)

  // Missing cookie -> 401.
  const noCookie = await app.request('/api/auth/passkey/finish', {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ response: { id: 'non-existent-cred' } }),
  })
  expect(noCookie.status).toBe(401)
})

test('deleting an account cascades and removes its passkeys', async () => {
  const personId = await seedPerson('Dan', { withGoogle: true, withPasskey: 'cred-dan-1' })
  const token = await createSession(pool, personId, 'google', false, NOW)
  const app = makeApp(NOW)

  const del = await app.request('/api/me', {
    method: 'DELETE',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ confirm: 'DELETE' }),
  })
  expect(del.status).toBe(200)

  const left = await pool.query('SELECT count(*)::int AS count FROM passkeys WHERE person_id = $1', [
    personId,
  ])
  expect(left.rows[0].count).toBe(0)
})
