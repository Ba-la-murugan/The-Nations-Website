import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto'
import type { Pool } from 'pg'

// Web Push (S21, T-P8-03): the message is encrypted for one device (RFC 8291,
// AES-128-GCM, "aes128gcm" coding from RFC 8188) and signed for the push
// service (VAPID, RFC 8292). Only node:crypto is used, so no dependency arrives
// with this feature. The site never sends a notification's text to anyone but
// the device it belongs to, and a device that answers "gone" is removed.

export type PushKeys = { publicKey: string; privateKey: string; subject: string }

export type Subscription = {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

export type SendResult = 'sent' | 'gone' | 'failed'

const RECORD_SIZE = 4096
const TTL_SECONDS = 24 * 60 * 60
const MAX_ATTEMPTS = 3
const SEND_TIMEOUT_MS = 10_000
export const BASE64URL_RE = /^[A-Za-z0-9_-]+={0,2}$/
const WNS_HOST_RE = /^[a-z0-9-]+\.notify\.windows\.com$/i
const APPLE_SUBDOMAIN_RE = /^[a-z0-9-]+\.push\.apple\.com$/i

export function base64UrlToBuffer(value: string): Buffer {
  return Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
}

export function bufferToBase64Url(value: Buffer): string {
  return value.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// SECURITY T20: only the real browser push services over default HTTPS (443)
// with no embedded credentials or custom ports are accepted, both when saving a
// subscription and again before sending an outbound request.
export function pushEndpointAllowed(endpoint: string): boolean {
  try {
    const url = new URL(endpoint)
    if (url.protocol !== 'https:') return false
    if (url.username !== '' || url.password !== '' || url.port !== '') return false
    if (url.pathname.length <= 1) return false

    const host = url.hostname.toLowerCase()
    return (
      host === 'fcm.googleapis.com' ||
      host === 'updates.push.services.mozilla.com' ||
      host === 'push.services.mozilla.com' ||
      host === 'web.push.apple.com' ||
      WNS_HOST_RE.test(host) ||
      APPLE_SUBDOMAIN_RE.test(host)
    )
  } catch {
    return false
  }
}

export function isValidPushKeys(p256dh: string, auth: string): boolean {
  if (!BASE64URL_RE.test(p256dh) || !BASE64URL_RE.test(auth)) return false
  const deviceKey = base64UrlToBuffer(p256dh)
  const authSecret = base64UrlToBuffer(auth)
  return deviceKey.length === 65 && deviceKey[0] === 0x04 && authSecret.length === 16
}

// The key pair is stored as the browser sees it: the public key as the raw
// uncompressed point (65 bytes, starting with 0x04) and the private key as the
// 32-byte scalar, both base64url.
export function vapidPrivateKey(keys: PushKeys) {
  if (!BASE64URL_RE.test(keys.publicKey)) {
    throw new Error('PUSH_PUBLIC_KEY is not a valid P-256 public key.')
  }
  if (!BASE64URL_RE.test(keys.privateKey)) {
    throw new Error('PUSH_PRIVATE_KEY is not a valid P-256 private key.')
  }

  const publicKey = base64UrlToBuffer(keys.publicKey)
  const privateKey = base64UrlToBuffer(keys.privateKey)

  if (publicKey.length !== 65 || publicKey[0] !== 0x04) {
    throw new Error('PUSH_PUBLIC_KEY is not a valid P-256 public key.')
  }
  if (privateKey.length !== 32) {
    throw new Error('PUSH_PRIVATE_KEY is not a valid P-256 private key.')
  }

  let derivedPublicKey: Buffer
  try {
    const ecdh = createECDH('prime256v1')
    ecdh.setPrivateKey(privateKey)
    derivedPublicKey = ecdh.getPublicKey()
  } catch {
    throw new Error('PUSH_PRIVATE_KEY is not a valid P-256 private key.')
  }

  if (!derivedPublicKey.equals(publicKey)) {
    throw new Error('PUSH_PUBLIC_KEY does not match PUSH_PRIVATE_KEY on P-256.')
  }

  return createPrivateKey({
    format: 'jwk',
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: bufferToBase64Url(publicKey.subarray(1, 33)),
      y: bufferToBase64Url(publicKey.subarray(33, 65)),
      d: bufferToBase64Url(privateKey),
    },
  })
}

// The Authorization header the push service checks (RFC 8292). The signature is
// raw (IEEE P1363), which is what JWS ES256 expects.
export function vapidHeader(keys: PushKeys, endpoint: string, now: Date = new Date()): string {
  const audience = new URL(endpoint).origin
  const header = bufferToBase64Url(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = bufferToBase64Url(
    Buffer.from(
      JSON.stringify({
        aud: audience,
        exp: Math.floor(now.getTime() / 1000) + 12 * 60 * 60,
        sub: keys.subject,
      }),
    ),
  )
  const signingInput = `${header}.${claims}`
  const signature = sign('sha256', Buffer.from(signingInput), {
    key: vapidPrivateKey(keys),
    dsaEncoding: 'ieee-p1363',
  })

  return `vapid t=${signingInput}.${bufferToBase64Url(signature)}, k=${keys.publicKey}`
}

export type Encrypted = {
  body: Buffer
  salt: Buffer
  ephemeral: Buffer
  key: Buffer
  nonce: Buffer
}

// One message for one device (RFC 8291): a fresh ECDH key pair, then HKDF with
// the device's auth secret, then AES-128-GCM. The body carries the salt, the
// record size and the ephemeral public key in front of the ciphertext.
export function encryptPayload(
  payload: Buffer,
  p256dh: string,
  auth: string,
  options: { salt?: Buffer; ephemeral?: Buffer } = {},
): Encrypted {
  const deviceKey = base64UrlToBuffer(p256dh)
  const authSecret = base64UrlToBuffer(auth)

  if (deviceKey.length !== 65 || deviceKey[0] !== 0x04) {
    throw new Error('The device key is not a P-256 public key.')
  }
  if (authSecret.length !== 16) {
    throw new Error('The device auth secret is not 16 bytes.')
  }

  const ecdh = createECDH('prime256v1')
  // A fixed key is only for the tests, which need to read the message back.
  let ephemeral: Buffer

  if (options.ephemeral) {
    ecdh.setPrivateKey(options.ephemeral)
    ephemeral = ecdh.getPublicKey()
  } else {
    ephemeral = ecdh.generateKeys()
  }

  const secret = ecdh.computeSecret(deviceKey)

  // auth_info = "WebPush: info" || 0x00 || device public key || ephemeral key.
  const authInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'binary'), deviceKey, ephemeral])
  const ikm = Buffer.from(hkdfSync('sha256', secret, authSecret, authInfo, 32))

  const salt = options.salt ?? randomBytes(16)
  const key = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'binary'), 16),
  )
  const nonce = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'binary'), 12),
  )

  // The last record ends with 0x02; there is no extra padding.
  const plain = Buffer.concat([payload, Buffer.from([0x02])])
  const cipher = createCipheriv('aes-128-gcm', key, nonce)
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()])

  const header = Buffer.alloc(16 + 4 + 1 + 65)
  salt.copy(header, 0)
  header.writeUInt32BE(RECORD_SIZE, 16)
  header.writeUInt8(65, 20)
  ephemeral.copy(header, 21)

  return { body: Buffer.concat([header, ciphertext]), salt, ephemeral, key, nonce }
}

// S21's text rules: plain text, at most 120 characters, and a link that stays
// on the site.
export function pushMessage(body: string, link: string | null): { title: string; body: string; link: string } {
  // Reject protocol-relative (`//`), backslash (`/\`), and control characters.
  const safe =
    // eslint-disable-next-line no-control-regex
    link && link.startsWith('/') && !link.startsWith('//') && !/[\u0000-\u001f\u007f\\]/.test(link)
      ? link
      : '/app'

  return {
    title: 'The Nations',
    body: body.slice(0, 120),
    link: safe,
  }
}

export async function sendPush(
  keys: PushKeys,
  subscription: Subscription,
  message: { title: string; body: string; link: string },
  fetchImpl: typeof fetch = fetch,
  now: Date = new Date(),
): Promise<SendResult> {
  if (!pushEndpointAllowed(subscription.endpoint)) {
    return 'gone'
  }

  let body: Buffer

  try {
    body = encryptPayload(Buffer.from(JSON.stringify(message)), subscription.p256dh, subscription.auth).body
  } catch {
    // A device whose keys cannot be read is a failed device, not a reason to
    // stop the whole run.
    return 'failed'
  }

  try {
    const response = await fetchImpl(subscription.endpoint, {
      method: 'POST',
      headers: {
        Authorization: vapidHeader(keys, subscription.endpoint, now),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(TTL_SECONDS),
        Urgency: 'normal',
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      // The address is already on the allowlist, and a redirect must never take
      // the message somewhere else (SECURITY T20).
      redirect: 'error',
    })

    if (response.status === 404 || response.status === 410) return 'gone'
    return response.ok ? 'sent' : 'failed'
  } catch {
    return 'failed'
  }
}

export type DeliveryCounts = { sent: number; gone: number; failed: number }

type DeliveryRow = {
  notification_id: string
  subscription_id: string
  attempts: number
  body: string
  link: string | null
  endpoint: string
  p256dh: string
  auth: string
}

// The job's push step. A notification queues one row per device (the trigger in
// migration 0004), and this sends what is still open. A failure is tried again
// at the next run, at most three times in all; a "gone" device is removed with
// its subscriptions (S21).
export async function deliverQueued(
  pool: Pool,
  keys: PushKeys | null,
  fetchImpl: typeof fetch = fetch,
  now: Date = new Date(),
  limit = 100,
): Promise<DeliveryCounts> {
  const counts: DeliveryCounts = { sent: 0, gone: 0, failed: 0 }

  if (!keys) return counts

  // Drop any queued delivery whose browser endpoint has since been reassigned
  // to a different person so notifications never cross accounts.
  await pool.query(
    `DELETE FROM push_deliveries d
      USING notifications n, push_subscriptions s
      WHERE d.notification_id = n.id
        AND d.subscription_id = s.id
        AND n.person_id <> s.person_id`,
  )

  const queued = await pool.query<DeliveryRow>(
    `SELECT d.notification_id, d.subscription_id, d.attempts, n.body, n.link,
            s.endpoint, s.p256dh, s.auth
       FROM push_deliveries d
       JOIN notifications n ON n.id = d.notification_id
       JOIN push_subscriptions s ON s.id = d.subscription_id
            AND s.person_id = n.person_id
      WHERE d.done_at IS NULL AND d.attempts < $1
      ORDER BY d.created_at
      LIMIT $2`,
    [MAX_ATTEMPTS, limit],
  )

  for (const row of queued.rows) {
    const result = await sendPush(
      keys,
      {
        id: row.subscription_id,
        endpoint: row.endpoint,
        p256dh: row.p256dh,
        auth: row.auth,
      },
      pushMessage(row.body, row.link),
      fetchImpl,
      now,
    )

    if (result === 'sent') {
      counts.sent += 1
      await pool.query(
        'UPDATE push_deliveries SET attempts = attempts + 1, done_at = $3 WHERE notification_id = $1 AND subscription_id = $2',
        [row.notification_id, row.subscription_id, now],
      )
      await pool.query(
        'UPDATE push_subscriptions SET failures = 0, last_success_at = $2 WHERE id = $1',
        [row.subscription_id, now],
      )
      continue
    }

    if (result === 'gone') {
      counts.gone += 1
      // The device is gone for good: its deliveries go with it (S21).
      await pool.query('DELETE FROM push_subscriptions WHERE id = $1', [row.subscription_id])
      continue
    }

    counts.failed += 1
    const attempts = row.attempts + 1
    const finished = attempts >= MAX_ATTEMPTS

    await pool.query(
      `UPDATE push_deliveries
          SET attempts = $3, last_error = $4, done_at = CASE WHEN $5 THEN $6::timestamptz ELSE NULL END
        WHERE notification_id = $1 AND subscription_id = $2`,
      [
        row.notification_id,
        row.subscription_id,
        attempts,
        result,
        finished,
        now,
      ],
    )
    await pool.query('UPDATE push_subscriptions SET failures = failures + 1 WHERE id = $1', [
      row.subscription_id,
    ])
  }

  return counts
}
