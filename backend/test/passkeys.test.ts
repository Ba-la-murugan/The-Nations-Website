import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { createApp } from '../src/app.ts'
import { migrate } from '../src/migrations.ts'
import { createSession } from '../src/auth/sessions.ts'
import { createTestPool, emptyDatabase, truncateAll } from './helpers.ts'

const ORIGIN = 'https://thenations.test'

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

function makeApp(now: Date = new Date()) {
  return createApp(pool, {
    servePages: false,
    config: { publicUrl: ORIGIN },
    now: () => now,
  })
}

function cookieValue(setCookie: string | null, name: string): string | null {
  if (!setCookie) return null
  const match = new RegExp(`${name}=([^;]+)`).exec(setCookie)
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
      await app.request('/api/me/passkeys/some-id', {
        method: 'DELETE',
        headers: { Origin: ORIGIN },
      })
    ).status,
  ).toBe(401)
})

test('passkey registration start requires a recent login and rejects unknown fields', async () => {
  const now = new Date('2026-12-22T12:00:00.000Z')
  const stale = new Date(now.getTime() - 20 * 60 * 1000)
  const personId = await seedPerson('Ada', { withGoogle: true })
  const staleToken = await createSession(pool, personId, 'google', false, stale)
  const freshToken = await createSession(pool, personId, 'google', false, now)

  const app = makeApp(now)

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

test('user B cannot list or delete user A passkey and receives 404', async () => {
  const userA = await seedPerson('Alice', { withGoogle: true, withPasskey: 'cred-alice-1' })
  const userB = await seedPerson('Bob', { withGoogle: true, withPasskey: 'cred-bob-1' })
  const tokenB = await createSession(pool, userB, 'google', false)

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

test('cannot delete the last remaining sign-in method, but can delete when another exists', async () => {
  const personId = await seedPerson('Cara', { withPasskey: 'cred-cara-only' })
  const token = await createSession(pool, personId, 'passkey', false)
  const app = makeApp()

  const blocked = await app.request('/api/me/passkeys/cred-cara-only', {
    method: 'DELETE',
    headers: { Origin: ORIGIN, Cookie: `__Host-tn_session=${token}` },
  })
  expect(blocked.status).toBe(400)

  // Add a Google login, then removing the passkey is allowed.
  await pool.query(
    'INSERT INTO logins (person_id, provider, provider_user_id) VALUES ($1, $2, $3)',
    [personId, 'google', 'google-cara'],
  )

  const allowed = await app.request('/api/me/passkeys/cred-cara-only', {
    method: 'DELETE',
    headers: { Origin: ORIGIN, Cookie: `__Host-tn_session=${token}` },
  })
  expect(allowed.status).toBe(200)
})

test('passkey login start sets single-use challenge cookie and rejects invalid or replayed finish', async () => {
  const app = makeApp()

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

  // Missing cookie -> 401.
  const noCookie = await app.request('/api/auth/passkey/finish', {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ response: { id: 'non-existent-cred' } }),
  })
  expect(noCookie.status).toBe(401)
})

test('deleting an account cascades and removes its passkeys', async () => {
  const now = new Date('2026-12-22T12:00:00.000Z')
  const personId = await seedPerson('Dan', { withGoogle: true, withPasskey: 'cred-dan-1' })
  const token = await createSession(pool, personId, 'google', false, now)
  const app = makeApp(now)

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
