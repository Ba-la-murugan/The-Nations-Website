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
import { FIFTEEN_MINUTES_MS, refreshPersonClashAccounts } from './clash/refresh.ts'
import { logError, logInfo } from './log.ts'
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
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://cdn.discordapp.com https://lh3.googleusercontent.com https://band.phinf.campmobile.net https://api-assets.clashofclans.com; frame-src https://docs.google.com; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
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
// Prefer the rightmost X-Forwarded-For hop appended by Traefik over X-Real-IP
// so a client-supplied X-Real-IP or leftmost X-Forwarded-For cannot spoof
// rate-limit keys. Lowercasing collapses IPv6 hex case variations into one bucket.
function clientIp(c: Context<Env>): string {
  const forwarded = c.req.header('x-forwarded-for')
  const rightmostForwarded = forwarded
    ?.split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .at(-1)
  const realIp = c.req.header('x-real-ip')?.trim()
  const candidate = rightmostForwarded || realIp || ''
  const cleaned = candidate.slice(0, 64).replace(/[^a-fA-F0-9.:]/g, '').toLowerCase()
  return cleaned || 'unknown'
}

function isApi(path: string): boolean {
  return path === '/api' || path.startsWith('/api/')
}

function isPrivatePath(path: string): boolean {
  return isApi(path) || path === '/login' || path === '/app' || path.startsWith('/app/')
}

function needsFreshGameLevel(path: string): boolean {
  return (
    path.startsWith('/api/members/') ||
    path.startsWith('/api/leaders/') ||
    path.startsWith('/api/reps/')
  )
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

  logError('http.unhandled', error, {
    requestId,
    method: c.req.method,
    path: c.req.path,
  })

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
    if (isPrivatePath(c.req.path)) c.header('X-Robots-Tag', 'noindex')

    const started = Date.now()
    await next()

    // Details stay in the log, without secrets or names (DEC-17, SEC-K).
    logInfo('http.access', {
      requestId,
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      ms: Date.now() - started,
    })
  })

  // 120 a minute per address, everything else (S17). Runs before session and
  // Clash loading so abusive floods cannot trigger database or game-API work.
  // Health checks are left out so they answer even when the database is down (S19).
  app.use('/api/*', async (c, next) => {
    if (NO_LIMIT.has(c.req.path)) return next()

    try {
      const result = await hit(pool, `ip:${c.get('ip')}`, LIMITS.everythingElse, services.now())

      if (!result.allowed) throw new HttpError(429, 'Too many requests. Please wait a moment.')
    } catch (error) {
      // A broken counter must not take the API down; the failure is logged.
      if (error instanceof HttpError) throw error
      logError('http.rate_limit', error, { requestId: c.get('requestId') })
    }

    return next()
  })

  // Every change must come from the site's own address (S5, SEC-F). Runs before
  // session/Clash loading so cross-site mutations fail fast without external I/O.
  app.use('/api/*', async (c, next) => {
    if (!isMutation(c.req.method) || !services.config.publicUrl) return next()

    const origin = c.req.header('origin')
    const expected = new URL(services.config.publicUrl).origin

    if (!origin || origin !== expected) {
      throw new HttpError(403, 'That request did not come from the site.')
    }

    return next()
  })

  // The session is read on every request, from the site's database (S8).
  app.use('/api/*', async (c, next) => {
    const token = getCookie(c, SESSION_COOKIE)

    if (token) {
      try {
        const now = services.now()
        let session = await loadSession(pool, token, now)
        if (session) {
          // S8: before checking access on Members', leader or rep addresses,
          // refresh linked Clash accounts older than 15 minutes when the
          // viewer's level actually depends on game data (manual roles rep/
          // admin/owner already exceed max game level co-leader).
          if (
            services.clash &&
            session.viewer.role === 'none' &&
            needsFreshGameLevel(c.req.path)
          ) {
            const refreshed = await refreshPersonClashAccounts(
              pool,
              services.clash,
              services.config.homeClanTags,
              session.viewer.personId,
              now,
              FIFTEEN_MINUTES_MS,
            ).catch(() => 0)
            if (refreshed > 0) {
              session = (await loadSession(pool, token, now)) ?? session
            }
          }

          c.set('viewer', session.viewer)
          // Sliding idle expiry; at most one write an hour (S5).
          await touchSession(pool, token, now)
        }
      } catch (error) {
        logError('auth.session_read', error, { requestId: c.get('requestId') })
      }
    }

    await next()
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
    } catch (error) {
      logError('http.health', error, { requestId: c.get('requestId') })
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
  const pagesDir = resolve(options.pagesDir ?? services.config.pagesDir)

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
