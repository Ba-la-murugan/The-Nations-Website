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

function httpsOrNull(value: string | undefined): string | null {
  const trimmed = value?.trim()
  if (!trimmed) return null
  if (!trimmed.startsWith('https://')) {
    throw new Error('A link setting must be an https:// address.')
  }
  return trimmed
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

function readClient(id: string | undefined, secret: string | undefined): OAuthClient | null {
  const clientId = id?.trim()
  const clientSecret = secret?.trim()
  if (!clientId || !clientSecret) return null
  return { clientId, clientSecret }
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

  const publicUrl = env.PUBLIC_URL?.trim() || null

  if (publicUrl) {
    let parsed: URL
    try {
      parsed = new URL(publicUrl)
    } catch {
      throw new Error('PUBLIC_URL is not a valid address.')
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('PUBLIC_URL must be an http(s) address.')
    }
  }

  const pushPublic = env.PUSH_PUBLIC_KEY?.trim()
  const pushPrivate = env.PUSH_PRIVATE_KEY?.trim()

  return {
    databaseUrl,
    port,
    host: env.HOST?.trim() || '0.0.0.0',
    pagesDir: env.PAGES_DIR?.trim() || 'public',
    production: env.NODE_ENV === 'production',
    publicUrl,
    homeClanTags: readTags(env.HOME_CLAN_TAGS),
    clashApiKey: env.CLASH_API_KEY?.trim() || null,
    botWrites: env.BOT_WRITES === 'on' || env.BOT_WRITES === 'true',
    clanWeightsLink: httpsOrNull(env.CLAN_WEIGHTS_LINK),
    warWeightsLink: httpsOrNull(env.WAR_WEIGHTS_LINK),
    resultsViewUrl: httpsOrNull(env.RESULTS_VIEW_URL),
    discord: readClient(env.DISCORD_CLIENT_ID, env.DISCORD_CLIENT_SECRET),
    google: readClient(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
    band: readClient(env.BAND_CLIENT_ID, env.BAND_CLIENT_SECRET),
    push:
      pushPublic && pushPrivate
        ? {
            publicKey: pushPublic,
            privateKey: pushPrivate,
            subject: env.PUSH_SUBJECT?.trim() || 'mailto:leaders@thenations.gg',
          }
        : null,
  }
}
