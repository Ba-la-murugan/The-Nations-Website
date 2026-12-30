import type { Pool } from 'pg'
import type { ClashClient } from './client.ts'

export const FIFTEEN_MINUTES_MS = 15 * 60 * 1000
export const ONE_HOUR_MS = 60 * 60 * 1000

async function refreshOneTag(
  pool: Pool,
  clash: ClashClient,
  homeClanTags: string[],
  tag: string,
  now: Date,
): Promise<boolean> {
  try {
    const player = await clash.getPlayer(tag)
    const inHome = player.clanTag !== null && homeClanTags.includes(player.clanTag)

    // S8: while in a home clan, update home_seen_at and home_rank to current
    // values; when outside a home clan, update clan_tag/rank/refreshed_at while
    // keeping home_seen_at and home_rank as they were (7-day grace window).
    await pool.query(
      `UPDATE clash_accounts
          SET name = $2,
              town_hall = $3,
              clan_tag = $4,
              clan_name = $5,
              rank = $6,
              refreshed_at = $7,
              home_seen_at = CASE WHEN $8 THEN $7 ELSE home_seen_at END,
              home_rank = CASE WHEN $8 THEN $6 ELSE home_rank END
        WHERE tag = $1`,
      [
        tag,
        player.name,
        player.townHall,
        player.clanTag,
        player.clanName,
        player.role,
        now,
        inHome,
      ],
    )
    return true
  } catch {
    // S8: when the game does not answer, the saved values stand.
    return false
  }
}

export async function refreshPersonClashAccounts(
  pool: Pool,
  clash: ClashClient | null,
  homeClanTags: string[],
  personId: string,
  now: Date,
  maxAgeMs = 0,
): Promise<number> {
  if (!clash) return 0

  const cutoff = maxAgeMs > 0 ? new Date(now.getTime() - maxAgeMs) : null
  const rows = await pool.query<{ tag: string }>(
    cutoff
      ? 'SELECT tag FROM clash_accounts WHERE person_id = $1 AND (refreshed_at IS NULL OR refreshed_at <= $2) ORDER BY proven_at LIMIT 25'
      : 'SELECT tag FROM clash_accounts WHERE person_id = $1 ORDER BY proven_at LIMIT 25',
    cutoff ? [personId, cutoff] : [personId],
  )

  if (rows.rows.length === 0) return 0

  let updated = 0
  for (const row of rows.rows) {
    if (await refreshOneTag(pool, clash, homeClanTags, row.tag, now)) updated += 1
  }
  return updated
}

export async function refreshStaleClashAccounts(
  pool: Pool,
  clash: ClashClient | null,
  homeClanTags: string[],
  now: Date,
  limit = 25,
): Promise<number> {
  if (!clash) return 0

  const cutoff = new Date(now.getTime() - ONE_HOUR_MS)
  const rows = await pool.query<{ tag: string }>(
    `SELECT tag FROM clash_accounts
      WHERE refreshed_at IS NULL OR refreshed_at <= $1
      ORDER BY refreshed_at ASC NULLS FIRST
      LIMIT $2`,
    [cutoff, limit],
  )

  let updated = 0
  for (const row of rows.rows) {
    if (await refreshOneTag(pool, clash, homeClanTags, row.tag, now)) updated += 1
  }
  return updated
}
