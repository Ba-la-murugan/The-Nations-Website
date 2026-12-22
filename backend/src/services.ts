import type { Config } from './config.ts'
import { DEFAULT_HOME_CLANS } from './config.ts'
import type { ClashClient } from './clash/client.ts'

// What a route needs beyond the pool and the viewer. Tests pass a small object;
// the server passes the real settings and the game client.
export type Services = {
  config: Config
  clash: ClashClient | null
  now: () => Date
  fetchImpl: typeof fetch
}

export function defaultConfig(overrides: Partial<Config> = {}): Config {
  return {
    databaseUrl: 'postgres://test/test',
    port: 8787,
    host: '0.0.0.0',
    pagesDir: 'public',
    production: false,
    publicUrl: null,
    homeClanTags: DEFAULT_HOME_CLANS,
    clashApiKey: null,
    botWrites: false,
    clanWeightsLink: null,
    warWeightsLink: null,
    resultsViewUrl: null,
    discord: null,
    google: null,
    band: null,
    push: null,
    ...overrides,
  }
}
