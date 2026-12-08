import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { readConfig } from './config.ts'
import { createClashClient } from './clash/client.ts'
import { createPool } from './db.ts'
import { readBoardSnapshot } from './data/botdb.ts'
import { startJob } from './job.ts'
import { migrate } from './migrations.ts'

// The server reads and checks its settings first (DEC-02), then applies its
// pending migrations before it answers, and stops if one fails (DEC-28).
try {
  const config = readConfig()

  // The production image holds the built pages (T-P1-04). A missing folder is a
  // broken image, not a page-less site, so it stops the start.
  if (config.production && !existsSync(join(config.pagesDir, 'index.html'))) {
    throw new Error(`The built pages are missing from ${config.pagesDir}; rebuild the image (T-P1-04).`)
  }

  const pool = createPool(config.databaseUrl)
  const applied = await migrate(pool)

  if (applied.length > 0) {
    console.log(`migrations applied: ${applied.join(', ')}`)
  }

  startJob(pool, { push: config.push, board: () => readBoardSnapshot(pool) })

  // The game's data goes through the RoyaleAPI proxy (C3). Without a key the
  // public pages say live data is unavailable instead of inventing numbers.
  const clash = config.clashApiKey ? createClashClient({ apiKey: config.clashApiKey }) : null

  const app = createApp(pool, { pagesDir: config.pagesDir, config, clash })

  const server = serve(
    { fetch: app.fetch, port: config.port, hostname: config.host },
    (info) => {
      console.log(`backend listening on http://${config.host}:${info.port}`)
    },
  )

  const stop = () => {
    server.close(() => {
      void pool.end().finally(() => process.exit(0))
    })
  }

  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
} catch (error) {
  console.error('Server not started:', error instanceof Error ? error.message : error)
  process.exit(1)
}
