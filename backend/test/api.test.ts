import { expect, test } from 'vitest'
import { createApp } from '../src/app.ts'
import { allows, ACCESS } from '../src/access.ts'
import { defineRoute } from '../src/http/routes.ts'
import type { Pool } from 'pg'

function workingPool(): Pool {
  return { query: async () => ({ rows: [{ count: 1 }] }) } as unknown as Pool
}

function brokenPool(): Pool {
  return {
    query: async () => {
      throw new Error('database is down')
    },
  } as unknown as Pool
}

test('every answer carries the request ID and private paths set X-Robots-Tag noindex', async () => {
  const app = createApp(workingPool())
  const response = await app.request('/api/live')

  expect(response.status).toBe(200)
  expect(response.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/)
  expect(response.headers.get('x-robots-tag')).toBe('noindex')

  const loginPage = await app.request('/login')
  expect(loginPage.headers.get('x-robots-tag')).toBe('noindex')
})

test('an address that is not known answers 404 with the request ID, not 401', async () => {
  const app = createApp(workingPool())
  const response = await app.request('/api/does-not-exist')
  const payload = (await response.json()) as { error: string; requestId: string }

  expect(response.status).toBe(404)
  expect(payload.error).toBe('Not found.')
  expect(payload.requestId).toBe(response.headers.get('x-request-id'))
})

test('an address with no level in the table does not load at all', () => {
  const app = createApp(workingPool())

  expect(() =>
    defineRoute(app, 'GET', '/api/not-in-the-table', (c) => c.json({})),
  ).toThrow(/No access level for GET \/api\/not-in-the-table/)
})

test('a members address answers 401 without a session', async () => {
  const app = createApp(workingPool())

  const response = await app.request('/api/members/board')
  const payload = (await response.json()) as { error: string; requestId: string }

  expect(response.status).toBe(401)
  expect(payload.error).toBe('Please log in.')
  expect(payload.requestId).toBeTruthy()
})

test('/api/live answers without touching the database', async () => {
  const app = createApp(brokenPool())
  const response = await app.request('/api/live')

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok' })
})

test('/api/health says problem when the database fails', async () => {
  const app = createApp(brokenPool())
  const response = await app.request('/api/health')

  expect(response.status).toBe(503)
  expect(await response.json()).toEqual({ status: 'problem' })
})

test('/api/health says ok when the database answers', async () => {
  const app = createApp(workingPool())
  const response = await app.request('/api/health')

  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok' })
})

test('rate-limit IP extraction prefers rightmost X-Forwarded-For over X-Real-IP and normalizes IPv6 case', async () => {
  const seenKeys: string[] = []
  const spyPool = {
    query: async (_sql: string, params?: unknown[]) => {
      if (Array.isArray(params) && typeof params[0] === 'string') {
        seenKeys.push(params[0])
      }
      return { rows: [{ count: 1 }] }
    },
  } as unknown as Pool

  const app = createApp(spyPool)

  // Both X-Real-IP (spoofed) and X-Forwarded-For present: rightmost X-Forwarded-For wins.
  await app.request('/api/me', {
    headers: {
      'X-Real-IP': '198.51.100.1',
      'X-Forwarded-For': '198.51.100.99, 203.0.113.7',
    },
  })
  expect(seenKeys).toContain('ip:203.0.113.7')
  expect(seenKeys).not.toContain('ip:198.51.100.1')
  expect(seenKeys).not.toContain('ip:198.51.100.99')

  // Fallback to X-Real-IP when X-Forwarded-For is absent.
  seenKeys.length = 0
  await app.request('/api/me', {
    headers: { 'X-Real-IP': '203.0.113.8' },
  })
  expect(seenKeys).toContain('ip:203.0.113.8')

  // Uppercase and lowercase IPv6 hex digits map to the same rate-limit bucket.
  seenKeys.length = 0
  await app.request('/api/me', {
    headers: { 'X-Forwarded-For': '2001:DB8::A1' },
  })
  await app.request('/api/me', {
    headers: { 'X-Forwarded-For': '2001:db8::a1' },
  })
  const ipKeys = seenKeys.filter((k) => k.startsWith('ip:'))
  expect(ipKeys).toEqual(['ip:2001:db8::a1', 'ip:2001:db8::a1'])
})

test('the access table lists every level S19 names, and nothing else', () => {
  const levels = new Set(Object.values(ACCESS))

  expect([...levels].sort()).toEqual([
    'admin',
    'cwl-team',
    'leader',
    'logged-in',
    'member',
    'public',
    'rep',
  ])
  expect(
    Object.keys(ACCESS).every(
      (key) => key.startsWith('GET /api/') || /^(POST|PUT|DELETE) \/api\//.test(key),
    ),
  ).toBe(true)
})

test('the one access check: public always, members need a level, admin sees all', () => {
  const viewer = (level: 'guest' | 'member' | 'co-leader' | 'rep' | 'admin') => ({
    personId: 'p',
    level,
    role: 'none' as const,
    cwlTeam: false,
    displayName: null,
    pictureUrl: null,
    discordTwoFactor: false,
    recentLogin: true,
  })

  expect(allows('public', null)).toBe(true)
  expect(allows('member', null)).toBe(false)
  expect(allows('member', viewer('guest'))).toBe(false)
  expect(allows('member', viewer('member'))).toBe(true)
  expect(allows('member', viewer('co-leader'))).toBe(true)
  expect(allows('admin', viewer('admin'))).toBe(true)
  expect(allows('leader', viewer('rep'))).toBe(true)
  expect(allows('rep', viewer('co-leader'))).toBe(false)
  expect(allows('cwl-team', { ...viewer('member'), cwlTeam: false })).toBe(false)
  expect(allows('cwl-team', { ...viewer('member'), cwlTeam: true })).toBe(true)
})
