import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import type { Pool } from 'pg'
import { cwlMonth, cwlOpenRound, openedText, type BoardRow } from '../src/notifications.ts'
import { createTestPool, emptyDatabase, truncateAll } from './helpers.ts'

const NOW = new Date('2026-12-06T12:00:00.000Z')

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

function row(overrides: Partial<BoardRow> = {}): BoardRow {
  return {
    clanTag: '#QPGPQ0RP',
    clanName: 'Nations One',
    league: 'Champion 2',
    state: 'open',
    freeSpots: 3,
    ...overrides,
  }
}

async function seedPeople() {
  await pool.query(
    `INSERT INTO people (id, display_name, role) VALUES
       ('member-now', 'Member now', 'none'),
       ('member-old', 'Member long ago', 'none'),
       ('rep', 'Rep', 'rep'),
       ('quiet', 'Quiet member', 'none'),
       ('admin', 'Admin', 'admin')`,
  )

  // A proven account seen in a home clan today makes a Member (S8).
  await pool.query(
    `INSERT INTO clash_accounts (tag, person_id, proven_at, home_seen_at, home_rank)
     VALUES
       ('#AAA1', 'member-now', $1, $1, 'member'),
       ('#AAA2', 'member-old', $1 - interval '30 days', $1 - interval '30 days', 'member'),
       ('#AAA3', 'quiet', $1, $1, 'member')`,
    [NOW],
  )

  await pool.query(
    `INSERT INTO notification_settings (person_id, kind, on_value) VALUES ('quiet', 'cwl-open', false)`,
  )
}

test('the month and the text follow S21', () => {
  expect(cwlMonth(NOW)).toBe('2026-12')
  expect(openedText(row())).toBe('Nations One (Champion 2) is open: 3 spots.')
  expect(openedText(row({ freeSpots: 1 }))).toBe('Nations One (Champion 2) is open: 1 spot.')
  expect(openedText(row({ clanName: 'x'.repeat(200) })).length).toBe(120)
})

test('a board name with line breaks or control characters stays one plain line', () => {
  const text = openedText(row({ clanName: 'Nations\n\tOne\u0007  Two', league: 'Champion\n2' }))

  expect(text).toBe('Nations One Two (Champion 2) is open: 3 spots.')
  expect(text).not.toMatch(/[\u0000-\u001f\u007f]/)
})

test('a clan that just opened notifies every Member and above', async () => {
  await seedPeople()

  const result = await cwlOpenRound(pool, { rows: [row()], fetchedAt: NOW }, NOW)

  expect(result).toEqual({ opened: 1, notified: 3, skipped: null })

  const people = await pool.query<{ person_id: string }>(
    'SELECT person_id FROM notifications ORDER BY person_id',
  )
  // The rep and the admin are Members and above by role; the stale account is
  // not; the quiet member turned the kind off.
  expect(people.rows.map((entry) => entry.person_id)).toEqual(['admin', 'member-now', 'rep'])

  const text = await pool.query<{ body: string; link: string }>(
    'SELECT body, link FROM notifications LIMIT 1',
  )
  expect(text.rows[0]?.body).toBe('Nations One (Champion 2) is open: 3 spots.')
  expect(text.rows[0]?.link).toBe('/cwl')
})

test('a clan already seen open makes nothing twice', async () => {
  await seedPeople()
  await cwlOpenRound(pool, { rows: [row()], fetchedAt: NOW }, NOW)

  const second = await cwlOpenRound(pool, { rows: [row()], fetchedAt: NOW }, NOW)
  expect(second.opened).toBe(0)
  expect(second.notified).toBe(0)

  const count = await pool.query<{ count: string }>('SELECT count(*)::text AS count FROM notifications')
  expect(count.rows[0]?.count).toBe('3')
})

test('a clan that closes and opens again in the same month is not notified twice', async () => {
  await seedPeople()
  await cwlOpenRound(pool, { rows: [row({ state: 'open' })], fetchedAt: NOW }, NOW)
  await cwlOpenRound(pool, { rows: [row({ state: 'closed' })], fetchedAt: NOW }, NOW)

  const again = await cwlOpenRound(pool, { rows: [row({ state: 'open' })], fetchedAt: NOW }, NOW)

  expect(again.opened).toBe(0)
  const count = await pool.query<{ count: string }>('SELECT count(*)::text AS count FROM notifications')
  expect(count.rows[0]?.count).toBe('3')
})

test('a new month opens the event again', async () => {
  await seedPeople()
  await cwlOpenRound(pool, { rows: [row()], fetchedAt: NOW }, NOW)

  const january = new Date('2027-01-02T12:00:00.000Z')
  const result = await cwlOpenRound(pool, { rows: [row()], fetchedAt: january }, january)

  expect(result.opened).toBe(1)
})

test('without a board or with an old board nothing is made and nothing is saved', async () => {
  await seedPeople()

  expect(await cwlOpenRound(pool, null, NOW)).toEqual({ opened: 0, notified: 0, skipped: 'no-board' })

  const old = new Date(NOW.getTime() - 61 * 60 * 1000)
  expect(await cwlOpenRound(pool, { rows: [row()], fetchedAt: old }, NOW)).toEqual({
    opened: 0,
    notified: 0,
    skipped: 'stale',
  })

  expect((await pool.query('SELECT 1 FROM notifications')).rowCount).toBe(0)
  expect((await pool.query('SELECT 1 FROM board_seen')).rowCount).toBe(0)
})

test('a closed clan saves its state and makes no notification', async () => {
  await seedPeople()

  const result = await cwlOpenRound(pool, { rows: [row({ state: 'closed' })], fetchedAt: NOW }, NOW)

  expect(result).toEqual({ opened: 0, notified: 0, skipped: null })
  expect((await pool.query('SELECT 1 FROM notifications')).rowCount).toBe(0)

  const seen = await pool.query<{ state: string }>('SELECT state FROM board_seen')
  expect(seen.rows[0]?.state).toBe('closed')
})
