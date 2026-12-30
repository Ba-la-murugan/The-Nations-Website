import { base64UrlToBuffer } from './push.ts'

// The settings the server needs. Database addresses and secrets have no
// defaults: a missing one stops the start instead of letting the site fall back
// to another database (DEC-02, T-P1-04). Optional integrations stay optional and
// answer "not set up yet" until the owner adds them.
export type OAuthClient = { clientId: string; clientSecret: string }

export type PushKeys = { publicKey: string; privateKey: string; subject: string }

export type Config = {
  databaseUrl: string
  port: number
  host: string
  pagesDir: string
  production: boolean
  publicUrl: string | null
  homeClanTags: string[]
  clashApiKey: string | null
  botWrites: boolean
  clanWeightsLink: string | null
  warWeightsLink: string | null
  resultsViewUrl: string | null
  discord: OAuthClient | null
  google: OAuthClient | null
  band: OAuthClient | null
  push: PushKeys | null
}

// The six home clans (LEGACY_MAP section 6). The owner confirms them at T-P2-01;
// the setting overrides this list.
export const DEFAULT_HOME_CLANS = [
  '#QPGPQ0RP',
  '#CYPJC0PJ',
  '#220QRJLLY',
  '#VCGQYJP2',
  '#C0GCU2CC',
  '#220RPYV8R',
]

const TAG = /^#[0289PYLQGRJCUV]{3,15}$/

function httpsOrNull(
  value: string | undefined,
  name: string,
  allowedHost?: string,
): string | null {
  const trimmed = value?.trim()
  if (!trimmed) return null

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error(`${name} must be a valid https:// address.`)
  }

  if (parsed.protocol !== 'https:' || !parsed.hostname) {
    throw new Error(`${name} must be an https:// address.`)
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${name} must not carry credentials.`)
  }
  if (allowedHost && parsed.hostname !== allowedHost) {
    throw new Error(`${name} must use host ${allowedHost}.`)
  }

  return parsed.toString()
}

function readTags(value: string | undefined): string[] {
  if (!value?.trim()) return DEFAULT_HOME_CLANS

  const tags = value
    .split(',')
    .map((tag) => tag.trim().toUpperCase().replace(/^#?/, '#'))
    .filter((tag) => tag.length > 0)

  for (const tag of tags) {
    if (!TAG.test(tag)) throw new Error(`HOME_CLAN_TAGS has an invalid tag: ${tag}`)
  }

  return [...new Set(tags)]
}

function readClient(
  name: string,
  id: string | undefined,
  secret: string | undefined,
): OAuthClient | null {
  const clientId = id?.trim() || ''
  const clientSecret = secret?.trim() || ''
  if (!clientId && !clientSecret) return null
  if (!clientId || !clientSecret) {
    throw new Error(`${name}_CLIENT_ID and ${name}_CLIENT_SECRET must both be set together.`)
  }
  return { clientId, clientSecret }
}

function readPushKeys(
  rawPublic: string | undefined,
  rawPrivate: string | undefined,
  rawSubject: string | undefined,
): PushKeys | null {
  const publicKey = rawPublic?.trim() || ''
  const privateKey = rawPrivate?.trim() || ''
  if (!publicKey && !privateKey) return null
  if (!publicKey || !privateKey) {
    throw new Error('PUSH_PUBLIC_KEY and PUSH_PRIVATE_KEY must both be set together.')
  }

  const pubBytes = base64UrlToBuffer(publicKey)
  const privBytes = base64UrlToBuffer(privateKey)
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('PUSH_PUBLIC_KEY is not a valid P-256 public key.')
  }
  if (privBytes.length !== 32) {
    throw new Error('PUSH_PRIVATE_KEY is not a valid P-256 private key.')
  }

  const subject = rawSubject?.trim() || 'mailto:leaders@thenations.gg'
  if (!subject.startsWith('mailto:') && !subject.startsWith('https://')) {
    throw new Error('PUSH_SUBJECT must start with mailto: or https://.')
  }

  return { publicKey, privateKey, subject }
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL?.trim()

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is missing; the server has no default (DEC-02).')
  }

  let address: URL

  try {
    address = new URL(databaseUrl)
  } catch {
    throw new Error('DATABASE_URL is not a valid address.')
  }

  if (address.protocol !== 'postgres:' && address.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL must be a Postgres address (postgres://...).')
  }

  if (address.hostname === '') {
    throw new Error('DATABASE_URL has no host.')
  }

  const port = Number(env.PORT?.trim() || 8787)

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a whole number from 1 to 65535.')
  }

  const production = env.NODE_ENV === 'production'
  const rawPublicUrl = env.PUBLIC_URL?.trim() || null
  let publicUrl: string | null = null

  if (rawPublicUrl) {
    let parsed: URL
    try {
      parsed = new URL(rawPublicUrl)
    } catch {
      throw new Error('PUBLIC_URL is not a valid address.')
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('PUBLIC_URL must be an http(s) address.')
    }
    if (production && parsed.protocol !== 'https:') {
      throw new Error('PUBLIC_URL must use https:// in production.')
    }
    if (parsed.username || parsed.password) {
      throw new Error('PUBLIC_URL must not carry credentials.')
    }
    if ((parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash) {
      throw new Error('PUBLIC_URL must be an origin without a path or query.')
    }
    publicUrl = parsed.origin
  } else if (production) {
    throw new Error('PUBLIC_URL is required in production so Origin CSRF checks stay active.')
  }

  return {
    databaseUrl,
    port,
    host: env.HOST?.trim() || '0.0.0.0',
    pagesDir: env.PAGES_DIR?.trim() || 'public',
    production,
    publicUrl,
    homeClanTags: readTags(env.HOME_CLAN_TAGS),
    clashApiKey: env.CLASH_API_KEY?.trim() || null,
    botWrites: env.BOT_WRITES === 'on' || env.BOT_WRITES === 'true',
    clanWeightsLink: httpsOrNull(env.CLAN_WEIGHTS_LINK, 'CLAN_WEIGHTS_LINK'),
    warWeightsLink: httpsOrNull(env.WAR_WEIGHTS_LINK, 'WAR_WEIGHTS_LINK'),
    resultsViewUrl: httpsOrNull(env.RESULTS_VIEW_URL, 'RESULTS_VIEW_URL', 'docs.google.com'),
    discord: readClient('DISCORD', env.DISCORD_CLIENT_ID, env.DISCORD_CLIENT_SECRET),
    google: readClient('GOOGLE', env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
    band: readClient('BAND', env.BAND_CLIENT_ID, env.BAND_CLIENT_SECRET),
    push: readPushKeys(env.PUSH_PUBLIC_KEY, env.PUSH_PRIVATE_KEY, env.PUSH_SUBJECT),
  }
}
