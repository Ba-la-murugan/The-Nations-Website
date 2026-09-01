import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Pool } from 'pg'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { createApp } from '../src/app.ts'

// The answers of a fake database; these tests never start Postgres.
const pool = { query: async () => ({ rows: [{ count: 1 }] }) } as unknown as Pool

let pages = ''

beforeAll(() => {
  pages = mkdtempSync(join(tmpdir(), 'nations-pages-'))
  mkdirSync(join(pages, 'assets'))
  mkdirSync(join(pages, 'api'))
  writeFileSync(
    join(pages, 'index.html'),
    '<!doctype html><title>The Nations</title><div id="root"></div>',
  )
  writeFileSync(join(pages, 'assets', 'app-abc123.js'), 'console.log("pages")')
  // A file named like the API on purpose: the API must still win (DEC-01).
  writeFileSync(join(pages, 'api', 'live'), 'a page file that must never win')
})

afterAll(() => {
  rmSync(pages, { recursive: true, force: true })
})

function app() {
  return createApp(pool, { pagesDir: pages })
}

test('every page and every API answer carries the S17 headers', async () => {
  const server = app()

  for (const path of ['/', '/api/live']) {
    const response = await server.request(path)
    const csp = response.headers.get('content-security-policy') ?? ''

    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain('https://cdn.discordapp.com')
    expect(csp).toContain('https://docs.google.com')
    expect(response.headers.get('x-frame-options')).toBe('DENY')
    expect(response.headers.get('strict-transport-security')).toContain('max-age=')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    expect(response.headers.get('permissions-policy')).toBe(
      'camera=(), microphone=(), geolocation=()',
    )
    expect(response.headers.get('x-request-id')).toBeTruthy()
  }
})

test('/api answers are never stored', async () => {
  const response = await app().request('/api/live')

  expect(response.headers.get('cache-control')).toBe('no-store')
})

test('the built page answers / and every page route', async () => {
  const server = app()

  const home = await server.request('/')
  expect(home.status).toBe(200)
  expect(home.headers.get('content-type')).toContain('text/html')
  expect(home.headers.get('cache-control')).toBe('no-cache')
  expect(await home.text()).toContain('id="root"')

  const deep = await server.request('/leaders/rosters')
  expect(deep.status).toBe(200)
  expect(await deep.text()).toContain('id="root"')
})

test('hashed assets are cached for a year', async () => {
  const response = await app().request('/assets/app-abc123.js')

  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
  expect(response.headers.get('content-type')).toContain('javascript')
  expect(await response.text()).toContain('pages')
})

test('a missing asset stays a 404 and is not hidden behind index.html', async () => {
  const response = await app().request('/assets/gone.js')

  expect(response.status).toBe(404)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(((await response.json()) as { error: string }).error).toBe('Not found.')
})

test('the API is answered before any page file, even one with the same name', async () => {
  const response = await app().request('/api/live')

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok' })
})

test('an unknown API address answers 404, never the page', async () => {
  const response = await app().request('/api/nope')

  expect(response.status).toBe(404)
  expect(response.headers.get('content-type')).toContain('application/json')
})

test('without a pages folder the API still answers (just dev)', async () => {
  const server = createApp(pool, { pagesDir: join(tmpdir(), 'nations-no-pages-here') })
  const response = await server.request('/api/live')

  expect(response.status).toBe(200)
})
