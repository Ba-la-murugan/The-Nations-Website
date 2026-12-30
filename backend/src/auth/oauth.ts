import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Pool } from 'pg'
import { hashToken } from './sessions.ts'

const TEN_MINUTES = 10 * 60 * 1000

const DISCORD_AUTHORIZE = 'https://discord.com/oauth2/authorize'
const DISCORD_TOKEN = 'https://discord.com/api/oauth2/token'
const DISCORD_ME = 'https://discord.com/api/users/@me'
const GOOGLE_AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token'
const GOOGLE_USERINFO = 'https://openidconnect.googleapis.com/v1/userinfo'
// BAND's Open API documents no scope, no PKCE and no state echo (DEVIATIONS
// D-20): the login attempt cookie is the binding, and a state is still sent so
// any future support is verified at once.
const BAND_AUTHORIZE = 'https://auth.band.us/oauth2/authorize'
const BAND_TOKEN = 'https://auth.band.us/oauth2/token'
const BAND_PROFILE = 'https://openapi.band.us/v2/profile'

export type Provider = 'discord' | 'google' | 'band'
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
  const nonce = null
  const usesPkce = options.provider === 'discord' || options.provider === 'google'
  const challenge = usesPkce ? base64url(createHash('sha256').update(verifier).digest()) : null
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

  const authorizeBase =
    options.provider === 'discord'
      ? DISCORD_AUTHORIZE
      : options.provider === 'google'
        ? GOOGLE_AUTHORIZE
        : BAND_AUTHORIZE
  const url = new URL(authorizeBase)
  url.searchParams.set('client_id', options.client.clientId)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('state', state)

  if (options.provider === 'discord') {
    url.searchParams.set('scope', 'identify')
    url.searchParams.set('code_challenge', challenge ?? '')
    url.searchParams.set('code_challenge_method', 'S256')
  } else if (options.provider === 'google') {
    url.searchParams.set('scope', 'openid profile')
    url.searchParams.set('code_challenge', challenge ?? '')
    url.searchParams.set('code_challenge_method', 'S256')
  }

  return { id, state, url: url.toString() }
}

export async function consumeAttempt(
  pool: Pool,
  options: { id: string; provider: Provider; state: string | null; now?: Date },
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
  if (options.state !== null && !equal(row.state, options.state)) return null

  return row
}

const OAUTH_TIMEOUT_MS = 10_000

async function fetchOAuth(url: string | URL, fetchImpl: FetchLike, init: RequestInit = {}): Promise<Response> {
  return fetchImpl(url, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
  })
}

async function formPost(url: string, body: URLSearchParams, fetchImpl: FetchLike, init: RequestInit = {}): Promise<Response> {
  return fetchOAuth(url, fetchImpl, {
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

  const meResponse = await fetchOAuth(DISCORD_ME, fetchImpl, {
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

async function bandProfile(
  client: Client,
  code: string,
  redirectUri: string,
  fetchImpl: FetchLike,
): Promise<Profile> {
  const tokenUrl = new URL(BAND_TOKEN)
  tokenUrl.searchParams.set('grant_type', 'authorization_code')
  tokenUrl.searchParams.set('code', code)
  tokenUrl.searchParams.set('redirect_uri', redirectUri)

  const tokenResponse = await fetchOAuth(tokenUrl, fetchImpl, {
    method: 'GET',
    headers: {
      Authorization: `Basic ${Buffer.from(`${client.clientId}:${client.clientSecret}`).toString('base64')}`,
      Accept: 'application/json',
    },
  }).catch(() => null)

  if (!tokenResponse?.ok) throw new Error('band token exchange failed')

  const token = (await tokenResponse.json().catch(() => null)) as { access_token?: unknown } | null
  if (!token || typeof token.access_token !== 'string') throw new Error('band token missing')

  const profileUrl = new URL(BAND_PROFILE)
  profileUrl.searchParams.set('access_token', token.access_token)

  const profileResponse = await fetchOAuth(profileUrl, fetchImpl, {
    headers: { Accept: 'application/json' },
  }).catch(() => null)

  if (!profileResponse?.ok) throw new Error('band profile failed')

  const payload = (await profileResponse.json().catch(() => null)) as
    | { result_code?: unknown; result_data?: Record<string, unknown> }
    | null

  if (!payload || payload.result_code !== 1 || !payload.result_data) throw new Error('band profile malformed')

  const userKey = payload.result_data.user_key
  if (typeof userKey !== 'string' || !userKey) throw new Error('band user key missing')

  const rawName = payload.result_data.name
  const name = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : 'BAND member'
  const rawPicture = payload.result_data.profile_image_url
  const pictureUrl =
    typeof rawPicture === 'string' && rawPicture.startsWith('https://') ? rawPicture.slice(0, 500) : null

  return { providerUserId: userKey, name: name.slice(0, 60), pictureUrl, discordTwoFactor: false }
}

async function googleProfile(
  client: Client,
  code: string,
  verifier: string,
  redirectUri: string,
  fetchImpl: FetchLike,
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
    fetchImpl,
  ).catch(() => null)

  if (!tokenResponse?.ok) throw new Error('google token exchange failed')

  const token = (await tokenResponse.json().catch(() => null)) as { access_token?: unknown } | null
  if (!token || typeof token.access_token !== 'string') throw new Error('google token missing')

  const userResponse = await fetchOAuth(GOOGLE_USERINFO, fetchImpl, {
    headers: { Authorization: `Bearer ${token.access_token}`, Accept: 'application/json' },
  }).catch(() => null)

  if (!userResponse?.ok) throw new Error('google profile failed')

  const user = (await userResponse.json().catch(() => null)) as Record<string, unknown> | null
  if (!user || typeof user.sub !== 'string' || !user.sub) throw new Error('google profile malformed')

  const rawName = user.name
  const name = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : 'Google member'
  const rawPicture = user.picture
  const pictureUrl =
    typeof rawPicture === 'string' && rawPicture.startsWith('https://') ? rawPicture.slice(0, 500) : null

  return {
    providerUserId: user.sub,
    name: name.slice(0, 60),
    pictureUrl,
    discordTwoFactor: false,
  }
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

  if (options.provider === 'discord') {
    return discordProfile(options.client, options.code, options.attempt.pkce_verifier, redirectUri, options.fetchImpl ?? fetch)
  }

  if (options.provider === 'google') {
    return googleProfile(options.client, options.code, options.attempt.pkce_verifier, redirectUri, options.fetchImpl ?? fetch)
  }

  return bandProfile(options.client, options.code, redirectUri, options.fetchImpl ?? fetch)
}
