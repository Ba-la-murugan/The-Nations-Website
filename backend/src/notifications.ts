import type { Pool } from 'pg'

// S21's "a CWL clan opened" notification and the states the job remembers
// (DEC-18). The board itself comes from the bot's database (S10); until its
// column names arrive (T-P6-00) the reader answers null and this step is
// skipped, exactly as the spec asks when the bot's database cannot be read.

export type BoardRow = {
  clanTag: string
  clanName: string
  league: string
  state: string
  freeSpots: number
}

export type BoardSnapshot = { rows: BoardRow[]; fetchedAt: Date }

export type BoardSource = () => Promise<BoardSnapshot | null>

const FRESH_FOR_MS = 60 * 60 * 1000
const TEXT_LIMIT = 120

// The CWL month the event key belongs to, in UTC.
export function cwlMonth(now: Date): string {
  return now.toISOString().slice(0, 7)
}

// S21: the text is plain, one line, at most 120 characters. A clan's name comes
// from the board, so control characters and line breaks are removed here rather
// than trusted.
function clean(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
}

export function openedText(row: BoardRow): string {
  const spots = Number.isFinite(row.freeSpots) ? Math.max(0, Math.floor(row.freeSpots)) : 0
  const text = `${clean(row.clanName)} (${clean(row.league)}) is open: ${spots} ${spots === 1 ? 'spot' : 'spots'}.`
  return text.slice(0, TEXT_LIMIT)
}

// One run of the "clan opened" check: a clan that is open now and was not when
// the job last looked makes one notification for every Member and above. The
// event key is claimed before the notifications, so a repeat run (or a second
// server) cannot make them twice. The states seen are saved afterwards.
export async function cwlOpenRound(
  pool: Pool,
  snapshot: BoardSnapshot | null,
  now: Date = new Date(),
): Promise<{ opened: number; notified: number; skipped: 'no-board' | 'stale' | null }> {
  if (!snapshot) return { opened: 0, notified: 0, skipped: 'no-board' }

  if (now.getTime() - snapshot.fetchedAt.getTime() > FRESH_FOR_MS) {
    return { opened: 0, notified: 0, skipped: 'stale' }
  }

  const month = cwlMonth(now)
  const seen = await pool.query<{ clan_tag: string; state: string }>(
    'SELECT clan_tag, state FROM board_seen WHERE month = $1',
    [month],
  )
  const before = new Map(seen.rows.map((row) => [row.clan_tag, row.state]))

  let opened = 0
  let notified = 0

  for (const row of snapshot.rows) {
    if (row.state === 'open' && before.get(row.clanTag) !== 'open') {
      const claim = await pool.query(
        'INSERT INTO notification_events (event_key) VALUES ($1) ON CONFLICT DO NOTHING',
        [`${month}:${row.clanTag}`],
      )

      if ((claim.rowCount ?? 0) > 0) {
        opened += 1

        // Every Member and above at this moment: a role by hand, or a proven
        // account seen in a home clan in the last seven days (S8). The person's
        // own setting decides whether the notification is made (S21).
        const made = await pool.query(
          `INSERT INTO notifications (id, person_id, kind, body, link)
           SELECT gen_random_uuid()::text, p.id, 'cwl-open', $1, '/cwl'
             FROM people p
            WHERE (p.role <> 'none'
                   OR EXISTS (SELECT 1 FROM clash_accounts a
                               WHERE a.person_id = p.id
                                 AND a.home_seen_at IS NOT NULL
                                 AND a.home_seen_at > $2::timestamptz - interval '7 days'))
              AND NOT EXISTS (
                SELECT 1 FROM notification_settings s
                 WHERE s.person_id = p.id AND s.kind = 'cwl-open' AND s.on_value = false
              )`,
          [openedText(row), now],
        )
        notified += made.rowCount ?? 0
      }
    }

    // The board row's own state is saved, open or not, so the next run knows
    // what changed. The prior states are read once above, so every row can be
    // written in one pass without reading its own update back.
    await pool.query(
      `INSERT INTO board_seen (month, clan_tag, state) VALUES ($1, $2, $3)
       ON CONFLICT (month, clan_tag) DO UPDATE SET state = EXCLUDED.state`,
      [month, row.clanTag, row.state],
    )
  }

  return { opened, notified, skipped: null }
}
