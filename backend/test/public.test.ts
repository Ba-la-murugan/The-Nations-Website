import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import type { Pool } from 'pg'
import { createApp } from '../src/app.ts'
import { migrate } from '../src/migrations.ts'
import { createSession } from '../src/auth/sessions.ts'
import { randomUUID } from 'node:crypto'
import { createTestPool, emptyDatabase, truncateAll } from './helpers.ts'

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
  await truncateAll(pool)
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

test('a Help Desk thread is for its writer and the admins only, and malformed post numbers answer 404', async () => {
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
  expect(await mine.json()).toMatchObject({ canEdit: true })

  const someoneElse = await app.request(`/api/help/posts/${post.number}`, { headers: { Cookie: other.cookie } })
  expect(someoneElse.status).toBe(404)

  const adminView = await app.request(`/api/help/posts/${post.number}`, { headers: { Cookie: admin.cookie } })
  expect(adminView.status).toBe(200)
  expect(await adminView.json()).toMatchObject({ level: 'guest', canEdit: false })

  // Non-numeric or oversized bigint path parameters return 404 instead of Postgres 500.
  expect(
    (await app.request('/api/help/posts/not-a-number', { headers: { Cookie: writer.cookie } })).status,
  ).toBe(404)
  expect(
    (
      await app.request('/api/help/posts/99999999999999999999999', {
        headers: { Cookie: writer.cookie },
      })
    ).status,
  ).toBe(404)

  // Whitespace/control-char-only body is rejected with 400.
  const blank = await app.request('/api/help/posts', {
    method: 'POST',
    headers: { Cookie: writer.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: '\u0000   \u0007' }),
  })
  expect(blank.status).toBe(400)
})

test('admin opening a Help Desk thread sees the post writer actual level from role and 7-day Clash accounts', async () => {
  let clock = new Date('2026-12-10T12:00:00.000Z')
  const app = createApp(pool, { servePages: false, config: CONFIG, now: () => clock })
  const admin = await person('admin')
  const member = await person('none')
  const rep = await person('rep')

  await pool.query(
    `INSERT INTO clash_accounts (tag, person_id, proven_at, name, town_hall, clan_tag, home_seen_at, home_rank)
     VALUES ('#P0PYQ8R2', $1, $2, 'Ada', 16, '#QPGPQ0RP', $2, 'coLeader')`,
    [member.id, clock],
  )

  const memberPost = await app.request('/api/help/posts', {
    method: 'POST',
    headers: { Cookie: member.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: 'Co-leader question' }),
  })
  const { post: coLeaderThread } = (await memberPost.json()) as { post: { number: number } }

  const repPost = await app.request('/api/help/posts', {
    method: 'POST',
    headers: { Cookie: rep.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: 'Rep question' }),
  })
  const { post: repThread } = (await repPost.json()) as { post: { number: number } }

  // Within 7 days, admin sees writer's game-derived co-leader level, not admin.
  const asAdmin1 = await app.request(`/api/help/posts/${coLeaderThread.number}`, {
    headers: { Cookie: admin.cookie },
  })
  expect(asAdmin1.status).toBe(200)
  expect(await asAdmin1.json()).toMatchObject({ level: 'co-leader' })

  // Writer viewing their own thread does not receive the admin-only level field.
  const asSelf = await app.request(`/api/help/posts/${coLeaderThread.number}`, {
    headers: { Cookie: member.cookie },
  })
  expect(((await asSelf.json()) as { level?: string }).level).toBeUndefined()

  // Rep role is returned for a rep writer.
  const asAdminRep = await app.request(`/api/help/posts/${repThread.number}`, {
    headers: { Cookie: admin.cookie },
  })
  expect(await asAdminRep.json()).toMatchObject({ level: 'rep' })

  // After 8 days without a home sighting, writer's level drops back to guest.
  clock = new Date('2026-12-18T13:00:00.000Z')
  await pool.query(
    'UPDATE sessions SET expires_at = $1, idle_expires_at = $1',
    [new Date('2026-12-30T00:00:00.000Z')],
  )
  const asAdminExpired = await app.request(`/api/help/posts/${coLeaderThread.number}`, {
    headers: { Cookie: admin.cookie },
  })
  expect(await asAdminExpired.json()).toMatchObject({ level: 'guest' })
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

const HOME = '#QPGPQ0RP'

function clashStub(matches: boolean) {
  return {
    getClan: async (tag: string) => ({
      tag,
      name: 'Blast',
      members: 40,
      warLeague: null,
      badgeUrl: null,
      description: null,
      leader: null,
      coLeaders: [],
    }),
    getClanMembers: async () => ({ name: 'Blast', members: [] }),
    getCurrentWar: async () => ({ state: 'notInWar' as const, endTime: null }),
    getWarLog: async () => [],
    getPlayer: async (tag: string) => ({
      tag,
      name: 'Ada',
      townHall: 16,
      clanTag: HOME,
      clanName: 'Blast',
      role: 'coLeader',
    }),
    verifyPlayerToken: async () => matches,
  }
}

test('a proven Clash account gives the game level, and a wrong token is refused', async () => {
  const app = createApp(pool, {
    servePages: false,
    config: { homeClanTags: [HOME] },
    clash: clashStub(true),
  })
  const someone = await person()

  const linked = await app.request('/api/me/accounts', {
    method: 'POST',
    headers: { Cookie: someone.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tag: 'P0PYQ8R2', token: 'in-game-token' }),
  })
  expect(linked.status).toBe(200)

  const accounts = await app.request('/api/me/accounts', { headers: { Cookie: someone.cookie } })
  expect(await accounts.json()).toMatchObject({
    accounts: [{ tag: '#P0PYQ8R2', primary: true, townHall: 16 }],
  })

  const me = await app.request('/api/me', { headers: { Cookie: someone.cookie } })
  expect(await me.json()).toMatchObject({ level: 'co-leader' })

  const other = await person()
  const refused = await createApp(pool, {
    servePages: false,
    config: { homeClanTags: [HOME] },
    clash: clashStub(false),
  }).request('/api/me/accounts', {
    method: 'POST',
    headers: { Cookie: other.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tag: 'ULLQ8R2Y', token: 'wrong' }),
  })
  expect(refused.status).toBe(400)
})

test('admin role changes enforce optimistic concurrency and work without Discord two-factor', async () => {
  const app = createApp(pool, { servePages: false, config: CONFIG })
  const admin = await person('admin')
  const target = await person()

  const changed = await app.request(`/api/admin/roles/${target.id}`, {
    method: 'PUT',
    headers: { Cookie: admin.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'rep', currentRole: 'none' }),
  })
  expect(changed.status).toBe(200)

  const stale = await app.request(`/api/admin/roles/${target.id}`, {
    method: 'PUT',
    headers: { Cookie: admin.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'none', currentRole: 'none' }),
  })
  expect(stale.status).toBe(409)

  const noTwoFactor = randomUUID()
  await pool.query('INSERT INTO people (id, display_name, role) VALUES ($1, $2, $3)', [
    noTwoFactor,
    'No 2FA',
    'admin',
  ])
  const adminToken = await createSession(pool, noTwoFactor, 'discord', false)
  const allowed = await app.request('/api/admin/users', {
    headers: { Cookie: `__Host-tn_session=${adminToken}` },
  })
  expect(allowed.status).toBe(200)
})

test('hidden leader addresses answer not found to a visitor', async () => {
  const app = createApp(pool, { servePages: false })
  const response = await app.request('/api/leaders/players')
  expect(response.status).toBe(404)
})
