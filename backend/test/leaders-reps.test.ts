import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { createApp } from '../src/app.ts'
import { migrate } from '../src/migrations.ts'
import { createSession } from '../src/auth/sessions.ts'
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
    'TRUNCATE people, sessions, rosters, roster_players, player_marks, cwl_guide, cache, change_record, rate_limits CASCADE',
  )
  await pool.query(
    `INSERT INTO cwl_guide (league, town_hall) VALUES ('Master 1', 18), ('Master 2', 8)`,
  )
})

afterAll(async () => {
  await pool.end()
})

async function person(role: 'none' | 'rep' = 'rep', cwlTeam = true) {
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

function app(config = {}) {
  return createApp(pool, {
    servePages: false,
    config: { homeClanTags: [HOME], clanWeightsLink: 'https://weights.test', ...config },
    clash,
  })
}

test('a rep reads the last wars and the Clan Weights link', async () => {
  const instance = app()
  const rep = await person()

  const wars = await instance.request('/api/reps/wars', { headers: { Cookie: rep.cookie } })
  expect(wars.status).toBe(200)
  expect(await wars.json()).toMatchObject({
    clans: [{ tag: HOME, record: { wins: 1, losses: 0, ties: 0 } }],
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
})
