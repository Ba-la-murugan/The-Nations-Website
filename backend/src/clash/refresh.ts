import type { Pool } from 'pg'
import { ClashNotFound, type ClashClient } from './client.ts'

export const FIFTEEN_MINUTES_MS = 15 * 60 * 1000
export const ONE_HOUR_MS = 60 * 60 * 1000

const DEFAULT_REQUEST_BUDGET_MS = 3_000
const DEFAULT_ADMIN_BUDGET_MS = 5_000
const DEFAULT_BACKGROUND_BUDGET_MS = 30_000
const DEFAULT_FAILURE_COOLDOWN_MS = 60_000
const DEFAULT_REQUEST_CONCURRENCY = 4
const DEFAULT_BACKGROUND_CONCURRENCY = 5
const TAG_BACKOFF_STEPS_MS = [5 * 60 * 1000, 15 * 60 * 1000, 30 * 60 * 1000, 60 * 60 * 1000]
const MAX_STATE_ENTRIES = 2_000

export type RefreshPersonOptions = {
  budgetMs?: number
  cooldownMs?: number
  concurrency?: number
}

export type RefreshStaleOptions = {
  budgetMs?: number
  concurrency?: number
}

type TagRefreshResult = 'updated' | 'not_found' | 'failed' | 'timed_out'

const inFlightByPerson = new Map<string, Promise<number>>()
const personCooldownUntil = new Map<string, number>()
const tagBackoff = new Map<string, { failures: number; untilMs: number }>()

export function resetClashRefreshState(): void {
  inFlightByPerson.clear()
  personCooldownUntil.clear()
  tagBackoff.clear()
}

function pruneMap<V>(map: Map<string, V>, isExpired: (value: V) => boolean): void {
  for (const [key, value] of map) {
    if (isExpired(value)) map.delete(key)
  }
  while (map.size > MAX_STATE_ENTRIES) {
    const oldest = map.keys().next().value
    if (oldest === undefined) break
    map.delete(oldest)
  }
}

function pruneExpiredState(nowMs: number): void {
  pruneMap(personCooldownUntil, (untilMs) => untilMs <= nowMs)
  pruneMap(tagBackoff, (entry) => entry.untilMs <= nowMs)
}

function recordTagFailure(tag: string, nowMs: number): void {
  const prev = tagBackoff.get(tag)
  const failures = (prev?.failures ?? 0) + 1
  const delayMs =
    TAG_BACKOFF_STEPS_MS[Math.min(failures - 1, TAG_BACKOFF_STEPS_MS.length - 1)] ?? ONE_HOUR_MS
  tagBackoff.delete(tag)
  tagBackoff.set(tag, { failures, untilMs: nowMs + delayMs })
  pruneExpiredState(nowMs)
}

async function withDeadline<T>(
  work: Promise<T>,
  remainingMs: number,
): Promise<{ timedOut: false; value: T } | { timedOut: true }> {
  if (remainingMs <= 0) {
    work.catch(() => undefined)
    return { timedOut: true }
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  // Prevent unhandled rejections if the deadline wins before `work` settles.
  work.catch(() => undefined)

  try {
    return await Promise.race([
      work.then((value) => ({ timedOut: false as const, value })),
      new Promise<{ timedOut: true }>((resolve) => {
        timer = setTimeout(() => resolve({ timedOut: true }), remainingMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function refreshOneTag(
  pool: Pool,
  clash: ClashClient,
  homeClanTags: string[],
  tag: string,
  now: Date,
  deadlineMs: number,
): Promise<TagRefreshResult> {
  const remainingMs = deadlineMs - Date.now()
  if (remainingMs <= 0) {
    recordTagFailure(tag, now.getTime())
    return 'timed_out'
  }

  try {
    const outcome = await withDeadline(clash.getPlayer(tag), remainingMs)
    if (outcome.timedOut) {
      recordTagFailure(tag, now.getTime())
      return 'timed_out'
    }

    const player = outcome.value
    tagBackoff.delete(tag)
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
    return 'updated'
  } catch (error) {
    if (error instanceof ClashNotFound) {
      // Deleted/unknown tag (404): keep saved access fields untouched (S8), but
      // advance refreshed_at so permanently dead tags rotate to the back of the
      // queue instead of starving healthy accounts.
      tagBackoff.delete(tag)
      await pool
        .query('UPDATE clash_accounts SET refreshed_at = $2 WHERE tag = $1', [tag, now])
        .catch(() => undefined)
      return 'not_found'
    }

    // S8: when the game does not answer, the saved values stand and the tag
    // enters exponential backoff so repeated failures cannot starve the queue.
    recordTagFailure(tag, now.getTime())
    return 'failed'
  }
}

async function runBoundedBatch(
  tags: string[],
  concurrency: number,
  deadlineMs: number,
  worker: (tag: string) => Promise<TagRefreshResult>,
): Promise<{ updated: number; hadIssue: boolean }> {
  let cursor = 0
  let updated = 0
  let hadIssue = false

  const workerCount = Math.min(Math.max(1, concurrency), tags.length)
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < tags.length) {
      if (Date.now() >= deadlineMs) {
        hadIssue = true
        break
      }
      const tag = tags[cursor]
      cursor += 1
      const outcome = await worker(tag)
      if (outcome === 'updated') {
        updated += 1
      } else if (outcome === 'timed_out') {
        hadIssue = true
        break
      } else if (outcome === 'failed') {
        hadIssue = true
      }
    }
  })

  await Promise.all(workers)
  return { updated, hadIssue }
}

export async function refreshPersonClashAccounts(
  pool: Pool,
  clash: ClashClient | null,
  homeClanTags: string[],
  personId: string,
  now: Date,
  maxAgeMs = 0,
  options: RefreshPersonOptions = {},
): Promise<number> {
  if (!clash) return 0

  const nowMs = now.getTime()
  const concurrency = options.concurrency ?? DEFAULT_REQUEST_CONCURRENCY
  const budgetMs =
    options.budgetMs ?? (maxAgeMs > 0 ? DEFAULT_REQUEST_BUDGET_MS : DEFAULT_ADMIN_BUDGET_MS)
  const cooldownMs = options.cooldownMs ?? (maxAgeMs > 0 ? DEFAULT_FAILURE_COOLDOWN_MS : 0)

  pruneExpiredState(nowMs)

  if (cooldownMs > 0) {
    const cooldownUntil = personCooldownUntil.get(personId)
    if (cooldownUntil !== undefined && nowMs < cooldownUntil) return 0
  }

  const flightKey = `${personId}:${maxAgeMs > 0 ? 'stale' : 'all'}`
  const existing = inFlightByPerson.get(flightKey)
  if (existing) return existing

  const work = (async () => {
    const cutoff = maxAgeMs > 0 ? new Date(nowMs - maxAgeMs) : null
    const rows = await pool.query<{ tag: string }>(
      cutoff
        ? 'SELECT tag FROM clash_accounts WHERE person_id = $1 AND (refreshed_at IS NULL OR refreshed_at <= $2) ORDER BY proven_at LIMIT 25'
        : 'SELECT tag FROM clash_accounts WHERE person_id = $1 ORDER BY proven_at LIMIT 25',
      cutoff ? [personId, cutoff] : [personId],
    )

    if (rows.rows.length === 0) return 0

    const deadlineMs = Date.now() + budgetMs
    const { updated, hadIssue } = await runBoundedBatch(
      rows.rows.map((row) => row.tag),
      concurrency,
      deadlineMs,
      (tag) => refreshOneTag(pool, clash, homeClanTags, tag, now, deadlineMs),
    )

    if (hadIssue && cooldownMs > 0) {
      personCooldownUntil.delete(personId)
      personCooldownUntil.set(personId, nowMs + cooldownMs)
      pruneExpiredState(nowMs)
    } else if (!hadIssue) {
      personCooldownUntil.delete(personId)
    }

    return updated
  })()

  inFlightByPerson.set(flightKey, work)
  try {
    return await work
  } finally {
    if (inFlightByPerson.get(flightKey) === work) {
      inFlightByPerson.delete(flightKey)
    }
  }
}

export async function refreshStaleClashAccounts(
  pool: Pool,
  clash: ClashClient | null,
  homeClanTags: string[],
  now: Date,
  limit = 25,
  options: RefreshStaleOptions = {},
): Promise<number> {
  if (!clash) return 0

  const nowMs = now.getTime()
  const concurrency = options.concurrency ?? DEFAULT_BACKGROUND_CONCURRENCY
  const budgetMs = options.budgetMs ?? DEFAULT_BACKGROUND_BUDGET_MS

  pruneExpiredState(nowMs)

  const skippedTags: string[] = []
  for (const [tag, entry] of tagBackoff) {
    if (entry.untilMs > nowMs) skippedTags.push(tag)
  }

  const cutoff = new Date(nowMs - ONE_HOUR_MS)
  const rows =
    skippedTags.length > 0
      ? await pool.query<{ tag: string }>(
          `SELECT tag FROM clash_accounts
            WHERE (refreshed_at IS NULL OR refreshed_at <= $1)
              AND NOT (tag = ANY($3::text[]))
            ORDER BY refreshed_at ASC NULLS FIRST, tag ASC
            LIMIT $2`,
          [cutoff, limit, skippedTags],
        )
      : await pool.query<{ tag: string }>(
          `SELECT tag FROM clash_accounts
            WHERE refreshed_at IS NULL OR refreshed_at <= $1
            ORDER BY refreshed_at ASC NULLS FIRST, tag ASC
            LIMIT $2`,
          [cutoff, limit],
        )

  if (rows.rows.length === 0) return 0

  const deadlineMs = Date.now() + budgetMs
  const { updated } = await runBoundedBatch(
    rows.rows.map((row) => row.tag),
    concurrency,
    deadlineMs,
    (tag) => refreshOneTag(pool, clash, homeClanTags, tag, now, deadlineMs),
  )

  return updated
}
