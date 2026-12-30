import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { createApp } from '../src/app.ts'
import { createSession } from '../src/auth/sessions.ts'
import { ClashNotFound, ClashUnavailable, type ClashClient, type PlayerInfo } from '../src/clash/client.ts'
import {
  FIFTEEN_MINUTES_MS,
  refreshPersonClashAccounts,
  refreshStaleClashAccounts,
  resetClashRefreshState,
} from '../src/clash/refresh.ts'
import { migrate } from '../src/migrations.ts'
import { createTestPool, emptyDatabase, truncateAll } from './helpers.ts'

const ORIGIN = 'https://thenations.test'
const HOME_CLAN = '#QPGPQ0RP'
const NOW = new Date('2026-12-22T12:00:00.000Z')

let pool: Pool

beforeAll(async () => {
  pool = createTestPool()
  await emptyDatabase(pool)
  await migrate(pool)
})

beforeEach(async () => {
  resetClashRefreshState()
  await truncateAll(pool)
})

afterAll(async () => {
  await pool.end()
})

function makeClashStub(getPlayer: ClashClient['getPlayer']): ClashClient {
  return {
    getClan: async () => {
      throw new ClashUnavailable()
    },
    getClanMembers: async () => ({ name: 'Blast', members: [] }),
    getCurrentWar: async () => ({ state: 'notInWar', endTime: null }),
    getWarLog: async () => [],
    getPlayer,
    verifyPlayerToken: async () => false,
  }
}

async function seedAccount(args: {
  personId: string
  tag: string
  refreshedAt: Date | null
  homeSeenAt?: Date | null
  homeRank?: string | null
}) {
  await pool.query(
    `INSERT INTO clash_accounts (tag, person_id, name, town_hall, clan_tag, clan_name, rank, refreshed_at, home_seen_at, home_rank)
     VALUES ($1, $2, 'Player', 16, $3, 'Blast', 'member', $4, $5, $6)`,
    [
      args.tag,
      args.personId,
      HOME_CLAN,
      args.refreshedAt,
      args.homeSeenAt ?? new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000),
      args.homeRank ?? 'member',
    ],
  )
}

async function seedPerson(role: 'none' | 'rep' | 'admin' = 'none') {
  const personId = randomUUID()
  await pool.query('INSERT INTO people (id, display_name, role) VALUES ($1, $2, $3)', [
    personId,
    `User-${personId.slice(0, 6)}`,
    role,
  ])
  return personId
}

test('request-time refresh bounds latency on hanging API calls and enters failure cooldown', async () => {
  const personId = await seedPerson()
  const stale = new Date(NOW.getTime() - 2 * 60 * 60 * 1000)
  for (let i = 0; i < 8; i++) {
    await seedAccount({ personId, tag: `#P0PYQ8R${i}`, refreshedAt: stale })
  }

  let calls = 0
  const hangingClash = makeClashStub(async () => {
    calls += 1
    return await new Promise<PlayerInfo>(() => {})
  })

  const started = Date.now()
  const updated = await refreshPersonClashAccounts(
    pool,
    hangingClash,
    [HOME_CLAN],
    personId,
    NOW,
    FIFTEEN_MINUTES_MS,
    { budgetMs: 80, cooldownMs: 60_000, concurrency: 3 },
  )
  const elapsedMs = Date.now() - started

  expect(updated).toBe(0)
  // Bounded by the 80ms budget rather than 8x sequential timeouts.
  expect(elapsedMs).toBeLessThan(1_000)
  // At most one concurrency wave started before the budget elapsed.
  expect(calls).toBeLessThanOrEqual(3)

  // Immediate retry during cooldown returns 0 without calling the external API.
  const callsBeforeCooldownCheck = calls
  const duringCooldown = await refreshPersonClashAccounts(
    pool,
    hangingClash,
    [HOME_CLAN],
    personId,
    new Date(NOW.getTime() + 10_000),
    FIFTEEN_MINUTES_MS,
    { budgetMs: 80, cooldownMs: 60_000, concurrency: 3 },
  )
  expect(duringCooldown).toBe(0)
  expect(calls).toBe(callsBeforeCooldownCheck)
})

test('concurrent request-time refreshes for the same person deduplicate into a single flight', async () => {
  const personId = await seedPerson()
  const stale = new Date(NOW.getTime() - 2 * 60 * 60 * 1000)
  await seedAccount({ personId, tag: '#P0PYQ8R2', refreshedAt: stale })
  await seedAccount({ personId, tag: '#P0PYQ8R8', refreshedAt: stale })

  const calledTags: string[] = []
  const slowClash = makeClashStub(async (tag) => {
    calledTags.push(tag)
    await new Promise((resolve) => setTimeout(resolve, 40))
    return {
      tag,
      name: 'Refreshed',
      townHall: 17,
      clanTag: HOME_CLAN,
      clanName: 'Blast',
      role: 'coLeader',
    }
  })

  const results = await Promise.all([
    refreshPersonClashAccounts(pool, slowClash, [HOME_CLAN], personId, NOW, FIFTEEN_MINUTES_MS),
    refreshPersonClashAccounts(pool, slowClash, [HOME_CLAN], personId, NOW, FIFTEEN_MINUTES_MS),
    refreshPersonClashAccounts(pool, slowClash, [HOME_CLAN], personId, NOW, FIFTEEN_MINUTES_MS),
    refreshPersonClashAccounts(pool, slowClash, [HOME_CLAN], personId, NOW, FIFTEEN_MINUTES_MS),
  ])

  expect(results).toEqual([2, 2, 2, 2])
  // Exactly one fetch per tag, not 4x.
  expect(calledTags.sort()).toEqual(['#P0PYQ8R2', '#P0PYQ8R8'])
})

test('background refresh advances refreshed_at on permanent 404 so dead tags cannot starve healthy accounts', async () => {
  const personId = await seedPerson()
  const twoHoursAgo = new Date(NOW.getTime() - 2 * 60 * 60 * 1000)
  const originalHomeSeen = new Date(NOW.getTime() - 24 * 60 * 60 * 1000)

  // Three dead tags with refreshed_at = NULL sort ahead of the two healthy tags.
  for (const tag of ['#DEAD0001', '#DEAD0002', '#DEAD0003']) {
    await seedAccount({
      personId,
      tag,
      refreshedAt: null,
      homeSeenAt: originalHomeSeen,
      homeRank: 'coLeader',
    })
  }
  for (const tag of ['#LIVE0001', '#LIVE0002']) {
    await seedAccount({ personId, tag, refreshedAt: twoHoursAgo })
  }

  const clash = makeClashStub(async (tag) => {
    if (tag.startsWith('#DEAD')) throw new ClashNotFound()
    return {
      tag,
      name: 'Alive',
      townHall: 18,
      clanTag: HOME_CLAN,
      clanName: 'Blast',
      role: 'coLeader',
    }
  })

  // First batch of 3 processes the 3 dead tags.
  const first = await refreshStaleClashAccounts(pool, clash, [HOME_CLAN], NOW, 3)
  expect(first).toBe(0)

  // Dead tags preserve their S8 grace fields while advancing refreshed_at.
  const deadRows = await pool.query<{ tag: string; refreshed_at: Date | null; home_rank: string }>(
    `SELECT tag, refreshed_at, home_rank FROM clash_accounts WHERE tag LIKE '#DEAD%' ORDER BY tag`,
  )
  for (const row of deadRows.rows) {
    expect(row.refreshed_at?.toISOString()).toBe(NOW.toISOString())
    expect(row.home_rank).toBe('coLeader')
  }

  // Second batch immediately reaches the 2 healthy accounts instead of retrying dead tags.
  const second = await refreshStaleClashAccounts(pool, clash, [HOME_CLAN], NOW, 3)
  expect(second).toBe(2)

  const liveRows = await pool.query<{ tag: string; town_hall: number }>(
    `SELECT tag, town_hall FROM clash_accounts WHERE tag LIKE '#LIVE%' ORDER BY tag`,
  )
  expect(liveRows.rows).toEqual([
    { tag: '#LIVE0001', town_hall: 18 },
    { tag: '#LIVE0002', town_hall: 18 },
  ])
})

test('background refresh backs off repeatedly failing tags so transient errors cannot starve healthy accounts', async () => {
  const personId = await seedPerson()
  const twoHoursAgo = new Date(NOW.getTime() - 2 * 60 * 60 * 1000)

  for (const tag of ['#FAIL0001', '#FAIL0002', '#FAIL0003']) {
    await seedAccount({ personId, tag, refreshedAt: null })
  }
  for (const tag of ['#GOOD0001', '#GOOD0002']) {
    await seedAccount({ personId, tag, refreshedAt: twoHoursAgo })
  }

  let failBroken = true
  const clash = makeClashStub(async (tag) => {
    if (tag.startsWith('#FAIL') && failBroken) throw new ClashUnavailable('upstream 503')
    return {
      tag,
      name: 'Recovered',
      townHall: 18,
      clanTag: HOME_CLAN,
      clanName: 'Blast',
      role: 'member',
    }
  })

  // Tick 1: hits the 3 failing tags and places them in backoff.
  expect(await refreshStaleClashAccounts(pool, clash, [HOME_CLAN], NOW, 3)).toBe(0)

  // Tick 2 (1 minute later): skips backed-off failing tags and refreshes the 2 healthy tags.
  const oneMinuteLater = new Date(NOW.getTime() + 60_000)
  expect(await refreshStaleClashAccounts(pool, clash, [HOME_CLAN], oneMinuteLater, 3)).toBe(2)

  // Tick 3 (6 minutes later, after 5m backoff expires): failing tags are retried and recover.
  failBroken = false
  const sixMinutesLater = new Date(NOW.getTime() + 6 * 60_000)
  expect(await refreshStaleClashAccounts(pool, clash, [HOME_CLAN], sixMinutesLater, 3)).toBe(3)
})

test('app middleware rejects bad Origin before Clash refresh and skips request-time refresh for manual roles', async () => {
  const memberId = await seedPerson('none')
  const adminId = await seedPerson('admin')
  const stale = new Date(NOW.getTime() - 2 * 60 * 60 * 1000)
  await seedAccount({ personId: memberId, tag: '#MEMB0001', refreshedAt: stale, homeRank: 'coLeader' })
  await seedAccount({ personId: adminId, tag: '#ADMN0001', refreshedAt: stale, homeRank: 'coLeader' })

  const memberSession = await createSession(pool, memberId, 'google', false, NOW)
  const adminSession = await createSession(pool, adminId, 'google', false, NOW)

  const refreshedTags: string[] = []
  const clash = makeClashStub(async (tag) => {
    refreshedTags.push(tag)
    return {
      tag,
      name: 'Player',
      townHall: 17,
      clanTag: HOME_CLAN,
      clanName: 'Blast',
      role: 'coLeader',
    }
  })

  const app = createApp(pool, {
    servePages: false,
    config: { publicUrl: ORIGIN, homeClanTags: [HOME_CLAN] },
    clash,
    now: () => NOW,
  })

  // 1. Cross-origin POST fails CSRF (403) before triggering request-time Clash refresh.
  const badOrigin = await app.request('/api/leaders/rosters/lock-all', {
    method: 'POST',
    headers: {
      Origin: 'https://evil.example',
      Cookie: `__Host-tn_session=${memberSession}`,
    },
  })
  expect(badOrigin.status).toBe(403)
  expect(refreshedTags).toEqual([])

  // 2. Manual admin role hitting /api/leaders/players skips request-time Clash refresh.
  const adminRes = await app.request('/api/leaders/players', {
    headers: { Cookie: `__Host-tn_session=${adminSession}` },
  })
  expect(adminRes.status).toBe(200)
  expect(refreshedTags).toEqual([])

  // 3. Game-derived member hitting /api/leaders/players DOES trigger request-time refresh.
  const memberRes = await app.request('/api/leaders/players', {
    headers: { Cookie: `__Host-tn_session=${memberSession}` },
  })
  expect(memberRes.status).toBe(200)
  expect(refreshedTags).toEqual(['#MEMB0001'])
})
