import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Pool } from 'pg'
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto'
import {
  base64UrlToBuffer,
  bufferToBase64Url,
  deliverQueued,
  encryptPayload,
  pushMessage,
  sendPush,
  vapidHeader,
  type PushKeys,
} from '../src/push.ts'
import { pushEndpointAllowed } from '../src/http/routes-me.ts'
import { createTestPool, emptyDatabase, truncateAll } from './helpers.ts'
import { createApp } from '../src/app.ts'
import { createSession } from '../src/auth/sessions.ts'

const NOW = new Date('2026-12-01T12:00:00.000Z')
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc'

type KeyPair = { publicKey: string; privateKey: string; ecdh: ReturnType<typeof createECDH> }

function newKeyPair(): KeyPair {
  const ecdh = createECDH('prime256v1')
  const publicKey = ecdh.generateKeys()
  return {
    publicKey: bufferToBase64Url(publicKey),
    privateKey: bufferToBase64Url(ecdh.getPrivateKey()),
    ecdh,
  }
}

// The device's side of RFC 8291, so the test reads the message back exactly as
// a browser would.
function decrypt(
  body: Buffer,
  devicePrivateKey: Buffer,
  auth: Buffer,
): Buffer {
  const salt = body.subarray(0, 16)
  const idLength = body.readUInt8(20)
  const ephemeral = body.subarray(21, 21 + idLength)
  const ciphertext = body.subarray(21 + idLength)

  const ecdh = createECDH('prime256v1')
  ecdh.setPrivateKey(devicePrivateKey)
  const secret = ecdh.computeSecret(ephemeral)
  const devicePublic = ecdh.getPublicKey()

  const authInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'binary'), devicePublic, ephemeral])
  const ikm = Buffer.from(hkdfSync('sha256', secret, auth, authInfo, 32))
  const key = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'binary'), 16),
  )
  const nonce = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'binary'), 12),
  )

  const tag = ciphertext.subarray(ciphertext.length - 16)
  const data = ciphertext.subarray(0, ciphertext.length - 16)
  const decipher = createDecipheriv('aes-128-gcm', key, nonce)
  decipher.setAuthTag(tag)
  const plain = Buffer.concat([decipher.update(data), decipher.final()])

  // The last record ends with the 0x02 delimiter and then the padding.
  const end = plain.lastIndexOf(0x02)
  return plain.subarray(0, end === -1 ? plain.length : end)
}

test('only the real push services pass the allowlist', () => {
  expect(pushEndpointAllowed('https://fcm.googleapis.com/fcm/send/abc')).toBe(true)
  expect(pushEndpointAllowed('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true)
  expect(pushEndpointAllowed('https://wns2-abc.notify.windows.com/w/?token=abc')).toBe(true)
  expect(pushEndpointAllowed('https://web.push.apple.com/QG.abc')).toBe(true)

  expect(pushEndpointAllowed('https://evil.test/push')).toBe(false)
  expect(pushEndpointAllowed('http://fcm.googleapis.com/fcm/send/abc')).toBe(false)
  expect(pushEndpointAllowed('https://fcm.googleapis.com:6379/fcm/send/abc')).toBe(false)
  expect(pushEndpointAllowed('https://user:pass@fcm.googleapis.com/fcm/send/abc')).toBe(false)
  expect(pushEndpointAllowed('https://fcm.googleapis.com.evil.test/fcm/send/abc')).toBe(false)
  expect(pushEndpointAllowed('https://a.b.notify.windows.com/w/?token=abc')).toBe(false)
  expect(pushEndpointAllowed('https://notnotify.windows.com/w/?token=abc')).toBe(false)
  expect(pushEndpointAllowed('https://127.0.0.1/push')).toBe(false)
  expect(pushEndpointAllowed('https://169.254.169.254/latest/meta-data/')).toBe(false)
  expect(pushEndpointAllowed('javascript:alert(1)')).toBe(false)
  expect(pushEndpointAllowed('not a url')).toBe(false)
})

describe('the message text', () => {
  test('it is plain, at most 120 characters, and stays on the site', () => {
    const message = pushMessage('x'.repeat(200), '/pulse')

    expect(message.title).toBe('The Nations')
    expect(message.body.length).toBe(120)
    expect(message.link).toBe('/pulse')
  })

  test('a link that is not the site\'s own becomes the dashboard', () => {
    expect(pushMessage('Hi', 'https://evil.test/phish').link).toBe('/app')
    expect(pushMessage('Hi', '//evil.test').link).toBe('/app')
    expect(pushMessage('Hi', '/\\evil.test').link).toBe('/app')
    expect(pushMessage('Hi', null).link).toBe('/app')
  })
})

describe('encryption', () => {
  test('a device can read back exactly what was sent', () => {
    const device = newKeyPair()
    const auth = randomBytes(16)
    const payload = Buffer.from(JSON.stringify({ title: 'The Nations', body: 'Clan open', link: '/cwl' }))

    const encrypted = encryptPayload(payload, device.publicKey, bufferToBase64Url(auth))

    // RFC 8188's header: 16-byte salt, 4-byte record size, 1-byte key length.
    expect(encrypted.body.subarray(0, 16).equals(encrypted.salt)).toBe(true)
    expect(encrypted.body.readUInt32BE(16)).toBe(4096)
    expect(encrypted.body.readUInt8(20)).toBe(65)
    expect(encrypted.body[21]).toBe(0x04)

    const plain = decrypt(encrypted.body, device.ecdh.getPrivateKey(), auth)
    expect(plain.equals(payload)).toBe(true)
  })

  test('two messages for one device never share a salt or a key', () => {
    const device = newKeyPair()
    const auth = randomBytes(16)
    const payload = Buffer.from('same text')

    const first = encryptPayload(payload, device.publicKey, bufferToBase64Url(auth))
    const second = encryptPayload(payload, device.publicKey, bufferToBase64Url(auth))

    expect(first.salt.equals(second.salt)).toBe(false)
    expect(first.ephemeral.equals(second.ephemeral)).toBe(false)
    expect(first.key.equals(second.key)).toBe(false)
    expect(first.body.equals(second.body)).toBe(false)
  })

  test('a malformed device key or auth secret is refused', () => {
    const device = newKeyPair()
    const auth = bufferToBase64Url(randomBytes(16))

    expect(() => encryptPayload(Buffer.from('x'), 'not a key', auth)).toThrow()
    expect(() => encryptPayload(Buffer.from('x'), device.publicKey, bufferToBase64Url(randomBytes(4)))).toThrow()
  })
})

describe('signing', () => {
  const keys: PushKeys = {
    ...newKeyPair(),
    subject: 'mailto:leaders@thenations.gg',
  }

  test('the VAPID JWT carries the service address and can be verified', () => {
    const header = vapidHeader(keys, ENDPOINT, NOW)
    expect(header.startsWith('vapid t=')).toBe(true)
    expect(header).toContain(`, k=${keys.publicKey}`)

    const token = header.slice('vapid t='.length, header.indexOf(', k='))
    const [head, claims, signature] = token.split('.')
    expect(head && claims && signature).toBeTruthy()

    const headerJson = JSON.parse(base64UrlToBuffer(head).toString('utf8'))
    expect(headerJson).toEqual({ typ: 'JWT', alg: 'ES256' })

    const claimsJson = JSON.parse(base64UrlToBuffer(claims).toString('utf8'))
    expect(claimsJson.aud).toBe('https://fcm.googleapis.com')
    expect(claimsJson.sub).toBe('mailto:leaders@thenations.gg')
    expect(claimsJson.exp).toBe(Math.floor(NOW.getTime() / 1000) + 12 * 60 * 60)

    const publicKey = createPublicKey({
      format: 'jwk',
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: bufferToBase64Url(base64UrlToBuffer(keys.publicKey).subarray(1, 33)),
        y: bufferToBase64Url(base64UrlToBuffer(keys.publicKey).subarray(33, 65)),
      },
    })

    const good = verify(
      'sha256',
      Buffer.from(`${head}.${claims}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      base64UrlToBuffer(signature),
    )
    expect(good).toBe(true)

    // A changed claim is no longer signed.
    const tampered = verify(
      'sha256',
      Buffer.from(`${head}.${claims}x`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      base64UrlToBuffer(signature),
    )
    expect(tampered).toBe(false)
  })
})

describe('sending', () => {
  const keys: PushKeys = { ...newKeyPair(), subject: 'mailto:leaders@thenations.gg' }
  const device = newKeyPair()
  const subscription = {
    id: 'sub-1',
    endpoint: ENDPOINT,
    p256dh: device.publicKey,
    auth: bufferToBase64Url(randomBytes(16)),
  }

  test('a 201 is a sent message, with the Web Push headers', async () => {
    const seen: { url: string; headers: Record<string, string>; body: Uint8Array; redirect?: RequestRedirect }[] = []
    const fake = (async (url: string, init: RequestInit) => {
      seen.push({
        url,
        headers: init.headers as Record<string, string>,
        body: init.body as Uint8Array,
        redirect: init.redirect,
      })
      return new Response(null, { status: 201 })
    }) as unknown as typeof fetch

    const result = await sendPush(keys, subscription, { title: 'The Nations', body: 'Hi', link: '/app' }, fake, NOW)

    expect(result).toBe('sent')
    expect(seen).toHaveLength(1)
    expect(seen[0]?.headers['Content-Encoding']).toBe('aes128gcm')
    expect(seen[0]?.headers.Authorization.startsWith('vapid t=')).toBe(true)
    expect(seen[0]?.headers.TTL).toBe('86400')
    expect(seen[0]?.body.length).toBeGreaterThan(86)
    // A redirect must never carry the message to another address.
    expect(seen[0]?.redirect).toBe('error')
  })

  test('404 and 410 mean the device is gone; a 500 or a bad key is a failure', async () => {
    const gone = (async () => new Response(null, { status: 410 })) as unknown as typeof fetch
    const missing = (async () => new Response(null, { status: 404 })) as unknown as typeof fetch
    const broken = (async () => new Response(null, { status: 500 })) as unknown as typeof fetch
    const offline = (async () => {
      throw new Error('no route')
    }) as unknown as typeof fetch

    const message = { title: 'The Nations', body: 'Hi', link: '/app' }
    expect(await sendPush(keys, subscription, message, gone, NOW)).toBe('gone')
    expect(await sendPush(keys, subscription, message, missing, NOW)).toBe('gone')
    expect(await sendPush(keys, subscription, message, broken, NOW)).toBe('failed')
    expect(await sendPush(keys, subscription, message, offline, NOW)).toBe('failed')
    expect(
      await sendPush(keys, { ...subscription, p256dh: 'bad' }, message, broken, NOW),
    ).toBe('failed')
  })
})

describe('the delivery queue', () => {
  let pool: Pool
  const keys: PushKeys = { ...newKeyPair(), subject: 'mailto:leaders@thenations.gg' }
  const device = newKeyPair()

  beforeAll(async () => {
    pool = createTestPool()
    await emptyDatabase(pool)
    const { migrate } = await import('../src/migrations.ts')
    await migrate(pool)
  })

  beforeEach(async () => {
    await truncateAll(pool)
    await pool.query(`INSERT INTO people (id, display_name) VALUES ('person-1', 'Test Person')`)
    await pool.query(
      `INSERT INTO push_subscriptions (id, person_id, endpoint, p256dh, auth)
       VALUES ('sub-1', 'person-1', $1, $2, $3)`,
      [ENDPOINT, device.publicKey, bufferToBase64Url(randomBytes(16))],
    )
  })

  afterAll(async () => {
    await pool.end()
  })

  async function notify(id = 'note-1', person = 'person-1') {
    await pool.query(
      `INSERT INTO notifications (id, person_id, kind, body, link)
       VALUES ($1, $2, 'announcement', 'New on Pulse: hello', '/pulse')`,
      [id, person],
    )
  }

  test('a notification queues one delivery for each of the person\'s devices', async () => {
    await pool.query(
      `INSERT INTO push_subscriptions (id, person_id, endpoint, p256dh, auth)
       VALUES ('sub-2', 'person-1', 'https://updates.push.services.mozilla.com/wpush/v2/x', $1, $2)`,
      [device.publicKey, bufferToBase64Url(randomBytes(16))],
    )
    await notify()

    const rows = await pool.query<{ notification_id: string; subscription_id: string }>(
      'SELECT notification_id, subscription_id FROM push_deliveries ORDER BY subscription_id',
    )
    expect(rows.rows.map((row) => row.subscription_id)).toEqual(['sub-1', 'sub-2'])
    expect(rows.rows.every((row) => row.notification_id === 'note-1')).toBe(true)
  })

  test('a sent message is done once and marks the device good', async () => {
    await notify()
    const fake = (async () => new Response(null, { status: 201 })) as unknown as typeof fetch

    const counts = await deliverQueued(pool, keys, fake, NOW)
    expect(counts).toEqual({ sent: 1, gone: 0, failed: 0 })

    const delivery = await pool.query<{ attempts: number; done_at: Date | null }>(
      'SELECT attempts, done_at FROM push_deliveries',
    )
    expect(delivery.rows[0]?.attempts).toBe(1)
    expect(delivery.rows[0]?.done_at).not.toBeNull()

    const again = await deliverQueued(pool, keys, fake, NOW)
    expect(again).toEqual({ sent: 0, gone: 0, failed: 0 })

    const sub = await pool.query<{ failures: number; last_success_at: Date | null }>(
      'SELECT failures, last_success_at FROM push_subscriptions',
    )
    expect(sub.rows[0]?.failures).toBe(0)
    expect(sub.rows[0]?.last_success_at).not.toBeNull()
  })

  test('a gone device is removed with its deliveries', async () => {
    await notify()
    const fake = (async () => new Response(null, { status: 410 })) as unknown as typeof fetch

    const counts = await deliverQueued(pool, keys, fake, NOW)
    expect(counts.gone).toBe(1)

    const subs = await pool.query('SELECT 1 FROM push_subscriptions')
    expect(subs.rowCount).toBe(0)
    const deliveries = await pool.query('SELECT 1 FROM push_deliveries')
    expect(deliveries.rowCount).toBe(0)
  })

  test('a failure is tried again, at most three times in all', async () => {
    await notify()
    const fake = (async () => new Response(null, { status: 503 })) as unknown as typeof fetch

    expect(await deliverQueued(pool, keys, fake, NOW)).toEqual({ sent: 0, gone: 0, failed: 1 })
    expect(await deliverQueued(pool, keys, fake, NOW)).toEqual({ sent: 0, gone: 0, failed: 1 })
    expect(await deliverQueued(pool, keys, fake, NOW)).toEqual({ sent: 0, gone: 0, failed: 1 })

    const delivery = await pool.query<{ attempts: number; done_at: Date | null; last_error: string }>(
      'SELECT attempts, done_at, last_error FROM push_deliveries',
    )
    expect(delivery.rows[0]?.attempts).toBe(3)
    expect(delivery.rows[0]?.done_at).not.toBeNull()
    expect(delivery.rows[0]?.last_error).toBe('failed')

    // Nothing is tried a fourth time.
    expect(await deliverQueued(pool, keys, fake, NOW)).toEqual({ sent: 0, gone: 0, failed: 0 })

    const sub = await pool.query<{ failures: number }>('SELECT failures FROM push_subscriptions')
    expect(sub.rows[0]?.failures).toBe(3)
  })

  test('without keys nothing is sent and nothing is marked done', async () => {
    await notify()
    const fake = vi.fn() as unknown as typeof fetch

    expect(await deliverQueued(pool, null, fake, NOW)).toEqual({ sent: 0, gone: 0, failed: 0 })
    const delivery = await pool.query<{ attempts: number }>('SELECT attempts FROM push_deliveries')
    expect(delivery.rows[0]?.attempts).toBe(0)
  })

  test('does not leak person A queued push notifications when person B claims the same browser endpoint', async () => {
    await notify('note-secret', 'person-1')
    await pool.query(`INSERT INTO people (id, display_name) VALUES ('person-2', 'Other User')`)
    const deviceB = newKeyPair()
    await pool.query(
      `UPDATE push_subscriptions SET person_id = 'person-2', p256dh = $1, auth = $2 WHERE id = 'sub-1'`,
      [deviceB.publicKey, bufferToBase64Url(randomBytes(16))],
    )

    const fake = vi.fn(async () => new Response(null, { status: 201 })) as unknown as typeof fetch
    const counts = await deliverQueued(pool, keys, fake, NOW)

    expect(counts).toEqual({ sent: 0, gone: 0, failed: 0 })
    expect(fake).not.toHaveBeenCalled()
    expect((await pool.query('SELECT 1 FROM push_deliveries')).rowCount).toBe(0)
  })

  test('sendPush refuses a disallowed endpoint at send time without making a network request', async () => {
    const fake = vi.fn(async () => new Response(null, { status: 201 })) as unknown as typeof fetch
    const result = await sendPush(
      keys,
      {
        id: 'bad-sub',
        endpoint: 'https://fcm.googleapis.com:6379/fcm/send/ssrf',
        p256dh: device.publicKey,
        auth: bufferToBase64Url(randomBytes(16)),
      },
      { title: 'The Nations', body: 'Hello', link: '/app' },
      fake,
      NOW,
    )
    expect(result).toBe('gone')
    expect(fake).not.toHaveBeenCalled()
  })

  test('push subscription cap uses hit() so delete + re-add cannot bypass 10/day, and upsert resets failures', async () => {
    const token = await createSession(pool, 'person-1', 'discord', true)
    const cookie = `__Host-tn_session=${token}`
    const app = createApp(pool, { servePages: false, now: () => NOW })

    // Give existing sub-1 prior failures, then re-subscribe the same endpoint and verify failures resets to 0.
    await pool.query("UPDATE push_subscriptions SET failures = 3 WHERE id = 'sub-1'")
    const authSecret = bufferToBase64Url(randomBytes(16))

    const upsertRes = await app.request('/api/push/subscriptions', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: ENDPOINT,
        keys: { p256dh: device.publicKey, auth: authSecret },
      }),
    })
    expect(upsertRes.status).toBe(200)

    const resetRow = await pool.query<{ failures: number }>(
      "SELECT failures FROM push_subscriptions WHERE id = 'sub-1'",
    )
    expect(resetRow.rows[0]?.failures).toBe(0)

    // Delete + re-add 9 more times (total 10 allowed today).
    for (let i = 2; i <= 10; i += 1) {
      const ep = `https://fcm.googleapis.com/fcm/send/device-${i}`
      const add = await app.request('/api/push/subscriptions', {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: ep,
          keys: { p256dh: device.publicKey, auth: authSecret },
        }),
      })
      expect(add.status).toBe(200)

      const del = await app.request('/api/push/subscriptions', {
        method: 'DELETE',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: ep }),
      })
      expect(del.status).toBe(200)
    }

    // Even though only 1 subscription row remains, the 11th registration today is blocked with 429.
    const eleventh = await app.request('/api/push/subscriptions', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: 'https://fcm.googleapis.com/fcm/send/device-11',
        keys: { p256dh: device.publicKey, auth: authSecret },
      }),
    })
    expect(eleventh.status).toBe(429)
  })

  test('POST /api/auth/logout-everywhere removes only the caller push subscriptions', async () => {
    await pool.query(`INSERT INTO people (id, display_name) VALUES ('person-2', 'Other User')`)
    await pool.query(
      `INSERT INTO push_subscriptions (id, person_id, endpoint, p256dh, auth)
       VALUES ('sub-2', 'person-2', 'https://fcm.googleapis.com/fcm/send/other', $1, $2)`,
      [device.publicKey, bufferToBase64Url(randomBytes(16))],
    )

    const token = await createSession(pool, 'person-1', 'discord', true)
    const app = createApp(pool, { servePages: false, now: () => NOW })

    const res = await app.request('/api/auth/logout-everywhere', {
      method: 'POST',
      headers: { Cookie: `__Host-tn_session=${token}` },
    })
    expect(res.status).toBe(200)

    const remaining = await pool.query<{ id: string; person_id: string }>(
      'SELECT id, person_id FROM push_subscriptions ORDER BY id',
    )
    expect(remaining.rows).toEqual([{ id: 'sub-2', person_id: 'person-2' }])
  })
})
