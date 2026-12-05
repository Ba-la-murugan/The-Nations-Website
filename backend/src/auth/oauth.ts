import { createHash, createPublicKey, randomBytes, timingSafeEqual, verify as verifySignature } from 'node:crypto'
import type { Pool } from 'pg'
import { hashToken } from './sessions.ts'

const TEN_MINUTES = 10 * 60 * 1000

const DISCORD_AUTHORIZE = 'https://discord.com/oauth2/authorize'
const DISCORD_TOKEN = 'https://discord.com/api/oauth2/token'
const DISCORD_ME = 'https://discord.com/api/users/@me'
const GOOGLE_AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token'
const GOOGLE_KEYS = 'https://www.googleapis.com/oauth2/v3/certs'

export type Provider = 'discord' | 'google'
export type Client = { clientId: string; clientSecret: string }

export type Profile = {
  providerUserId: string
  name: string
  pictureUrl: string | null
  discordTwoFactor: boolean
}

type FetchLike = typeof fetch

function base64url(value: Buffer): string {
  return value.toString('base64url')
}

function equal(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

export function safeReturnPath(value: string | undefined): string {
  if (!value) return '/app'
  if (value.length > 300) return '/app'
  if (!value.startsWith('/') || value.startsWith('//')) return '/app'
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return '/app'
  return value
}

type AttemptRow = {
  id_hash: string
  provider: Provider
  state: string
  pkce_verifier: string
  nonce: string | null
  purpose: string
  person_id: string | null
  return_path: string | null
  expires_at: Date
}

export type StartedAttempt = { id: string; state: string; url: string }

export async function startAttempt(
  pool: Pool,
  options: {
    provider: Provider
    client: Client
    purpose: 'login' | 'link'
    returnPath: string
    personId: string | null
    publicUrl: string
    fetchImpl?: FetchLike
    now?: Date
  },
): Promise<StartedAttempt> {
  const id = randomBytes(32).toString('base64url')
  const state = randomBytes(32).toString('base64url')
  const verifier = randomBytes(32).toString('base64url')
  const nonce = options.provider === 'google' ? randomBytes(32).toString('base64url') : null
  const challenge = base64url(createHash('sha256').update(verifier).digest())
  const now = options.now ?? new Date()
  const redirectUri = `${options.publicUrl}/api/auth/${options.provider}/callback`

  await pool.query(
    `INSERT INTO login_attempts (id_hash, provider, state, pkce_verifier, nonce, purpose, person_id, return_path, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      hashToken(id),
      options.provider,
      state,
      verifier,
      nonce,
      options.purpose,
      options.personId,
      options.returnPath,
      new Date(now.getTime() + TEN_MINUTES),
    ],
  )

  const url = new URL(options.provider === 'discord' ? DISCORD_AUTHORIZE : GOOGLE_AUTHORIZE)
  url.searchParams.set('client_id', options.client.clientId)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', options.provider === 'discord' ? 'identify' : 'openid profile')
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  if (nonce) url.searchParams.set('nonce', nonce)

  return { id, state, url: url.toString() }
}

export async function consumeAttempt(
  pool: Pool,
  options: { id: string; provider: Provider; state: string; now?: Date },
): Promise<AttemptRow | null> {
  const now = options.now ?? new Date()

  // It is deleted at once, before anything else (S4).
  const result = await pool.query<AttemptRow>(
    `DELETE FROM login_attempts
      WHERE id_hash = $1 AND provider = $2 AND expires_at > $3
      RETURNING id_hash, provider, state, pkce_verifier, nonce, purpose, person_id, return_path, expires_at`,
    [hashToken(options.id), options.provider, now],
  )

  const row = result.rows[0]
  if (!row) return null
  if (!equal(row.state, options.state)) return null

  return row
}

async function formPost(url: string, body: URLSearchParams, fetchImpl: FetchLike, init: RequestInit = {}): Promise<Response> {
  return fetchImpl(url, {
    ...init,
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      ...init.headers,
    },
    body,
  })
}

async function discordProfile(
  client: Client,
  code: string,
  verifier: string,
  redirectUri: string,
  fetchImpl: FetchLike,
): Promise<Profile> {
  const tokenResponse = await formPost(
    DISCORD_TOKEN,
    new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }),
    fetchImpl,
    {
      headers: {
        Authorization: `Basic ${Buffer.from(`${client.clientId}:${client.clientSecret}`).toString('base64')}`,
      },
    },
  ).catch(() => null)

  if (!tokenResponse?.ok) throw new Error('discord token exchange failed')

  const token = (await tokenResponse.json().catch(() => null)) as { access_token?: unknown } | null
  if (!token || typeof token.access_token !== 'string') throw new Error('discord token missing')

  const meResponse = await fetchImpl(DISCORD_ME, {
    headers: { Authorization: `Bearer ${token.access_token}`, Accept: 'application/json' },
  }).catch(() => null)

  if (!meResponse?.ok) throw new Error('discord profile failed')

  const me = (await meResponse.json().catch(() => null)) as Record<string, unknown> | null
  if (!me || typeof me.id !== 'string') throw new Error('discord profile malformed')

  const username =
    typeof me.global_name === 'string' && me.global_name.trim()
      ? me.global_name.trim()
      : typeof me.username === 'string'
        ? me.username.trim()
        : 'Discord member'

  const pictureUrl =
    typeof me.avatar === 'string' && me.id
      ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=128`
      : null

  return {
    providerUserId: me.id,
    name: username.slice(0, 60),
    pictureUrl,
    discordTwoFactor: me.mfa_enabled === true,
  }
}

type Jwk = { kid?: string; kty?: string; n?: string; e?: string; alg?: string }

let googleKeys: { keys: Jwk[]; fetchedAt: number } | null = null

async function googleJwks(now: Date): Promise<Jwk[]> {
  if (googleKeys && now.getTime() - googleKeys.fetchedAt < 60 * 60 * 1000) return googleKeys.keys

  const response = await fetch(GOOGLE_KEYS).catch(() => null)
  if (!response?.ok) throw new Error('google keys unavailable')

  const payload = (await response.json().catch(() => null)) as { keys?: unknown } | null
  const keys = Array.isArray(payload?.keys) ? (payload.keys as Jwk[]) : []
  googleKeys = { keys, fetchedAt: now.getTime() }
  return keys
}

export async function verifyGoogleIdToken(
  idToken: string,
  clientId: string,
  nonce: string,
  now: Date = new Date(),
): Promise<Record<string, unknown>> {
  const parts = idToken.split('.')
  if (parts.length !== 3) throw new Error('id token malformed')

  const [headerPart, payloadPart, signaturePart] = parts
  const header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8')) as Jwk
  const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8')) as Record<string, unknown>

  const keys = await googleJwks(now)
  const jwk = keys.find((key) => key.kid === header.kid)
  if (!jwk) throw new Error('unknown signing key')

  const key = createPublicKey({ key: jwk, format: 'jwk' })
  const valid = verifySignature(
    'RSA-SHA256',
    Buffer.from(`${headerPart}.${payloadPart}`),
    key,
    Buffer.from(signaturePart, 'base64url'),
  )

  if (!valid) throw new Error('id token signature')

  const issuer = payload.iss
  if (issuer !== 'accounts.google.com' && issuer !== 'https://accounts.google.com') {
    throw new Error('id token issuer')
  }

  if (payload.aud !== clientId) throw new Error('id token audience')
  if (typeof payload.exp !== 'number' || payload.exp * 1000 <= now.getTime()) throw new Error('id token expired')
  if (payload.nonce !== nonce) throw new Error('id token nonce')

  return payload
}

async function googleProfile(
  client: Client,
  code: string,
  verifier: string,
  redirectUri: string,
  nonce: string,
  now: Date,
): Promise<Profile> {
  const tokenResponse = await formPost(
    GOOGLE_TOKEN,
    new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: client.clientId,
      client_secret: client.clientSecret,
      code_verifier: verifier,
    }),
    fetch,
  ).catch(() => null)

  if (!tokenResponse?.ok) throw new Error('google token exchange failed')

  const token = (await tokenResponse.json().catch(() => null)) as { id_token?: unknown } | null
  if (!token || typeof token.id_token !== 'string') throw new Error('google id token missing')

  const payload = await verifyGoogleIdToken(token.id_token, client.clientId, nonce, now)
  const sub = typeof payload.sub === 'string' ? payload.sub : null
  if (!sub) throw new Error('google subject missing')

  const name = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : 'Google member'
  const pictureUrl = typeof payload.picture === 'string' && payload.picture.startsWith('https://') ? payload.picture : null

  return { providerUserId: sub, name: name.slice(0, 60), pictureUrl, discordTwoFactor: false }
}

export async function finishAttempt(
  options: {
    provider: Provider
    client: Client
    attempt: AttemptRow
    code: string
    publicUrl: string
    fetchImpl?: FetchLike
    now?: Date
  },
): Promise<Profile> {
  const redirectUri = `${options.publicUrl}/api/auth/${options.provider}/callback`
  const now = options.now ?? new Date()

  if (options.provider === 'discord') {
    return discordProfile(options.client, options.code, options.attempt.pkce_verifier, redirectUri, options.fetchImpl ?? fetch)
  }

  if (!options.attempt.nonce) throw new Error('google nonce missing')
  return googleProfile(options.client, options.code, options.attempt.pkce_verifier, redirectUri, options.attempt.nonce, now)
}
