import { expect, test } from 'vitest'
import {
  createClashClient,
  parseClan,
  parsePlayer,
  parseWar,
  parseWarLog,
  ClashNotFound,
  ClashPrivate,
  ClashUnavailable,
} from '../src/clash/client.ts'
import { homeClanData } from '../src/clash/home.ts'
import type { Pool } from 'pg'

test('a clan answer passes only with every field the site shows', () => {
  expect(parseClan({ tag: '#QPGPQ0RP', name: 'Blast', members: 48 })).toEqual({
    tag: '#QPGPQ0RP',
    name: 'Blast',
    members: 48,
    warLeague: null,
    badgeUrl: null,
    description: null,
    leader: null,
    coLeaders: [],
  })

  expect(
    parseClan({
      tag: '#QPGPQ0RP',
      name: 'Blast',
      members: 48,
      description: 'Official FWA clan.\nJoin our BAND!',
      memberList: [
        { name: 'Chief', role: 'leader' },
        { name: 'Ada', role: 'coLeader' },
        { name: 'Bo', role: 'coLeader' },
        { name: 'Cy', role: 'member' },
      ],
    }),
  ).toMatchObject({
    description: 'Official FWA clan. Join our BAND!',
    leader: 'Chief',
    coLeaders: ['Ada', 'Bo'],
  })

  expect(
    parseClan({
      tag: '#QPGPQ0RP',
      name: 'Blast',
      members: 48,
      badgeUrls: { medium: 'https://api-assets.clashofclans.com/badges/200/test.png' },
    })?.badgeUrl,
  ).toBe('https://api-assets.clashofclans.com/badges/200/test.png')

  expect(
    parseClan({
      tag: '#QPGPQ0RP',
      name: 'Blast',
      members: 48,
      badgeUrls: { medium: 'https://evil.example/badge.png' },
    })?.badgeUrl,
  ).toBeNull()

  expect(parseClan({ tag: 'QPGPQ0RP', name: 'Blast', members: 48 })?.tag).toBe('#QPGPQ0RP')
  expect(parseClan({ tag: '#QPGPQ0RP', name: 'Blast' })).toBeNull()
  expect(parseClan({ tag: '#bad!', name: 'Blast', members: 1 })).toBeNull()
  expect(parseClan({ tag: '#QPGPQ0RP', name: '', members: 1 })).toBeNull()
  expect(parseClan({ tag: '#QPGPQ0RP', name: 'Blast', members: 51 })).toBeNull()
  expect(parseClan(null)).toBeNull()
})

test('a war state is one of the four the site knows', () => {
  expect(parseWar({ state: 'inWar', endTime: '2026-12-06T12:00:00.000Z' })).toEqual({
    state: 'inWar',
    endTime: '2026-12-06T12:00:00.000Z',
  })
  expect(parseWar({ state: 'somethingElse' })).toBeNull()
  expect(parseWar({})).toBeNull()
})

test('a war log leaves out entries that are not regular wars', () => {
  const log = parseWarLog({
    items: [
      {
        endTime: '2026-12-01T00:00:00.000Z',
        teamSize: 50,
        result: 'win',
        team: { stars: 45, destructionPercentage: 92.5 },
        opponent: { tag: '#8QR2Y0V', name: 'Rivals', stars: 40, destructionPercentage: 88.1 },
      },
      { teamSize: 15, result: 'win' },
    ],
  })

  expect(log).toHaveLength(1)
  expect(log[0]).toMatchObject({ result: 'win', stars: 45, opponentName: 'Rivals' })
  expect(parseWarLog({ items: [] })).toEqual([])
  expect(() => parseWarLog(null)).toThrow(ClashUnavailable)
  expect(() => parseWarLog({})).toThrow(ClashUnavailable)
  expect(() => parseWarLog({ items: 'bad' })).toThrow(ClashUnavailable)
})

test('getWarLog distinguishes HTTP 403 private war logs from 404 and upstream/malformed errors', async () => {
  function clientWith(status: number, body: unknown) {
    return createClashClient({
      apiKey: 'test-key',
      baseUrl: 'https://game.test/v1',
      fetchImpl: (async () => new Response(JSON.stringify(body), { status })) as typeof fetch,
    })
  }

  await expect(clientWith(403, { reason: 'accessDenied' }).getWarLog('#QPGPQ0RP')).rejects.toBeInstanceOf(
    ClashPrivate,
  )
  await expect(clientWith(404, { reason: 'notFound' }).getWarLog('#QPGPQ0RP')).rejects.toBeInstanceOf(
    ClashNotFound,
  )
  await expect(clientWith(503, { reason: 'outage' }).getWarLog('#QPGPQ0RP')).rejects.toBeInstanceOf(
    ClashUnavailable,
  )
  await expect(clientWith(200, { unexpected: true }).getWarLog('#QPGPQ0RP')).rejects.toBeInstanceOf(
    ClashUnavailable,
  )
})

test('a player answer includes the clan, rank, and safe Clash icon URLs', () => {
  expect(
    parsePlayer({
      tag: '#2089PYQ0R',
      name: 'Ada',
      townHallLevel: 16,
      clan: {
        tag: '#QPGPQ0RP',
        name: 'Blast',
        badgeUrls: { small: 'https://api-assets.clashofclans.com/badges/70/test.png' },
      },
      league: {
        name: 'Titan League I',
        iconUrls: { small: 'https://api-assets.clashofclans.com/leagues/72/titan.png' },
      },
      role: 'coLeader',
    }),
  ).toEqual({
    tag: '#2089PYQ0R',
    name: 'Ada',
    townHall: 16,
    clanTag: '#QPGPQ0RP',
    clanName: 'Blast',
    clanBadgeUrl: 'https://api-assets.clashofclans.com/badges/70/test.png',
    leagueName: 'Titan League I',
    leagueIconUrl: 'https://api-assets.clashofclans.com/leagues/72/titan.png',
    role: 'coLeader',
  })

  expect(
    parsePlayer({
      tag: '#2089PYQ0R',
      name: 'Ada',
      townHallLevel: 16,
      clan: {
        tag: '#QPGPQ0RP',
        name: 'Blast',
        badgeUrls: { small: 'https://evil.example/badge.png' },
      },
      league: {
        name: 'Titan League I',
        iconUrls: { small: 'javascript:alert(1)' },
      },
      role: 'coLeader',
    }),
  ).toMatchObject({
    clanBadgeUrl: null,
    leagueName: 'Titan League I',
    leagueIconUrl: null,
  })
})

test('the client sends the key, verifies a token, and refuses a bad answer', async () => {
  const calls: string[] = []
  const client = createClashClient({
    apiKey: 'test-key',
    baseUrl: 'https://game.test/v1',
    fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url)
      calls.push(target)
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer test-key')

      if (target.endsWith('/verifytoken')) return new Response(JSON.stringify({ status: 'ok' }), { status: 200 })
      if (target.endsWith('/players/%232089PYQ0R')) {
        return new Response(JSON.stringify({ tag: '#2089PYQ0R', name: 'Ada', townHallLevel: 16 }), { status: 200 })
      }
      return new Response(JSON.stringify({ nonsense: true }), { status: 200 })
    }) as typeof fetch,
  })

  await expect(client.verifyPlayerToken('#2089PYQ0R', 'abc')).resolves.toBe(true)
  await expect(client.verifyPlayerToken('#2089PYQ0R', '')).resolves.toBe(false)
  await expect(client.getPlayer('#2089PYQ0R')).resolves.toMatchObject({ name: 'Ada', townHall: 16 })
  await expect(client.getClan('#QPGPQ0RP')).rejects.toBeInstanceOf(ClashUnavailable)
  expect(calls.length).toBe(3)
})

test('verifyPlayerToken returns false only on 404 or 200 non-ok and throws ClashUnavailable on outages', async () => {
  function clientWithStatus(status: number, body?: unknown) {
    return createClashClient({
      apiKey: 'test-key',
      baseUrl: 'https://game.test/v1',
      fetchImpl: (async () =>
        new Response(body === undefined ? null : JSON.stringify(body), { status })) as typeof fetch,
    })
  }

  await expect(clientWithStatus(200, { status: 'ok' }).verifyPlayerToken('#2089PYQ0R', 'tok')).resolves.toBe(true)
  await expect(
    clientWithStatus(200, { status: 'invalid' }).verifyPlayerToken('#2089PYQ0R', 'tok'),
  ).resolves.toBe(false)
  await expect(clientWithStatus(404, { reason: 'notFound' }).verifyPlayerToken('#2089PYQ0R', 'tok')).resolves.toBe(
    false,
  )

  for (const outageStatus of [503, 429, 502, 500]) {
    await expect(
      clientWithStatus(outageStatus, { reason: 'outage' }).verifyPlayerToken('#2089PYQ0R', 'tok'),
    ).rejects.toThrow(ClashUnavailable)
  }
})

// A tiny cache stand-in: the real table's shape, without a database.
function memoryPool(now: () => Date = () => new Date()) {
  const rows = new Map<string, { value: unknown; fetchedAt: Date }>()

  return {
    rows,
    pool: {
      query: async (sql: string, params: unknown[] = []) => {
        if (sql.includes('SELECT value, fetched_at FROM cache')) {
          const row = rows.get(String(params[0]))
          return { rows: row ? [{ value: row.value, fetched_at: row.fetchedAt }] : [] }
        }

        if (sql.includes('INSERT INTO cache')) {
          rows.set(String(params[0]), { value: JSON.parse(String(params[1])), fetchedAt: now() })
          return { rows: [] }
        }

        return { rows: [] }
      },
    } as unknown as Pool,
  }
}

test('live clan data is cached, and stale fallback data older than 1 hour is not labelled live', async () => {
  const baseTime = new Date('2026-12-10T12:00:00.000Z')
  let clock = baseTime
  const memory = memoryPool(() => clock)
  let working = true

  const client = {
    getClan: async (tag: string) => {
      if (!working) throw new ClashUnavailable()
      return {
        tag,
        name: 'Blast',
        members: 48,
        warLeague: null,
        badgeUrl: null,
        description: 'Official FWA clan',
        leader: 'Chief',
        coLeaders: ['Ada'],
      }
    },
    getClanMembers: async () => ({ name: 'Blast', members: [{ tag: '#AAA', name: 'Ada', role: 'member' }] }),
    getCurrentWar: async () => {
      if (!working) throw new ClashUnavailable()
      return { state: 'inWar' as const, endTime: null }
    },
    getWarLog: async () => [],
    getPlayer: async () => ({ tag: '#1', name: 'A', townHall: 1, clanTag: null, clanName: null, role: null }),
    verifyPlayerToken: async () => true,
  }

  const first = await homeClanData(memory.pool, client, ['#QPGPQ0RP'], clock)
  expect(first.live).toBe(true)
  expect(first.clans[0]).toMatchObject({ members: 48, warState: 'inWar', warStateLabel: 'Battle day' })

  // Within the 1-hour freshness window, cached data is still live even if upstream fails.
  working = false
  clock = new Date(baseTime.getTime() + 30 * 60 * 1000)
  const freshCache = await homeClanData(memory.pool, client, ['#QPGPQ0RP'], clock)
  expect(freshCache.live).toBe(true)
  expect(freshCache.clans[0].members).toBe(48)

  // Past the 1-hour window when upstream fails, saved data stands with its old time and live: false.
  clock = new Date(baseTime.getTime() + 2 * 60 * 60 * 1000)
  const staleCache = await homeClanData(memory.pool, client, ['#QPGPQ0RP'], clock)
  expect(staleCache.live).toBe(false)
  expect(staleCache.fetchedAt).toBe(baseTime.toISOString())
  expect(staleCache.clans[0].members).toBe(48)
})

test('without a game client the public list stays empty instead of inventing numbers', async () => {
  const data = await homeClanData(memoryPool().pool, null, ['#QPGPQ0RP'])
  expect(data).toEqual({ clans: [], fetchedAt: null, live: false })
})
