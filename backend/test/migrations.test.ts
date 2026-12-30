import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import type { Pool } from 'pg'
import { migrate } from '../src/migrations.ts'
import { createTestPool, emptyDatabase } from './helpers.ts'

let pool: Pool

beforeAll(async () => {
  pool = createTestPool()
})

beforeEach(async () => {
  await emptyDatabase(pool)
})

afterAll(async () => {
  await pool.end()
})

test('applies every file once on an empty database', async () => {
  const first = await migrate(pool)

  expect(first.length).toBeGreaterThan(0)

  const rows = await pool.query<{ version: string }>(
    'SELECT version FROM schema_migrations ORDER BY version',
  )
  expect(rows.rows.map((row) => row.version)).toEqual(first)
})

test('a second start applies nothing', async () => {
  await migrate(pool)
  const second = await migrate(pool)

  expect(second).toEqual([])
})

test('the tables the clean-up needs exist in schema site', async () => {
  await migrate(pool)
  const tables = await pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'site'`,
  )
  const names = tables.rows.map((row) => row.table_name)

  expect(names).toEqual(
    expect.arrayContaining([
      'people',
      'sessions',
      'login_attempts',
      'rate_limits',
      'notifications',
      'schema_migrations',
    ]),
  )

  const indexes = await pool.query<{ indexname: string }>(
    `SELECT indexname FROM pg_indexes WHERE schemaname = 'site'`,
  )
  expect(indexes.rows.map((row) => row.indexname)).toEqual(
    expect.arrayContaining([
      'push_subscriptions_person',
      'push_deliveries_subscription',
      'help_comments_person',
    ]),
  )
})

test('a failing file changes nothing, records nothing and stops the start', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'nations-migrations-'))
  await writeFile(
    join(folder, '0001_broken.sql'),
    'CREATE TABLE broken_table (id integer); SELECT this_is_not_sql;',
  )

  await expect(migrate(pool, pathToFileURL(folder + '/'))).rejects.toThrow(
    /Migration 0001_broken failed/,
  )

  const table = await pool.query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema = 'site' AND table_name = 'broken_table'`,
  )
  expect(table.rowCount).toBe(0)

  const recorded = await pool.query(
    `SELECT 1 FROM schema_migrations WHERE version = '0001_broken'`,
  )
  expect(recorded.rowCount).toBe(0)
})
