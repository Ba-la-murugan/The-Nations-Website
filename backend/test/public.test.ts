import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import type { Pool } from 'pg'
import { createApp } from '../src/app.ts'
import { migrate } from '../src/migrations.ts'
import { createSession } from '../src/auth/sessions.ts'
import { createTestPool, emptyDatabase } from './helpers.ts'

let pool: Pool

const CONFIG = {
  homeClanTags: ['#QPGPQ0RP', '#CYPJC0PJ'],
}

beforeAll(async () => {
  pool = createTestPool()
  await emptyDatabase(pool)
  await migrate(pool)
})

beforeEach(async () => {
  await pool.query(
    'TRUNCATE people, sessions, logins, announcements, help_posts, notifications, rate_limits, change_record, cache CASCADE',
  )
})

afterAll(async () => {
  await pool.end()
})

async function person(role: 'none' | 'rep' | 'admin' = 'none'): Promise<{ id: string; cookie: string }> {
  const id = crypto.randomUUID()
  await pool.query('INSERT INTO people (id, display_name, role) VALUES ($1, $2, $3)', [id, 'Test person', role])
  const token = await createSession(pool, id, 'discord', true)
  return { id, cookie: `__Host-tn_session=${token}` }
}

test('the public overview and clan list answer without a game key, without invented numbers', async () => {
  const app = createApp(pool, { servePages: false, config: CONFIG })

  const overview = await app.request('/api/public/overview')
  expect(overview.status).toBe(200)
  expect(await overview.json()).toEqual({ clans: 2, fetchedAt: null, live: false })

  const clans = await app.request('/api/public/clans')
  expect(clans.status).toBe(200)
  expect(await clans.json()).toEqual({ clans: [], fetchedAt: null, live: false })
})

test('the members pages answer 401 without a session and 403 to a Guest', async () => {
  const app = createApp(pool, { servePages: false, config: CONFIG })
  const guest = await person()

  const anonymous = await app.request('/api/members/board')
  expect(anonymous.status).toBe(401)

  const guestView = await app.request('/api/members/board', { headers: { Cookie: guest.cookie } })
  expect(guestView.status).toBe(403)
  expect(await guestView.json()).toMatchObject({ reason: 'members-only' })
})

test('a leader posts an announcement and everyone reads it on Pulse', async () => {
  const app = createApp(pool, { servePages: false, config: CONFIG })
  const leader = await person('rep')

  const created = await app.request('/api/leaders/announcements', {
    method: 'POST',
    headers: { Cookie: leader.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'CWL sign-up is open', text: 'Post your account before Friday.' }),
  })
  expect(created.status).toBe(201)

  const pulse = await app.request('/api/public/pulse')
  const payload = (await pulse.json()) as { items: { title: string; text: string }[] }
  expect(payload.items).toHaveLength(1)
  expect(payload.items[0]).toMatchObject({ title: 'CWL sign-up is open' })
})

test('a Guest cannot post an announcement', async () => {
  const app = createApp(pool, { servePages: false, config: CONFIG })
  const guest = await person()

  const response = await app.request('/api/leaders/announcements', {
    method: 'POST',
    headers: { Cookie: guest.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Not allowed', text: 'No.' }),
  })

  expect(response.status).toBe(404)
})

test('a Help Desk thread is for its writer and the admins only', async () => {
  const app = createApp(pool, { servePages: false, config: CONFIG })
  const writer = await person()
  const other = await person()
  const admin = await person('admin')

  const created = await app.request('/api/help/posts', {
    method: 'POST',
    headers: { Cookie: writer.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: 'I cannot link my account.' }),
  })
  expect(created.status).toBe(201)
  const { post } = (await created.json()) as { post: { number: number } }

  const mine = await app.request(`/api/help/posts/${post.number}`, { headers: { Cookie: writer.cookie } })
  expect(mine.status).toBe(200)

  const someoneElse = await app.request(`/api/help/posts/${post.number}`, { headers: { Cookie: other.cookie } })
  expect(someoneElse.status).toBe(404)

  const adminView = await app.request(`/api/help/posts/${post.number}`, { headers: { Cookie: admin.cookie } })
  expect(adminView.status).toBe(200)
  expect(await adminView.json()).toMatchObject({ level: 'admin' })
})

test('only an admin closes a post, and only from the state the page showed', async () => {
  const app = createApp(pool, { servePages: false, config: CONFIG })
  const writer = await person()
  const admin = await person('admin')

  const created = await app.request('/api/help/posts', {
    method: 'POST',
    headers: { Cookie: writer.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: 'A question.' }),
  })
  const { post } = (await created.json()) as { post: { number: number } }

  const byWriter = await app.request(`/api/admin/help/posts/${post.number}/close`, {
    method: 'POST',
    headers: { Cookie: writer.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: 'open' }),
  })
  expect(byWriter.status).toBe(404)

  const closed = await app.request(`/api/admin/help/posts/${post.number}/close`, {
    method: 'POST',
    headers: { Cookie: admin.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: 'open' }),
  })
  expect(closed.status).toBe(200)

  const stale = await app.request(`/api/admin/help/posts/${post.number}/close`, {
    method: 'POST',
    headers: { Cookie: admin.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: 'open' }),
  })
  expect(stale.status).toBe(409)
})

test('the tracker is honest while T-P9-01 waits', async () => {
  const app = createApp(pool, { servePages: false, config: CONFIG })
  const someone = await person()

  const response = await app.request('/api/me/villages', { headers: { Cookie: someone.cookie } })
  expect(response.status).toBe(503)
  expect(await response.json()).toMatchObject({ reason: 'tracker-unavailable' })
})

test('a change must come from the site address when PUBLIC_URL is set', async () => {
  const app = createApp(pool, {
    servePages: false,
    config: { ...CONFIG, publicUrl: 'https://thenations.test' },
  })
  const leader = await person('rep')

  const wrong = await app.request('/api/leaders/announcements', {
    method: 'POST',
    headers: { Cookie: leader.cookie, Origin: 'https://evil.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'No', text: 'No.' }),
  })
  expect(wrong.status).toBe(403)
})
