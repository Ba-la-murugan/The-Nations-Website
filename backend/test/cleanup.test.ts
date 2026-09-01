import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import type { Pool } from 'pg'
import { cleanup } from '../src/cleanup.ts'
import { createTestPool, emptyDatabase, truncateAll } from './helpers.ts'

const NOW = new Date('2026-12-01T12:00:00.000Z')

let pool: Pool

beforeAll(async () => {
  pool = createTestPool()
  await emptyDatabase(pool)
  const { migrate } = await import('../src/migrations.ts')
  await migrate(pool)
})

beforeEach(async () => {
  await truncateAll(pool)
})

afterAll(async () => {
  await pool.end()
})

async function seed() {
  await pool.query(
    `INSERT INTO people (id, display_name) VALUES ('person-1', 'Test Person')`,
  )

  await pool.query(
    `INSERT INTO sessions (token_hash, person_id, provider, expires_at, idle_expires_at)
     VALUES
       ('expired-absolute', 'person-1', 'discord', $1::timestamptz - interval '1 minute', $1::timestamptz + interval '1 day'),
       ('expired-idle', 'person-1', 'discord', $1::timestamptz + interval '1 day', $1::timestamptz - interval '1 minute'),
       ('live', 'person-1', 'discord', $1::timestamptz + interval '1 day', $1::timestamptz + interval '1 hour')`,
    [NOW],
  )

  await pool.query(
    `INSERT INTO login_attempts (id_hash, provider, purpose, expires_at)
     VALUES
       ('old-attempt', 'google', 'login', $1::timestamptz - interval '1 minute'),
       ('live-attempt', 'google', 'login', $1::timestamptz + interval '10 minutes')`,
    [NOW],
  )

  await pool.query(
    `INSERT INTO rate_limits (key, window_start, count)
     VALUES
       ('old-window', $1::timestamptz - interval '2 days', 3),
       ('fresh-window', $1::timestamptz - interval '10 minutes', 1)`,
    [NOW],
  )

  await pool.query(
    `INSERT INTO notifications (id, person_id, kind, body, created_at)
     VALUES
       ('old-notification', 'person-1', 'test', 'old', $1::timestamptz - interval '31 days'),
       ('fresh-notification', 'person-1', 'test', 'fresh', $1::timestamptz - interval '5 days')`,
    [NOW],
  )
}

test('removes only the expired and the old rows', async () => {
  await seed()

  const counts = await cleanup(pool, NOW)

  expect(counts).toEqual({
    sessions: 2,
    loginAttempts: 1,
    rateLimits: 1,
    notifications: 1,
  })

  const sessions = await pool.query<{ token_hash: string }>(
    'SELECT token_hash FROM sessions ORDER BY token_hash',
  )
  expect(sessions.rows.map((row) => row.token_hash)).toEqual(['live'])

  const attempts = await pool.query<{ id_hash: string }>(
    'SELECT id_hash FROM login_attempts ORDER BY id_hash',
  )
  expect(attempts.rows.map((row) => row.id_hash)).toEqual(['live-attempt'])

  const limits = await pool.query<{ key: string }>('SELECT key FROM rate_limits')
  expect(limits.rows.map((row) => row.key)).toEqual(['fresh-window'])

  const notifications = await pool.query<{ id: string }>('SELECT id FROM notifications')
  expect(notifications.rows.map((row) => row.id)).toEqual(['fresh-notification'])
})

test('a second run removes nothing and is safe', async () => {
  await seed()
  await cleanup(pool, NOW)

  const counts = await cleanup(pool, NOW)

  expect(counts).toEqual({ sessions: 0, loginAttempts: 0, rateLimits: 0, notifications: 0 })
})

test('leaves another person\'s rows alone when only some are old', async () => {
  await pool.query(`INSERT INTO people (id, display_name) VALUES ('person-2', 'Other')`)
  await pool.query(
    `INSERT INTO notifications (id, person_id, kind, body, created_at)
     VALUES ('other-old', 'person-2', 'test', 'old', $1::timestamptz - interval '40 days')`,
    [NOW],
  )

  const counts = await cleanup(pool, NOW)

  expect(counts.notifications).toBe(1)
  const left = await pool.query('SELECT 1 FROM notifications')
  expect(left.rowCount).toBe(0)
})
