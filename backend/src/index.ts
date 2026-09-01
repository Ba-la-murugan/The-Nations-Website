import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { createPool } from './db.ts'
import { startJob } from './job.ts'
import { migrate } from './migrations.ts'

// The server applies its pending migrations before it answers, and stops if one
// fails (DEC-28). A missing DATABASE_URL stops it too (DEC-02).
try {
  const pool = createPool()
  const applied = await migrate(pool)

  if (applied.length > 0) {
    console.log(`migrations applied: ${applied.join(', ')}`)
  }

  startJob(pool)

  const app = createApp(pool)
  const port = Number(process.env.PORT ?? 8787)
  const hostname = process.env.HOST ?? '0.0.0.0'

  const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
    console.log(`backend listening on http://${hostname}:${info.port}`)
  })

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
