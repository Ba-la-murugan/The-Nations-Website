import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { readConfig } from './config.ts'
import { createClashClient } from './clash/client.ts'
import { createPool } from './db.ts'
import { readBoardSnapshot } from './data/botdb.ts'
import { startJob } from './job.ts'
import { logError, logInfo } from './log.ts'
import { migrate } from './migrations.ts'

process.on('unhandledRejection', (reason) => {
  logError('process.unhandled_rejection', reason)
})

process.on('uncaughtException', (error) => {
  logError('process.uncaught_exception', error)
  process.exit(1)
})

// The server reads and checks its settings first (DEC-02), then applies its
// pending migrations before it answers, and stops if one fails (DEC-28).
try {
  const config = readConfig()

  // The production image holds the built pages (T-P1-04). A missing folder is a
  // broken image, not a page-less site, so it stops the start.
  if (config.production && !existsSync(join(config.pagesDir, 'index.html'))) {
    throw new Error(
      `The built pages are missing from ${config.pagesDir}; rebuild the image (T-P1-04).`,
    )
  }

  const pool = createPool(config.databaseUrl)
  const applied = await migrate(pool)

  if (applied.length > 0) {
    logInfo('server.migrations', { applied: applied.join(', ') })
  }

  // The game's data goes through the RoyaleAPI proxy (C3). Without a key the
  // public pages say live data is unavailable instead of inventing numbers.
  const clash = config.clashApiKey ? createClashClient({ apiKey: config.clashApiKey }) : null

  const stopJob = startJob(pool, {
    push: config.push,
    board: () => readBoardSnapshot(pool),
    clash,
    homeClanTags: config.homeClanTags,
  })

  const app = createApp(pool, { pagesDir: config.pagesDir, config, clash })

  const server = serve(
    { fetch: app.fetch, port: config.port, hostname: config.host },
    (info) => {
      logInfo('server.listen', { host: config.host, port: info.port })
    },
  )

  let stopping = false
  const stop = (signal: string) => {
    if (stopping) return
    stopping = true
    logInfo('server.shutdown', { signal })
    stopJob()

    const forceExit = setTimeout(() => {
      logError('server.shutdown_timeout', new Error('Shutdown timed out after 10 seconds.'))
      process.exit(1)
    }, 10_000)
    forceExit.unref()

    server.close(() => {
      void pool.end().finally(() => {
        clearTimeout(forceExit)
        process.exit(0)
      })
    })

    if ('closeAllConnections' in server && typeof server.closeAllConnections === 'function') {
      setTimeout(() => {
        server.closeAllConnections()
      }, 2_000).unref()
    }
  }

  process.on('SIGTERM', () => stop('SIGTERM'))
  process.on('SIGINT', () => stop('SIGINT'))
} catch (error) {
  logError('server.startup', error)
  process.exit(1)
}
