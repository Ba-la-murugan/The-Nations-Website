import { serve } from '@hono/node-server'
import { Hono } from 'hono'

// Minimal frame only. T-P1-06 adds request IDs, strict input shapes, errors and
// rate limits; T-P1-04 adds the built pages, the security headers and the rest.
export const app = new Hono()

app.get('/api/live', (c) => c.json({ status: 'ok' }))

for (const key of ['DATABASE_URL'] as const) {
  if (!process.env[key]) {
    console.error(`Server not started: ${key} is missing.`)
    process.exit(1)
  }
}

const port = Number(process.env.PORT ?? 8787)
const hostname = process.env.HOST ?? '0.0.0.0'

serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`backend listening on http://${hostname}:${info.port}`)
})
