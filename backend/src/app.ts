import { randomUUID } from 'node:crypto'
import { Hono, type Context } from 'hono'
import type { Pool } from 'pg'
import type { Viewer } from './access.ts'
import { errorBody, HttpError } from './http/errors.ts'
import { hit, LIMITS } from './http/rate-limit.ts'
import { defineRoute } from './http/routes.ts'

export type Env = {
  Variables: {
    requestId: string
    pool: Pool
    viewer: Viewer | null
    ip: string
  }
}

// The client's address as Dokploy's Traefik passes it on (S17, SECURITY T17).
// Only Traefik's trusted peers may set the header, which T-P1-04 arranges.
function clientIp(c: Context<Env>): string {
  const forwarded = c.req.header('x-forwarded-for')

  if (!forwarded) return 'unknown'

  return forwarded.split(',')[0]?.trim() || 'unknown'
}

// One plain error answer: the message, the request's ID, and the reason the page
// switches on (S17, S19). Details go to the log only.
export function handleError<E extends { Variables: { requestId?: string } }>(
  error: Error,
  c: Context<E>,
): Response {
  const requestId = c.get('requestId') ?? 'unknown'

  if (error instanceof HttpError) {
    return c.json(errorBody(error.message, requestId, error.reason), error.status as 400)
  }

  console.error(
    JSON.stringify({
      requestId,
      error: error instanceof Error ? error.message : String(error),
    }),
  )

  return c.json(errorBody('Something went wrong.', requestId), 500)
}

const NO_LIMIT = new Set(['/api/live', '/api/health'])

export function createApp(pool: Pool) {
  const app = new Hono<Env>()

  app.use('*', async (c, next) => {
    const requestId = randomUUID()

    c.set('requestId', requestId)
    c.set('pool', pool)
    // T-P3-03 reads the session here; until then every request is a visitor.
    c.set('viewer', null)
    c.set('ip', clientIp(c))
    c.header('X-Request-Id', requestId)

    const started = Date.now()
    await next()

    // Details stay in the log, without secrets or names (DEC-17, SEC-K).
    console.log(
      JSON.stringify({
        requestId,
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        ms: Date.now() - started,
      }),
    )
  })

  // 120 a minute per address, everything else (S17). The health checks are left
  // out on purpose: they must answer even when the database does not (S19).
  app.use('/api/*', async (c, next) => {
    if (NO_LIMIT.has(c.req.path)) return next()

    try {
      const result = await hit(pool, `ip:${c.get('ip')}`, LIMITS.everythingElse)

      if (!result.allowed) throw new HttpError(429, 'Too many requests. Please wait a moment.')
    } catch (error) {
      // A broken counter must not take the API down; the failure is logged.
      if (error instanceof HttpError) throw error
      console.error('rate limit unavailable', error instanceof Error ? error.message : error)
    }

    return next()
  })

  app.onError(handleError)

  app.notFound((c) =>
    c.json(errorBody('Not found.', c.get('requestId') ?? 'unknown'), 404),
  )

  defineRoute(app, 'GET', '/api/live', (c) => c.json({ status: 'ok' }))

  defineRoute(app, 'GET', '/api/health', async (c) => {
    try {
      await pool.query('SELECT 1')
      return c.json({ status: 'ok' })
    } catch {
      return c.json({ status: 'problem' }, 503)
    }
  })

  return app
}
