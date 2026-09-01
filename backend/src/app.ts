import { Hono } from 'hono'

// Minimal frame only. T-P1-06 adds request IDs, strict input shapes, plain errors,
// rate limits and the access table; T-P1-04 adds the built pages and the headers.
export const app = new Hono()

app.get('/api/live', (c) => c.json({ status: 'ok' }))
