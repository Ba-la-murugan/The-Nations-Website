import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { createApp } from '../src/app.ts'
import { migrate } from '../src/migrations.ts'
import { createSession } from '../src/auth/sessions.ts'
import { ClashPrivate, ClashUnavailable } from '../src/clash/client.ts'
import { createTestPool, emptyDatabase } from './helpers.ts'

const HOME = '#QPGPQ0RP'
let pool: Pool

const clash = {
  getClan: async (tag: string) => ({ tag, name: 'Blast', members: 2, warLeague: null }),
  getClanMembers: async () => ({
    name: 'Blast',
    members: [
      { tag: '#P0PYQ8R2', name: 'Ada', role: 'leader' },
      { tag: '#Y0QL2G8V', name: 'Bo', role: 'member' },
    ],
  }),
  getCurrentWar: async () => ({ state: 'notInWar' as const, endTime: null }),
  getWarLog: async () => [
    {
      endedAt: '2026-12-01T00:00:00.000Z',
      opponentName: 'Rivals',
      opponentTag: '#8QR2Y0V',
      size: 50,
      result: 'win' as const,
      stars: 45,
      opponentStars: 40,
      destruction: 92.5,
      opponentDestruction: 88.1,
    },
  ],
  getPlayer: async (tag: string) => ({
    tag,
    name: 'Ada',
    townHall: 16,
    clanTag: HOME,
    clanName: 'Blast',
    role: 'leader',
  }),
  verifyPlayerToken: async () => true,
}

beforeAll(async () => {
  pool = createTestPool()
  await emptyDatabase(pool)
  await migrate(pool)
})

beforeEach(async () => {
  await pool.query(
    'TRUNCATE people, sessions, rosters, roster_players, player_marks, announcements, notifications, cwl_guide, cache, change_record, rate_limits CASCADE',
  )
  await pool.query(
    `INSERT INTO cwl_guide (league, town_hall) VALUES ('Master 1', 18), ('Master 2', 8)`,
  )
})

afterAll(async () => {
  await pool.end()
})

async function person(role: 'none' | 'rep' | 'admin' = 'rep', cwlTeam = true) {
  const id = randomUUID()
  await pool.query('INSERT INTO people (id, display_name, role, cwl_member) VALUES ($1, $2, $3, $4)', [
    id,
    'Leader',
    role,
    cwlTeam,
  ])
  const token = await createSession(pool, id, 'discord', true)
  return { id, cookie: `__Host-tn_session=${token}` }
}

function app(config = {}, now: () => Date = () => new Date()) {
  return createApp(pool, {
    servePages: false,
    config: { homeClanTags: [HOME], clanWeightsLink: 'https://weights.test', ...config },
    clash,
    now,
  })
}

test('a rep reads the last wars and the Clan Weights link', async () => {
  const instance = app()
  const rep = await person()

  const wars = await instance.request('/api/reps/wars', { headers: { Cookie: rep.cookie } })
  expect(wars.status).toBe(200)
  expect(await wars.json()).toMatchObject({
    clans: [{ tag: HOME, name: 'Blast', private: false, record: { wins: 1, losses: 0, ties: 0 } }],
  })

  const link = await instance.request('/api/reps/clan-weights-link', { headers: { Cookie: rep.cookie } })
  expect(await link.json()).toEqual({ url: 'https://weights.test' })
})

test('a leader locks a roster, then sees new arrivals and marks one handled', async () => {
  const instance = app()
  const leader = await person()

  const before = await instance.request('/api/leaders/players', { headers: { Cookie: leader.cookie } })
  expect(await before.json()).toMatchObject({
    clans: [{ rosterSize: 0, newArrivals: [{ tag: '#P0PYQ8R2' }, { tag: '#Y0QL2G8V' }] }],
  })

  const lock = await instance.request(`/api/leaders/rosters/${encodeURIComponent(HOME)}/lock`, {
    method: 'POST',
    headers: { Cookie: leader.cookie },
  })
  expect(lock.status).toBe(200)

  const after = await instance.request('/api/leaders/players', { headers: { Cookie: leader.cookie } })
  const payload = (await after.json()) as { clans: { rosterSize: number; newArrivals: unknown[] }[] }
  expect(payload.clans[0].rosterSize).toBe(2)
  expect(payload.clans[0].newArrivals).toEqual([])

  const mark = await instance.request(
    `/api/leaders/players/${encodeURIComponent(HOME)}/${encodeURIComponent('#P0PYQ8R2')}/flagged`,
    {
      method: 'PUT',
      headers: { Cookie: leader.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: 'Left without notice' }),
    },
  )
  expect(mark.status).toBe(200)

  const marked = await instance.request('/api/leaders/players', { headers: { Cookie: leader.cookie } })
  expect(await marked.json()).toMatchObject({
    clans: [{ flagged: [{ tag: '#P0PYQ8R2', note: 'Left without notice' }] }],
  })
})

test('the CWL team reads and saves the Which clan rule; a rep without the mark cannot', async () => {
  const instance = app()
  const team = await person('rep', true)

  const read = await instance.request('/api/cwl-team/which-clan', { headers: { Cookie: team.cookie } })
  expect(read.status).toBe(200)
  expect(await read.json()).toMatchObject({
    leagues: ['Master 1', 'Master 2', 'Master 3'],
    rule: [
      { league: 'Master 1', levels: [18] },
      { league: 'Master 2', levels: [8] },
      { league: 'Master 3', levels: [] },
    ],
  })

  const save = await instance.request('/api/cwl-team/which-clan', {
    method: 'PUT',
    headers: { Cookie: team.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rule: [
        { league: 'Master 1', levels: [19] },
        { league: 'Master 2', levels: [8, 9] },
      ],
    }),
  })
  expect(save.status).toBe(200)

  const after = await instance.request('/api/cwl-team/which-clan', { headers: { Cookie: team.cookie } })
  expect(await after.json()).toMatchObject({
    rule: [{ league: 'Master 1', levels: [19] }, { league: 'Master 2', levels: [8, 9] }, { league: 'Master 3', levels: [] }],
  })

  const outsider = await person('rep', false)
  const refused = await instance.request('/api/cwl-team/which-clan', { headers: { Cookie: outsider.cookie } })
  expect(refused.status).toBe(404)

  const audit = await pool.query<{ actor_id: string; action: string }>(
    "SELECT actor_id, action FROM change_record WHERE action = 'cwl-guide.save'",
  )
  expect(audit.rows).toEqual([{ actor_id: team.id, action: 'cwl-guide.save' }])
})

test('CWL-team bot mutation routes enforce 30/hour per-person rate limiting', async () => {
  const fixedNow = new Date('2026-12-10T12:00:00.000Z')
  const instance = app({ botWrites: false }, () => fixedNow)
  const first = await person('rep', true)
  const second = await person('rep', true)

  for (let i = 0; i < 30; i += 1) {
    const res = await instance.request('/api/cwl-team/bot/texts/help', {
      method: 'PUT',
      headers: { Cookie: first.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: `Update ${i}` }),
    })
    // Rate limit passes; botWrites is false so botdb answers 403.
    expect(res.status).toBe(403)
  }

  // 31st mutation across any bot mutation endpoint hits the 30/hour cap.
  const limited = await instance.request('/api/cwl-team/bot/commands', {
    method: 'POST',
    headers: { Cookie: first.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'welcome', reply: 'Hello' }),
  })
  expect(limited.status).toBe(429)

  // Another CWL-team member has their own independent bucket.
  const other = await instance.request('/api/cwl-team/bot/texts/help', {
    method: 'PUT',
    headers: { Cookie: second.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Separate bucket' }),
  })
  expect(other.status).toBe(403)
})

test('player-mark notes strip control chars and reject NUL bytes, and params/admin queries reject NUL bytes cleanly', async () => {
  const instance = app()
  const admin = await person('admin', true)

  // NUL byte in player-mark note returns 400 (never Postgres 22021 / 500).
  const nulNote = await instance.request(
    `/api/leaders/players/${encodeURIComponent(HOME)}/${encodeURIComponent('#P0PYQ8R2')}/flagged`,
    {
      method: 'PUT',
      headers: { Cookie: admin.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: 'check\u0000now' }),
    },
  )
  expect(nulNote.status).toBe(400)

  // Control-character-only note becomes empty after cleaning and returns 400.
  const onlyControl = await instance.request(
    `/api/leaders/players/${encodeURIComponent(HOME)}/${encodeURIComponent('#P0PYQ8R2')}/flagged`,
    {
      method: 'PUT',
      headers: { Cookie: admin.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: '\u0007\u001b' }),
    },
  )
  expect(onlyControl.status).toBe(400)

  // Mixed control chars are cleaned before storing.
  const cleaned = await instance.request(
    `/api/leaders/players/${encodeURIComponent(HOME)}/${encodeURIComponent('#P0PYQ8R2')}/flagged`,
    {
      method: 'PUT',
      headers: { Cookie: admin.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: 'warn\u0007ed\u001b' }),
    },
  )
  expect(cleaned.status).toBe(200)
  const stored = await pool.query<{ note: string }>(
    'SELECT note FROM player_marks WHERE clan_tag = $1 AND player_tag = $2',
    [HOME, '#P0PYQ8R2'],
  )
  expect(stored.rows[0]?.note).toBe('warned')

  // %00 in path parameters returns 404 before reaching Postgres.
  const nulParam = await instance.request('/api/admin/users/bad%00id/end-sessions', {
    method: 'POST',
    headers: { Cookie: admin.cookie },
  })
  expect(nulParam.status).toBe(404)

  // %00 in ?q= and /api/admin/record filters returns 400 instead of 500.
  const nulSearchUsers = await instance.request('/api/admin/users?q=ada%00test', {
    headers: { Cookie: admin.cookie },
  })
  expect(nulSearchUsers.status).toBe(400)

  const nulSearchRoles = await instance.request('/api/admin/roles?q=ada%00test', {
    headers: { Cookie: admin.cookie },
  })
  expect(nulSearchRoles.status).toBe(400)

  const nulRecordFilter = await instance.request('/api/admin/record?person=ada%00test', {
    headers: { Cookie: admin.cookie },
  })
  expect(nulRecordFilter.status).toBe(400)
})

test('admin users and roles compute game level using services.now() instead of SQL now()', async () => {
  const admin = await person('admin', false)
  const memberId = randomUUID()
  await pool.query("INSERT INTO people (id, display_name, role) VALUES ($1, 'Timed Member', 'none')", [
    memberId,
  ])
  await pool.query(
    `INSERT INTO clash_accounts (tag, person_id, proven_at, name, town_hall, clan_tag, home_seen_at, home_rank)
     VALUES ('#P0PYQ8R2', $1, '2026-12-01T00:00:00.000Z', 'Ada', 16, $2, '2026-12-01T00:00:00.000Z', 'member')`,
    [memberId, HOME],
  )

  // 4 days later -> still within 7-day window => member.
  const withinWindow = app({}, () => new Date('2026-12-05T00:00:00.000Z'))
  const usersWithin = await withinWindow.request('/api/admin/users?q=Timed', {
    headers: { Cookie: admin.cookie },
  })
  expect(usersWithin.status).toBe(200)
  expect(((await usersWithin.json()) as { users: { level: string }[] }).users[0]?.level).toBe('member')

  // 10 days later -> outside 7-day window => guest.
  const expiredWindow = app({}, () => new Date('2026-12-11T00:00:00.000Z'))
  const rolesExpired = await expiredWindow.request('/api/admin/roles?q=Timed', {
    headers: { Cookie: admin.cookie },
  })
  expect(rolesExpired.status).toBe(200)
  expect(((await rolesExpired.json()) as { people: { level: string }[] }).people[0]?.level).toBe('guest')
})

test('reps wars maps private war logs with known clan name and avoids caching malformed upstream errors', async () => {
  const rep = await person('rep', false)

  // Private war log (HTTP 403 -> ClashPrivate) stays in the response with private: true and cached clan name.
  await pool.query(
    `INSERT INTO cache (key, value, fetched_at) VALUES ($1, $2::jsonb, now())`,
    [`clan:v3:${HOME}`, JSON.stringify({ tag: HOME, name: 'The Nations Alpha', members: 45 })],
  )

  const privateApp = createApp(pool, {
    servePages: false,
    config: { homeClanTags: [HOME] },
    clash: {
      ...clash,
      getWarLog: async () => {
        throw new ClashPrivate()
      },
    },
  })

  const privateRes = await privateApp.request('/api/reps/wars', { headers: { Cookie: rep.cookie } })
  expect(privateRes.status).toBe(200)
  expect(await privateRes.json()).toEqual({
    clans: [
      {
        tag: HOME,
        name: 'The Nations Alpha',
        private: true,
        record: { wins: 0, losses: 0, ties: 0 },
        wars: [],
      },
    ],
  })

  // Malformed / unavailable war log must NOT be cached as "0 wars" for an hour.
  await pool.query('DELETE FROM cache WHERE key = $1', [`warlog:${HOME}`])
  let failOnce = true
  const flakyApp = createApp(pool, {
    servePages: false,
    config: { homeClanTags: [HOME] },
    clash: {
      ...clash,
      getWarLog: async () => {
        if (failOnce) {
          failOnce = false
          throw new ClashUnavailable('malformed')
        }
        return clash.getWarLog()
      },
    },
  })

  const failed = await flakyApp.request('/api/reps/wars', { headers: { Cookie: rep.cookie } })
  expect(failed.status).toBe(503)

  const recovered = await flakyApp.request('/api/reps/wars', { headers: { Cookie: rep.cookie } })
  expect(recovered.status).toBe(200)
  expect(await recovered.json()).toMatchObject({
    clans: [{ tag: HOME, name: 'The Nations Alpha', private: false, record: { wins: 1 } }],
  })
})

test('announcement PUT and DELETE share the 20/hour per-leader rate limit with POST', async () => {
  const fixedNow = new Date('2026-12-10T12:00:00.000Z')
  const instance = app({}, () => fixedNow)
  const first = await person('rep', false)
  const second = await person('rep', false)

  const created = await instance.request('/api/leaders/announcements', {
    method: 'POST',
    headers: { Cookie: first.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Initial', text: 'Body' }),
  })
  expect(created.status).toBe(201)
  const { announcement } = (await created.json()) as { announcement: { id: string } }

  // 19 edits bring the total to 20 mutations this hour.
  for (let i = 0; i < 19; i += 1) {
    const edited = await instance.request(`/api/leaders/announcements/${announcement.id}`, {
      method: 'PUT',
      headers: { Cookie: first.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: `Edit ${i}`, text: 'Body' }),
    })
    expect(edited.status).toBe(200)
  }

  // 21st request (PUT or DELETE) hits 429.
  const limitedPut = await instance.request(`/api/leaders/announcements/${announcement.id}`, {
    method: 'PUT',
    headers: { Cookie: first.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Too many', text: 'Body' }),
  })
  expect(limitedPut.status).toBe(429)

  const limitedDelete = await instance.request(`/api/leaders/announcements/${announcement.id}`, {
    method: 'DELETE',
    headers: { Cookie: first.cookie },
  })
  expect(limitedDelete.status).toBe(429)

  // Another leader still has their own bucket and can delete it.
  const otherDelete = await instance.request(`/api/leaders/announcements/${announcement.id}`, {
    method: 'DELETE',
    headers: { Cookie: second.cookie },
  })
  expect(otherDelete.status).toBe(200)
})
