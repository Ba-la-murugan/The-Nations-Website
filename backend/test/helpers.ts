import { Pool } from 'pg'

// The tests run against an empty database of their own (T-P1-05), never against
// the development one. `just db-setup` creates it and `just test` passes the address.
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL

  if (!url) {
    throw new Error('TEST_DATABASE_URL is missing. Run `just db-setup` then `just test`.')
  }

  return url
}

export function createTestPool(): Pool {
  return new Pool({ connectionString: testDatabaseUrl(), max: 2 })
}

// Starts from nothing, so "the migration works on an empty database" is real.
export async function emptyDatabase(pool: Pool): Promise<void> {
  await pool.query('DROP SCHEMA IF EXISTS site CASCADE')
  await pool.query('CREATE SCHEMA site')
}

export async function truncateAll(pool: Pool): Promise<void> {
  await pool.query(
    `TRUNCATE people, sessions, logins, login_attempts, passkeys, passkey_challenges,
              clash_accounts, rate_limits, notifications, notification_settings,
              change_record, push_subscriptions, push_deliveries, notification_events,
              board_seen, announcements, help_posts, help_comments, help_events,
              rosters, roster_players, player_marks, cache CASCADE`,
  )
}
