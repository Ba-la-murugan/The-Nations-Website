import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono, type Context } from 'hono'
import { getCookie } from 'hono/cookie'
import type { Pool } from 'pg'
import type { Viewer } from './access.ts'
import { errorBody, HttpError } from './http/errors.ts'
import { hit, LIMITS } from './http/rate-limit.ts'
import { defineRoute } from './http/routes.ts'
import { SESSION_COOKIE, touchSession } from './auth/sessions.ts'
import { loadSession } from './auth/viewer.ts'
import { defaultConfig, type Services } from './services.ts'
import type { Config } from './config.ts'
import type { ClashClient } from './clash/client.ts'
import { registerPublicRoutes } from './http/routes-public.ts'
import { registerAuthRoutes } from './http/routes-auth.ts'
import { registerMeRoutes } from './http/routes-me.ts'
import { registerAnnouncementRoutes } from './http/routes-announcements.ts'
import { registerHelpRoutes } from './http/routes-help.ts'
import { registerAdminRoutes } from './http/routes-admin.ts'
import { registerInternalRoutes } from './http/routes-internal.ts'
import { registerLeaderRoutes } from './http/routes-leaders.ts'

export type Env = {
  Variables: {
    requestId: string
    pool: Pool
    viewer: Viewer | null
    ip: string
  }
}

// Every page and every answer carries these (S17, T-P1-04).
const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data: https://cdn.discordapp.com https://lh3.googleusercontent.com https://band.phinf.campmobile.net https://api-assets.clashofclans.com; frame-src https://docs.google.com; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

export type AppOptions = {
  // Where the built pages sit. `public` in the production image (T-P1-04).
  pagesDir?: string
  // False gives the API alone, for a test that does not need the pages.
  servePages?: boolean
  config?: Partial<Config>
  clash?: ClashClient | null
  now?: () => Date
  fetchImpl?: typeof fetch
}

// The client's address as Dokploy's Traefik passes it on (S17, SECURITY T17).
// Only Traefik's trusted peers may set the header: the production container
// publishes no port, so nothing else can reach it (T-P1-04).
function clientIp(c: Context<Env>): string {
  const forwarded = c.req.header('x-forwarded-for')

  if (!forwarded) return 'unknown'

  return forwarded.split(',')[0]?.trim() || 'unknown'
}

function isApi(path: string): boolean {
  return path === '/api' || path.startsWith('/api/')
}

function isMutation(method: string): boolean {
  return method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS'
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
const BAND_URL = 'https://www.band.us/band/64194847/'

export function createApp(pool: Pool, options: AppOptions = {}) {
  const app = new Hono<Env>()
  const services: Services = {
    config: defaultConfig(options.config),
    clash: options.clash ?? null,
    now: options.now ?? (() => new Date()),
    fetchImpl: options.fetchImpl ?? fetch,
  }

  app.use('*', async (c, next) => {
    const requestId = randomUUID()

    c.set('requestId', requestId)
    c.set('pool', pool)
    c.set('viewer', null)
    c.set('ip', clientIp(c))
    c.header('X-Request-Id', requestId)

    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      c.header(name, value)
    }

    // Nothing from the API is kept by the browser or a proxy (S17).
    if (isApi(c.req.path)) c.header('Cache-Control', 'no-store')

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

  // The session is read on every request, from the site's database (S8).
  app.use('/api/*', async (c, next) => {
    const token = getCookie(c, SESSION_COOKIE)

    if (token) {
      try {
        const session = await loadSession(pool, token, services.now())
        if (session) {
          c.set('viewer', session.viewer)
          // Sliding idle expiry; at most one write an hour (S5).
          await touchSession(pool, token, services.now())
        }
      } catch (error) {
        console.error('session read failed', error instanceof Error ? error.message : error)
      }
    }

    await next()
  })

  // Every change must come from the site's own address (S5, SEC-F). The check
  // is on when PUBLIC_URL is set, which production always sets.
  app.use('/api/*', async (c, next) => {
    if (!isMutation(c.req.method) || !services.config.publicUrl) return next()

    const origin = c.req.header('origin')
    const expected = new URL(services.config.publicUrl).origin

    if (!origin || origin !== expected) {
      throw new HttpError(403, 'That request did not come from the site.')
    }

    return next()
  })

  // 120 a minute per address, everything else (S17). The health checks are left
  // out on purpose: they must answer even when the database does not (S19).
  app.use('/api/*', async (c, next) => {
    if (NO_LIMIT.has(c.req.path)) return next()

    try {
      const result = await hit(pool, `ip:${c.get('ip')}`, LIMITS.everythingElse, services.now())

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

  registerPublicRoutes(app, pool, services)
  registerAuthRoutes(app, pool, services)
  registerMeRoutes(app, pool, services)
  registerAnnouncementRoutes(app, pool, services)
  registerHelpRoutes(app, pool, services)
  registerAdminRoutes(app, pool, services)
  registerInternalRoutes(app, pool, services)
  registerLeaderRoutes(app, pool, services)

  // Clean short link for The Nations BAND group (e.g. https://thenations.app/band).
  app.get('/band', (c) => c.redirect(BAND_URL, 302))

  // The pages come last, after every /api/ address, so the API always wins
  // (DEC-01, T-P1-04). Without the folder the API still runs, which is what
  // `just dev` needs: Vite serves the pages on the PC (S26).
  const pagesDir = resolve(options.pagesDir ?? process.env.PAGES_DIR ?? 'public')

  if (options.servePages !== false && existsSync(pagesDir)) {
    const file = serveStatic({ root: pagesDir })
    const page = serveStatic({ root: pagesDir, path: 'index.html' })

    app.on(['GET', 'HEAD'], '*', async (c, next) => {
      if (isApi(c.req.path)) return next()

      // Vite puts a hash in every asset's name, so those never change.
      // Everything else, index.html included, is checked again each time.
      c.header(
        'Cache-Control',
        c.req.path.startsWith('/assets/')
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      )

      // serveStatic calls `next` itself when the file is missing; the no-op
      // keeps that from ending the answer before the page fallback runs. It
      // returns the answer rather than storing it, so the answer is returned.
      const found = await file(c, async () => {})
      if (found) return found

      c.header('Cache-Control', 'no-store')

      // A missing script or picture stays a 404; a page route gets index.html
      // so the browser's own router can take over (SPA fallback).
      if (extname(c.req.path) !== '') return next()

      return page(c, next)
    })
  }

  return app
}
