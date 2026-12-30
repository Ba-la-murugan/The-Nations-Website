import type { Pool } from 'pg'

export type CleanupCounts = {
  sessions: number
  loginAttempts: number
  passkeyChallenges: number
  rateLimits: number
  notifications: number
  helpPosts: number
  playerMarks: number
  changeRecord: number
  cache: number
  notificationEvents: number
}

// The once-a-day clean-up (DEC-17, S16, S23, S25): expired sessions and login
// attempts, rate-limit rows older than a day, notifications over 30 days old,
// closed Help Desk posts over 12 months old, player marks over 90 days old,
// change-record rows and notification events over 12 months old, and cache
// entries older than 7 days.
export async function cleanup(pool: Pool, now: Date = new Date()): Promise<CleanupCounts> {
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const sessions = await client.query(
      'DELETE FROM sessions WHERE expires_at < $1 OR idle_expires_at < $1',
      [now],
    )
    const loginAttempts = await client.query('DELETE FROM login_attempts WHERE expires_at < $1', [
      now,
    ])
    const passkeyChallenges = await client.query(
      'DELETE FROM passkey_challenges WHERE expires_at < $1',
      [now],
    )
    const rateLimits = await client.query(
      `DELETE FROM rate_limits WHERE window_start < $1::timestamptz - interval '1 day'`,
      [now],
    )
    const notifications = await client.query(
      `DELETE FROM notifications WHERE created_at < $1::timestamptz - interval '30 days'`,
      [now],
    )
    const helpPosts = await client.query(
      `DELETE FROM help_posts
        WHERE state = 'closed' AND closed_at < $1::timestamptz - interval '12 months'`,
      [now],
    )
    const playerMarks = await client.query(
      `DELETE FROM player_marks WHERE at < $1::timestamptz - interval '90 days'`,
      [now],
    )
    const changeRecord = await client.query(
      `DELETE FROM change_record WHERE at < $1::timestamptz - interval '12 months'`,
      [now],
    )
    const cache = await client.query(
      `DELETE FROM cache WHERE fetched_at < $1::timestamptz - interval '7 days'`,
      [now],
    )
    const notificationEvents = await client.query(
      `DELETE FROM notification_events WHERE created_at < $1::timestamptz - interval '12 months'`,
      [now],
    )

    await client.query('COMMIT')

    return {
      sessions: sessions.rowCount ?? 0,
      loginAttempts: loginAttempts.rowCount ?? 0,
      passkeyChallenges: passkeyChallenges.rowCount ?? 0,
      rateLimits: rateLimits.rowCount ?? 0,
      notifications: notifications.rowCount ?? 0,
      helpPosts: helpPosts.rowCount ?? 0,
      playerMarks: playerMarks.rowCount ?? 0,
      changeRecord: changeRecord.rowCount ?? 0,
      cache: cache.rowCount ?? 0,
      notificationEvents: notificationEvents.rowCount ?? 0,
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}
