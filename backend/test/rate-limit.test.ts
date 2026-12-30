import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import type { Pool } from 'pg'
import { hit, windowStart } from '../src/http/rate-limit.ts'
import { migrate } from '../src/migrations.ts'
import { createTestPool, emptyDatabase } from './helpers.ts'

let pool: Pool

beforeAll(async () => {
  pool = createTestPool()
  await emptyDatabase(pool)
  await migrate(pool)
})

beforeEach(async () => {
  await pool.query('TRUNCATE rate_limits')
})

afterAll(async () => {
  await pool.end()
})

test('counts a hit in one statement and stops at the limit', async () => {
  const now = new Date('2026-12-01T10:00:30.000Z')
  const rule = { limit: 3, windowMs: 60_000 }
  const results = []

  for (let i = 0; i < 4; i += 1) {
    results.push(await hit(pool, 'test:counts', rule, now))
  }

  expect(results.map((result) => result.allowed)).toEqual([true, true, true, false])
  expect(results.map((result) => result.count)).toEqual([1, 2, 3, 4])
})

test('a new window starts again from one', async () => {
  const rule = { limit: 1, windowMs: 60_000 }
  const first = new Date('2026-12-01T11:00:10.000Z')
  const next = new Date('2026-12-01T11:01:10.000Z')

  expect((await hit(pool, 'test:window', rule, first)).allowed).toBe(true)
  expect((await hit(pool, 'test:window', rule, first)).allowed).toBe(false)
  expect((await hit(pool, 'test:window', rule, next)).allowed).toBe(true)
})

test('each key is counted on its own', async () => {
  const rule = { limit: 1, windowMs: 60_000 }
  const now = new Date('2026-12-01T12:00:00.000Z')

  expect((await hit(pool, 'test:one', rule, now)).allowed).toBe(true)
  expect((await hit(pool, 'test:two', rule, now)).allowed).toBe(true)
})

test('the window start is the first moment of the window', () => {
  const start = windowStart(new Date('2026-12-01T10:00:59.999Z'), 60_000)

  expect(start.toISOString()).toBe('2026-12-01T10:00:00.000Z')
})
