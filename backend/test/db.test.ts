import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { createPool, forPerson, withTransaction } from '../src/db.ts'
import { migrate } from '../src/migrations.ts'
import { createTestPool, emptyDatabase, testDatabaseUrl, truncateAll } from './helpers.ts'

let adminPool: Pool

beforeAll(async () => {
  adminPool = createTestPool()
  await emptyDatabase(adminPool)
  await migrate(adminPool)
})

beforeEach(async () => {
  await truncateAll(adminPool)
})

afterAll(async () => {
  await adminPool.end()
})

test('createPool requires DATABASE_URL and sets query_timeout strictly above statement_timeout', async () => {
  expect(() => createPool('')).toThrow(/DATABASE_URL is missing/)

  const pool = createPool(testDatabaseUrl())
  try {
    const opts = pool.options
    expect(opts.statement_timeout).toBe(10_000)
    expect(opts.query_timeout).toBe(20_000)
    expect(Number(opts.query_timeout)).toBeGreaterThan(Number(opts.statement_timeout))
  } finally {
    await pool.end()
  }
})

test('destroys timed-out client on client-side query_timeout so the pool stays healthy', async () => {
  const pool = new Pool({
    connectionString: testDatabaseUrl(),
    max: 1,
    statement_timeout: 5_000,
    query_timeout: 120,
  })
  pool.on('error', () => undefined)

  try {
    const before = await pool.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    const pidBefore = before.rows[0].pid

    await expect(
      withTransaction(pool, async (client) => {
        await client.query('SELECT pg_sleep(0.6)')
      }),
    ).rejects.toThrow(/Query read timeout/)

    // Pool must destroy the timed-out connection and immediately serve a fresh,
    // clean session (no 25P02 aborted transaction state, new backend PID).
    const after = await pool.query<{ pid: number; ok: number }>(
      'SELECT pg_backend_pid() AS pid, 1 AS ok',
    )
    expect(after.rows[0].ok).toBe(1)
    expect(after.rows[0].pid).not.toBe(pidBefore)
  } finally {
    await pool.end()
  }
})

test('destroys timed-out client on server-side statement_timeout (57014) so the pool stays healthy', async () => {
  const pool = new Pool({
    connectionString: testDatabaseUrl(),
    max: 1,
    statement_timeout: 120,
    query_timeout: 2_000,
  })
  pool.on('error', () => undefined)

  try {
    const before = await pool.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    const pidBefore = before.rows[0].pid

    await expect(
      withTransaction(pool, async (client) => {
        await client.query('SELECT pg_sleep(0.6)')
      }),
    ).rejects.toMatchObject({ code: '57014' })

    const after = await pool.query<{ pid: number; ok: number }>(
      'SELECT pg_backend_pid() AS pid, 1 AS ok',
    )
    expect(after.rows[0].ok).toBe(1)
    expect(after.rows[0].pid).not.toBe(pidBefore)
  } finally {
    await pool.end()
  }
})

test('rolls back cleanly and reuses the healthy connection on normal application errors', async () => {
  const pool = new Pool({
    connectionString: testDatabaseUrl(),
    max: 1,
    statement_timeout: 10_000,
    query_timeout: 20_000,
  })

  try {
    const before = await pool.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    const pidBefore = before.rows[0].pid

    await expect(
      withTransaction(pool, async (client) => {
        await client.query(`INSERT INTO people (id, display_name) VALUES ('rolled-back', 'Ghost')`)
        throw new Error('business-rule-rejection')
      }),
    ).rejects.toThrow('business-rule-rejection')

    const after = await pool.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    expect(after.rows[0].pid).toBe(pidBefore)

    const leftover = await pool.query(`SELECT 1 FROM people WHERE id = 'rolled-back'`)
    expect(leftover.rowCount).toBe(0)
  } finally {
    await pool.end()
  }
})

test('passes rollback errors into client.release(err) so broken connections are destroyed', async () => {
  let releasedWith: unknown = 'not-called'
  const rollbackErr = new Error('socket closed during rollback')

  const fakeClient = {
    query: async (sql: string) => {
      if (sql === 'BEGIN') return { rows: [] }
      if (sql === 'ROLLBACK') throw rollbackErr
      throw new Error('query failed')
    },
    release: (err?: Error | boolean) => {
      releasedWith = err
    },
  } as unknown as PoolClient

  const fakePool = {
    connect: async () => fakeClient,
  } as unknown as Pool

  await expect(
    withTransaction(fakePool, async (client) => {
      await client.query('SELECT 1')
    }),
  ).rejects.toThrow('query failed')

  expect(releasedWith).toBe(rollbackErr)
})

test('forPerson requires $1 in SQL to prevent parameter-index drift', async () => {
  const seen: Array<{ sql: string; params: unknown[] }> = []
  const fakeDb = {
    query: async (sql: string, params: unknown[] = []) => {
      seen.push({ sql, params })
      return { rows: [], rowCount: 0 }
    },
  } as unknown as Pool

  const scoped = forPerson(fakeDb, 'person-1')
  await scoped.query('SELECT * FROM notifications WHERE person_id = $1 AND kind = $2', ['role'])
  expect(seen).toEqual([
    {
      sql: 'SELECT * FROM notifications WHERE person_id = $1 AND kind = $2',
      params: ['person-1', 'role'],
    },
  ])

  expect(() => scoped.query('SELECT * FROM notifications')).toThrow(/must reference \$1/)
  expect(() => scoped.query('SELECT * FROM notifications WHERE id = $10', ['x'])).toThrow(
    /must reference \$1/,
  )
})
