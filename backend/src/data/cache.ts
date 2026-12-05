import type { Pool } from 'pg'

// The site's own cache table (S18, DEC-11). A value is stored with the time it
// was fetched, so a failed refresh can keep showing the last good answer.
export type CacheRow<T> = { value: T; fetchedAt: Date }

export async function readCache<T>(pool: Pool, key: string): Promise<CacheRow<T> | null> {
  const result = await pool.query<{ value: T; fetched_at: Date }>(
    'SELECT value, fetched_at FROM cache WHERE key = $1',
    [key],
  )

  const row = result.rows[0]
  return row ? { value: row.value, fetchedAt: new Date(row.fetched_at) } : null
}

export async function writeCache(pool: Pool, key: string, value: unknown): Promise<void> {
  await pool.query(
    `INSERT INTO cache (key, value, fetched_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, fetched_at = EXCLUDED.fetched_at`,
    [key, JSON.stringify(value)],
  )
}

export function isFresh(fetchedAt: Date, maxAgeMs: number, now: Date = new Date()): boolean {
  return now.getTime() - fetchedAt.getTime() <= maxAgeMs
}
