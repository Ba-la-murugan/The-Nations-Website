import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto'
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

function cborUint(major: number, n: number): Buffer {
  const prefix = major << 5
  if (n < 24) return Buffer.from([prefix | n])
  if (n < 256) return Buffer.from([prefix | 24, n])
  if (n < 65536) {
    const out = Buffer.alloc(3)
    out[0] = prefix | 25
    out.writeUInt16BE(n, 1)
    return out
  }
  const out = Buffer.alloc(5)
  out[0] = prefix | 26
  out.writeUInt32BE(n, 1)
  return out
}

function cborInt(n: number): Buffer {
  return n >= 0 ? cborUint(0, n) : cborUint(1, -1 - n)
}

function cborBytes(buf: Buffer): Buffer {
  return Buffer.concat([cborUint(2, buf.length), buf])
}

function cborText(str: string): Buffer {
  const buf = Buffer.from(str, 'utf8')
  return Buffer.concat([cborUint(3, buf.length), buf])
}

function cborMap(entries: [Buffer, Buffer][]): Buffer {
  return Buffer.concat([cborUint(5, entries.length), ...entries.flat()])
}

function makeVirtualAuthenticator() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string }
  const credIdBytes = randomBytes(32)
  const credId = credIdBytes.toString('base64url')
  const rpIdHash = createHash('sha256').update(new URL(ORIGIN).hostname).digest()

  const cosePublicKey = cborMap([
    [cborInt(1), cborInt(2)], // kty: EC2
    [cborInt(3), cborInt(-7)], // alg: ES256
    [cborInt(-1), cborInt(1)], // crv: P-256
    [cborInt(-2), cborBytes(Buffer.from(jwk.x, 'base64url'))],
    [cborInt(-3), cborBytes(Buffer.from(jwk.y, 'base64url'))],
  ])

  return {
    credId,
    registrationResponse(
      challenge: string,
      overrides: { publicKeyAlgorithm?: unknown; transports?: unknown; uv?: boolean } = {},
    ) {
      const clientData = Buffer.from(
        JSON.stringify({ type: 'webauthn.create', challenge, origin: ORIGIN, crossOrigin: false }),
      )
      const credIdLen = Buffer.alloc(2)
      credIdLen.writeUInt16BE(credIdBytes.length, 0)
      const flags = overrides.uv === false ? 0x41 : 0x45 // UP | AT (+ UV when true)
      const authData = Buffer.concat([
        rpIdHash,
        Buffer.from([flags]),
        Buffer.alloc(4), // signCount = 0
        Buffer.alloc(16), // aaguid
        credIdLen,
        credIdBytes,
        cosePublicKey,
      ])
      const attestationObject = cborMap([
        [cborText('fmt'), cborText('none')],
        [cborText('attStmt'), cborMap([])],
        [cborText('authData'), cborBytes(authData)],
      ])
      return {
        id: credId,
        rawId: credId,
        type: 'public-key' as const,
        authenticatorAttachment: 'platform' as const,
        clientExtensionResults: { credProps: { rk: true } },
        response: {
          clientDataJSON: clientData.toString('base64url'),
          attestationObject: attestationObject.toString('base64url'),
          authenticatorData: authData.toString('base64url'),
          transports: 'transports' in overrides ? overrides.transports : ['internal', 'hybrid'],
          publicKeyAlgorithm:
            'publicKeyAlgorithm' in overrides ? overrides.publicKeyAlgorithm : -7,
        },
      }
    },
    authenticationResponse(challenge: string, signCount = 1, options: { uv?: boolean } = {}) {
      const clientData = Buffer.from(
        JSON.stringify({ type: 'webauthn.get', challenge, origin: ORIGIN, crossOrigin: false }),
      )
      const counter = Buffer.alloc(4)
      counter.writeUInt32BE(signCount, 0)
      const flags = options.uv === false ? 0x01 : 0x05 // UP (+ UV when true)
      const authenticatorData = Buffer.concat([rpIdHash, Buffer.from([flags]), counter])
      const clientDataHash = createHash('sha256').update(clientData).digest()
      const signature = sign('sha256', Buffer.concat([authenticatorData, clientDataHash]), privateKey)
      return {
        id: credId,
        rawId: credId,
        type: 'public-key' as const,
        authenticatorAttachment: 'platform' as const,
        clientExtensionResults: {},
        response: {
          clientDataJSON: clientData.toString('base64url'),
          authenticatorData: authenticatorData.toString('base64url'),
          signature: signature.toString('base64url'),
        },
      }
    },
  }
}

function fakeAssertionPayload(id = 'non-existent-cred') {
  return {
    id,
    rawId: id,
    type: 'public-key' as const,
    response: {
      clientDataJSON: 'e30',
      authenticatorData: 'e30',
      signature: 'e30',
    },
  }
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
  const body = (await okRes.json()) as {
    options: {
      rp: { id: string }
      challenge: string
      authenticatorSelection?: { userVerification?: string }
    }
  }
  expect(body.options.rp.id).toBe('thenations.test')
  expect(body.options.challenge).toBeTruthy()
  expect(body.options.authenticatorSelection?.userVerification).toBe('required')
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
  const startPayload = (await start.json()) as { options: { userVerification?: string } }
  expect(startPayload.options.userVerification).toBe('required')

  // Incomplete assertion payload missing required WebAuthn fields -> 400
  const incompleteFinish = await app.request('/api/auth/passkey/finish', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_passkey=${challengeCookie}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ response: { id: 'non-existent-cred' } }),
  })
  expect(incompleteFinish.status).toBe(400)

  // Invalid credential ID -> generic 401 and challenge is consumed.
  const finish = await app.request('/api/auth/passkey/finish', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_passkey=${challengeCookie}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ response: fakeAssertionPayload('non-existent-cred') }),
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
    body: JSON.stringify({ response: fakeAssertionPayload('non-existent-cred') }),
  })
  expect(expFinish.status).toBe(401)

  // Missing cookie -> 401.
  const noCookie = await app.request('/api/auth/passkey/finish', {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ response: fakeAssertionPayload('non-existent-cred') }),
  })
  expect(noCookie.status).toBe(401)
})

test('real browser passkey registration with numeric publicKeyAlgorithm (-7) and future transports succeeds end-to-end', async () => {
  const personId = await seedPerson('Grace', { withGoogle: true })
  const sessionToken = await createSession(pool, personId, 'google', false, NOW)
  const app = makeApp(NOW)
  const authn = makeVirtualAuthenticator()

  const startReg = await app.request('/api/me/passkeys/register/start', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ label: 'Pixel Passkey' }),
  })
  expect(startReg.status).toBe(200)
  const regCookie = cookieValue(startReg.headers.get('set-cookie'), '__Host-tn_passkey')
  const { options: regOptions } = (await startReg.json()) as { options: { challenge: string } }

  const finishReg = await app.request('/api/me/passkeys/register/finish', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${sessionToken}; __Host-tn_passkey=${regCookie}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      response: authn.registrationResponse(regOptions.challenge, {
        publicKeyAlgorithm: -7,
        transports: ['internal', 'future-transport'],
      }),
    }),
  })
  expect(finishReg.status).toBe(200)
  const regBody = (await finishReg.json()) as { ok: boolean; passkey: { id: string; label: string } }
  expect(regBody.ok).toBe(true)
  expect(regBody.passkey).toMatchObject({ id: authn.credId, label: 'Pixel Passkey' })

  const stored = await pool.query<{ id: string; transports: string[] }>(
    'SELECT id, transports FROM passkeys WHERE person_id = $1',
    [personId],
  )
  expect(stored.rows).toEqual([{ id: authn.credId, transports: ['internal', 'future-transport'] }])

  const list = await app.request('/api/me/passkeys', {
    headers: { Cookie: `__Host-tn_session=${sessionToken}` },
  })
  expect(list.status).toBe(200)
  expect(((await list.json()) as { passkeys: { id: string }[] }).passkeys.map((p) => p.id)).toEqual([
    authn.credId,
  ])
})

test.each([
  { label: 'string numeric COSE id', publicKeyAlgorithm: '-7' },
  { label: 'string algorithm name', publicKeyAlgorithm: 'ES256' },
  { label: 'non-integer float', publicKeyAlgorithm: -7.5 },
  { label: 'boolean', publicKeyAlgorithm: true },
  { label: 'null', publicKeyAlgorithm: null },
  { label: 'below COSE integer range', publicKeyAlgorithm: -65536 },
  { label: 'above COSE integer range', publicKeyAlgorithm: 65536 },
])('passkey registration rejects invalid publicKeyAlgorithm ($label) with 400', async ({ publicKeyAlgorithm }) => {
  const personId = await seedPerson('Ada', { withGoogle: true })
  const sessionToken = await createSession(pool, personId, 'google', false, NOW)
  const app = makeApp(NOW)
  const authn = makeVirtualAuthenticator()

  const startReg = await app.request('/api/me/passkeys/register/start', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ label: 'Key' }),
  })
  const regCookie = cookieValue(startReg.headers.get('set-cookie'), '__Host-tn_passkey')
  const { options } = (await startReg.json()) as { options: { challenge: string } }

  const res = await app.request('/api/me/passkeys/register/finish', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${sessionToken}; __Host-tn_passkey=${regCookie}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      response: authn.registrationResponse(options.challenge, { publicKeyAlgorithm }),
    }),
  })
  expect(res.status).toBe(400)
  const count = await pool.query('SELECT count(*)::int AS count FROM passkeys')
  expect(count.rows[0].count).toBe(0)
})

test.each([
  { label: 'empty transport string', transports: [''] },
  { label: 'too many transports', transports: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] },
  { label: 'non-string transport', transports: [123] },
])('passkey registration rejects invalid transports ($label) with 400', async ({ transports }) => {
  const personId = await seedPerson('Ada', { withGoogle: true })
  const sessionToken = await createSession(pool, personId, 'google', false, NOW)
  const app = makeApp(NOW)
  const authn = makeVirtualAuthenticator()

  const res = await app.request('/api/me/passkeys/register/finish', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      response: authn.registrationResponse('unused', { transports }),
    }),
  })
  expect(res.status).toBe(400)
})

test('passkey registration and login enforce WebAuthn user verification (UV)', async () => {
  const personId = await seedPerson('Grace', { withGoogle: true })
  const sessionToken = await createSession(pool, personId, 'google', false, NOW)
  const app = makeApp(NOW)
  const authn = makeVirtualAuthenticator()

  // 1. Registration with UV absent is rejected with 400 and stores nothing.
  const startNoUv = await app.request('/api/me/passkeys/register/start', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ label: 'No UV Key' }),
  })
  expect(startNoUv.status).toBe(200)
  const regNoUvCookie = cookieValue(startNoUv.headers.get('set-cookie'), '__Host-tn_passkey')
  const { options: regNoUvOptions } = (await startNoUv.json()) as { options: { challenge: string } }

  const finishNoUv = await app.request('/api/me/passkeys/register/finish', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${sessionToken}; __Host-tn_passkey=${regNoUvCookie}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      response: authn.registrationResponse(regNoUvOptions.challenge, { uv: false }),
    }),
  })
  expect(finishNoUv.status).toBe(400)
  expect((await pool.query('SELECT count(*)::int AS count FROM passkeys')).rows[0].count).toBe(0)

  // 2. Registration with UV present succeeds.
  const startUv = await app.request('/api/me/passkeys/register/start', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${sessionToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ label: 'Verified Key' }),
  })
  const regUvCookie = cookieValue(startUv.headers.get('set-cookie'), '__Host-tn_passkey')
  const { options: regUvOptions } = (await startUv.json()) as { options: { challenge: string } }

  const finishUv = await app.request('/api/me/passkeys/register/finish', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_session=${sessionToken}; __Host-tn_passkey=${regUvCookie}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      response: authn.registrationResponse(regUvOptions.challenge, { uv: true }),
    }),
  })
  expect(finishUv.status).toBe(200)

  // 3. Login assertion with UV absent is rejected with 401 and sets no session cookie.
  const loginStartNoUv = await app.request('/api/auth/passkey/start', {
    method: 'POST',
    headers: { Origin: ORIGIN },
  })
  expect(loginStartNoUv.status).toBe(200)
  const loginNoUvCookie = cookieValue(loginStartNoUv.headers.get('set-cookie'), '__Host-tn_passkey')
  const { options: loginNoUvOptions } = (await loginStartNoUv.json()) as {
    options: { challenge: string }
  }

  const loginFinishNoUv = await app.request('/api/auth/passkey/finish', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_passkey=${loginNoUvCookie}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      response: authn.authenticationResponse(loginNoUvOptions.challenge, 1, { uv: false }),
      returnPath: '/app/profile',
    }),
  })
  expect(loginFinishNoUv.status).toBe(401)
  expect(cookieValue(loginFinishNoUv.headers.get('set-cookie'), '__Host-tn_session')).toBeNull()

  // 4. Login assertion with UV present succeeds and establishes a valid session.
  const loginStartUv = await app.request('/api/auth/passkey/start', {
    method: 'POST',
    headers: { Origin: ORIGIN },
  })
  expect(loginStartUv.status).toBe(200)
  const loginUvCookie = cookieValue(loginStartUv.headers.get('set-cookie'), '__Host-tn_passkey')
  const { options: loginUvOptions } = (await loginStartUv.json()) as {
    options: { challenge: string }
  }

  const loginFinishUv = await app.request('/api/auth/passkey/finish', {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Cookie: `__Host-tn_passkey=${loginUvCookie}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      response: authn.authenticationResponse(loginUvOptions.challenge, 2, { uv: true }),
      returnPath: '/app/profile',
    }),
  })
  expect(loginFinishUv.status).toBe(200)
  expect(await loginFinishUv.json()).toEqual({ ok: true, redirect: '/app/profile' })
  const newSession = cookieValue(loginFinishUv.headers.get('set-cookie'), '__Host-tn_session')
  expect(newSession).toBeTruthy()

  const me = await app.request('/api/me', {
    headers: { Cookie: `__Host-tn_session=${newSession}` },
  })
  expect(await me.json()).toMatchObject({ loggedIn: true, displayName: 'Grace' })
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
