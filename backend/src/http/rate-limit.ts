import type { Pool } from 'pg'

export type Limit = { limit: number; windowMs: number }

// S17's limits, per rule. Everything else is 120 a minute per address.
export const LIMITS = {
  login: { limit: 10, windowMs: 60_000 },
  everythingElse: { limit: 120, windowMs: 60_000 },
} as const

export function windowStart(now: Date, windowMs: number): Date {
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs)
}

// One statement counts the hit and tells the caller what the count is, as S18
// describes, so two requests at the same moment cannot both slip under a limit.
export async function hit(
  pool: Pool,
  key: string,
  rule: Limit,
  now: Date = new Date(),
): Promise<{ allowed: boolean; count: number; limit: number }> {
  const start = windowStart(now, rule.windowMs)

  const result = await pool.query<{ count: number }>(
    `INSERT INTO rate_limits (key, window_start, count)
     VALUES ($1, $2, 1)
     ON CONFLICT (key, window_start)
     DO UPDATE SET count = rate_limits.count + 1
     RETURNING count`,
    [key, start],
  )

  const count = result.rows[0].count

  return { allowed: count <= rule.limit, count, limit: rule.limit }
}
