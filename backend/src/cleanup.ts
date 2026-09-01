import type { Pool } from 'pg'

export type CleanupCounts = {
  sessions: number
  loginAttempts: number
  rateLimits: number
  notifications: number
}

// The once-a-day clean-up (DEC-17): expired sessions and login attempts, rate-limit
// rows older than a day, and notifications over 30 days old (S18).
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
    const rateLimits = await client.query(
      `DELETE FROM rate_limits WHERE window_start < $1::timestamptz - interval '1 day'`,
      [now],
    )
    const notifications = await client.query(
      `DELETE FROM notifications WHERE created_at < $1::timestamptz - interval '30 days'`,
      [now],
    )

    await client.query('COMMIT')

    return {
      sessions: sessions.rowCount ?? 0,
      loginAttempts: loginAttempts.rowCount ?? 0,
      rateLimits: rateLimits.rowCount ?? 0,
      notifications: notifications.rowCount ?? 0,
    }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
