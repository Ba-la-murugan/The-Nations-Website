// The settings the server needs. Database addresses and secrets have no
// defaults: a missing one stops the start instead of letting the site fall back
// to another database (DEC-02, T-P1-04).
export type Config = {
  databaseUrl: string
  port: number
  host: string
  pagesDir: string
  production: boolean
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

  return {
    databaseUrl,
    port,
    host: env.HOST?.trim() || '0.0.0.0',
    pagesDir: env.PAGES_DIR?.trim() || 'public',
    production: env.NODE_ENV === 'production',
  }
}
