import type { Pool } from 'pg'
import type { ClashClient, ClanInfo, WarInfo, WarState } from './client.ts'
import { readCache, writeCache, isFresh } from '../data/cache.ts'

const FIVE_MINUTES = 5 * 60 * 1000
const ONE_HOUR = 60 * 60 * 1000

export type ClanView = {
  tag: string
  name: string
  members: number
  warState: WarState
  warStateLabel: string
  warEndTime: string | null
  badgeUrl: string | null
  description: string | null
  leader: string | null
  coLeaders: string[]
  fetchedAt: string | null
}

export type HomeData = {
  clans: ClanView[]
  fetchedAt: string | null
  live: boolean
}

const WAR_LABELS: Record<WarState, string> = {
  preparation: 'Prep day',
  inWar: 'Battle day',
  warEnded: 'War ended',
  notInWar: 'Not in war',
}

export function warLabel(state: WarState): string {
  return WAR_LABELS[state]
}

type FetchOutcome<T> = { value: T; fetchedAt: Date; fresh: boolean } | null

const inFlight = new Map<string, Promise<FetchOutcome<unknown>>>()

async function cachedOrFetch<T>(
  pool: Pool,
  key: string,
  maxAgeMs: number,
  fetchValue: () => Promise<T>,
  now: Date,
): Promise<FetchOutcome<T>> {
  let cached: { value: T; fetchedAt: Date } | null = null

  try {
    cached = await readCache<T>(pool, key)
  } catch {
    cached = null
  }

  if (cached && isFresh(cached.fetchedAt, maxAgeMs, now)) {
    return { value: cached.value, fetchedAt: cached.fetchedAt, fresh: true }
  }

  const existing = inFlight.get(key)
  if (existing) {
    return (await existing) as FetchOutcome<T>
  }

  const run = (async (): Promise<FetchOutcome<T>> => {
    try {
      const value = await fetchValue()
      const fetchedAt = now

      try {
        await writeCache(pool, key, value)
      } catch {
        // A cache write failure must not lose the answer we already have.
      }

      return { value, fetchedAt, fresh: true }
    } catch {
      // The game did not answer: the saved value stands, with its own time (S3).
      return cached ? { value: cached.value, fetchedAt: cached.fetchedAt, fresh: false } : null
    } finally {
      inFlight.delete(key)
    }
  })()

  inFlight.set(key, run as Promise<FetchOutcome<unknown>>)
  return run
}

export async function homeClanData(
  pool: Pool,
  client: ClashClient | null,
  tags: string[],
  now: Date = new Date(),
): Promise<HomeData> {
  const results = await Promise.all(
    tags.map(async (tag): Promise<{ view: ClanView; fresh: boolean } | null> => {
      const clan = client
        ? await cachedOrFetch<ClanInfo>(
            pool,
            `clan:v3:${tag}`,
            ONE_HOUR,
            () => client.getClan(tag),
            now,
          )
        : null

      const war = client
        ? await cachedOrFetch<WarInfo>(
            pool,
            `war:${tag}`,
            FIVE_MINUTES,
            () => client.getCurrentWar(tag),
            now,
          )
        : null

      if (!clan) {
        // No key, or the game has never answered for this clan. The public list
        // still names the clan from the setting, with no invented numbers.
        return null
      }

      return {
        fresh: clan.fresh,
        view: {
          tag,
          name: clan.value.name,
          members: clan.value.members,
          warState: war?.value.state ?? 'notInWar',
          warStateLabel: warLabel(war?.value.state ?? 'notInWar'),
          warEndTime: war?.value.endTime ?? null,
          badgeUrl: clan.value.badgeUrl ?? null,
          description: clan.value.description ?? null,
          leader: clan.value.leader ?? null,
          coLeaders: Array.isArray(clan.value.coLeaders) ? clan.value.coLeaders : [],
          fetchedAt: clan.fetchedAt.toISOString(),
        },
      }
    }),
  )

  const entries = results.filter(
    (entry): entry is { view: ClanView; fresh: boolean } => entry !== null,
  )
  const clans = entries.map((entry) => entry.view)
  const newest = clans.reduce<string | null>((latest, clan) => {
    if (!clan.fetchedAt) return latest
    return !latest || clan.fetchedAt > latest ? clan.fetchedAt : latest
  }, null)
  const live = entries.length > 0 && entries.every((entry) => entry.fresh)

  return { clans, fetchedAt: newest, live }
}
