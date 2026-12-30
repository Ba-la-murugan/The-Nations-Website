// The game's data through the RoyaleAPI proxy (S3, C3, R40). Calls stop after
// 10 seconds, and every answer passes a strict shape: a wrong field makes the
// answer unusable rather than half-trusted.

export type ClanInfo = {
  tag: string
  name: string
  members: number
  warLeague: string | null
  badgeUrl: string | null
  description: string | null
  leader: string | null
  coLeaders: string[]
}

export type WarState = 'preparation' | 'inWar' | 'warEnded' | 'notInWar'

export type WarInfo = {
  state: WarState
  endTime: string | null
}

export type PlayerInfo = {
  tag: string
  name: string
  townHall: number
  clanTag: string | null
  clanName: string | null
  clanBadgeUrl?: string | null
  leagueName?: string | null
  leagueIconUrl?: string | null
  role: string | null
}

export type ClanMember = { tag: string; name: string; role: string }
export type ClanMembers = { name: string; members: ClanMember[] }

export type WarLogEntry = {
  endedAt: string
  opponentName: string
  opponentTag: string
  size: number
  result: 'win' | 'loss' | 'tie'
  stars: number
  opponentStars: number
  destruction: number
  opponentDestruction: number
}

export type ClashClient = {
  getClan(tag: string): Promise<ClanInfo>
  getClanMembers(tag: string): Promise<ClanMembers>
  getCurrentWar(tag: string): Promise<WarInfo>
  getWarLog(tag: string): Promise<WarLogEntry[]>
  getPlayer(tag: string): Promise<PlayerInfo>
  verifyPlayerToken(tag: string, token: string): Promise<boolean>
}

export class ClashUnavailable extends Error {
  constructor(message = 'The game did not answer.') {
    super(message)
    this.name = 'ClashUnavailable'
  }
}

export class ClashNotFound extends ClashUnavailable {
  constructor(message = 'The game does not know that tag.') {
    super(message)
    this.name = 'ClashNotFound'
  }
}

export class ClashPrivate extends ClashUnavailable {
  constructor(message = 'That war log is private.') {
    super(message)
    this.name = 'ClashPrivate'
  }
}

const TAG = /^#[0289PYLQGRJCUV]{3,15}$/
const WAR_STATES: WarState[] = ['preparation', 'inWar', 'warEnded', 'notInWar']

export const CLASH_BASE = 'https://cocproxy.royaleapi.dev/v1'

type FetchLike = typeof fetch

export type ClashOptions = {
  apiKey: string
  baseUrl?: string
  fetchImpl?: FetchLike
  timeoutMs?: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clean(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  // eslint-disable-next-line no-control-regex
  const result = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return result.length > 0 ? result.slice(0, max) : null
}

function numberIn(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null
}

function safeBadgeUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.hostname !== 'api-assets.clashofclans.com') return null
    return url.toString()
  } catch {
    return null
  }
}

export function parseClan(value: unknown): ClanInfo | null {
  if (!isRecord(value)) return null

  const tag = typeof value.tag === 'string' ? value.tag.toUpperCase().replace(/^#?/, '#') : ''
  const name = clean(value.name, 40)
  const members = numberIn(value.members, 0, 50)
  const warLeague = isRecord(value.warLeague) ? clean(value.warLeague.name, 40) : null
  const badgeUrls = isRecord(value.badgeUrls) ? value.badgeUrls : null
  const badgeUrl = badgeUrls
    ? safeBadgeUrl(badgeUrls.medium) ?? safeBadgeUrl(badgeUrls.large) ?? safeBadgeUrl(badgeUrls.small)
    : null
  const description = clean(value.description, 400)

  let leader: string | null = null
  const coLeaders: string[] = []

  if (Array.isArray(value.memberList)) {
    for (const entry of value.memberList) {
      if (!isRecord(entry)) continue
      const memberName = clean(entry.name, 40)
      if (!memberName) continue
      if (entry.role === 'leader' && !leader) {
        leader = memberName
      } else if (entry.role === 'coLeader' && coLeaders.length < 50) {
        coLeaders.push(memberName)
      }
    }
  }

  if (!TAG.test(tag) || !name || members === null) return null

  return { tag, name, members, warLeague, badgeUrl, description, leader, coLeaders }
}

export function parseWar(value: unknown): WarInfo | null {
  if (!isRecord(value)) return null
  const state = typeof value.state === 'string' ? value.state : ''
  if (!WAR_STATES.includes(state as WarState)) return null

  const endTime = typeof value.endTime === 'string' && value.endTime.length > 0 ? value.endTime : null
  return { state: state as WarState, endTime }
}

export function parseClanMembers(value: unknown): ClanMembers | null {
  if (!isRecord(value) || typeof value.name !== 'string' || !Array.isArray(value.memberList)) return null

  const name = clean(value.name, 40)
  if (!name) return null

  const members: ClanMember[] = []

  for (const entry of value.memberList) {
    if (!isRecord(entry)) continue

    const tag = typeof entry.tag === 'string' ? entry.tag.toUpperCase().replace(/^#?/, '#') : ''
    const memberName = clean(entry.name, 40)

    if (!TAG.test(tag) || !memberName) continue
    members.push({
      tag,
      name: memberName,
      role: typeof entry.role === 'string' ? entry.role.slice(0, 20) : 'member',
    })
  }

  return { name, members: members.slice(0, 50) }
}

export function parsePlayer(value: unknown): PlayerInfo | null {
  if (!isRecord(value)) return null

  const tag = typeof value.tag === 'string' ? value.tag.toUpperCase().replace(/^#?/, '#') : ''
  const name = clean(value.name, 40)
  const townHall = numberIn(value.townHallLevel, 1, 100)
  const clanBadgeUrls = isRecord(value.clan) && isRecord(value.clan.badgeUrls) ? value.clan.badgeUrls : null
  const clan = isRecord(value.clan)
    ? {
        tag: typeof value.clan.tag === 'string' ? value.clan.tag.toUpperCase().replace(/^#?/, '#') : null,
        name: clean(value.clan.name, 40),
        badgeUrl: clanBadgeUrls
          ? safeBadgeUrl(clanBadgeUrls.small) ?? safeBadgeUrl(clanBadgeUrls.medium) ?? safeBadgeUrl(clanBadgeUrls.large)
          : null,
      }
    : null

  const leagueTier = isRecord(value.leagueTier) ? value.leagueTier : null
  const league = isRecord(value.league) ? value.league : null
  const leagueSource = leagueTier ?? league
  const leagueIcons = leagueSource && isRecord(leagueSource.iconUrls) ? leagueSource.iconUrls : null
  const leagueName = leagueSource ? clean(leagueSource.name, 40) : null
  const leagueIconUrl = leagueIcons
    ? safeBadgeUrl(leagueIcons.small) ?? safeBadgeUrl(leagueIcons.tiny) ?? safeBadgeUrl(leagueIcons.medium) ?? safeBadgeUrl(leagueIcons.large)
    : null

  if (!TAG.test(tag) || !name || townHall === null) return null

  return {
    tag,
    name,
    townHall,
    clanTag: clan?.tag && TAG.test(clan.tag) ? clan.tag : null,
    clanName: clan?.name ?? null,
    clanBadgeUrl: clan?.badgeUrl ?? null,
    leagueName,
    leagueIconUrl,
    role: typeof value.role === 'string' ? value.role.slice(0, 20) : null,
  }
}

export function parseWarLog(value: unknown): WarLogEntry[] {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw new ClashUnavailable('The game sent a war log the site could not read.')
  }

  const rows: WarLogEntry[] = []

  for (const item of value.items) {
    if (!isRecord(item) || !isRecord(item.opponent) || !isRecord(item.team)) continue

    const endedAt = typeof item.endTime === 'string' ? item.endTime : null
    const opponentTag =
      typeof item.opponent.tag === 'string' ? item.opponent.tag.toUpperCase().replace(/^#?/, '#') : ''
    const opponentName = clean(item.opponent.name, 40)
    const size = numberIn(item.teamSize, 1, 50)
    const result = item.result === 'win' || item.result === 'lose' ? item.result : item.result === 'tie' ? 'tie' : null
    const stars = numberIn(item.team.stars, 0, 150)
    const opponentStars = numberIn(item.opponent.stars, 0, 150)
    const destruction =
      typeof item.team.destructionPercentage === 'number' ? item.team.destructionPercentage : null
    const opponentDestruction =
      typeof item.opponent.destructionPercentage === 'number' ? item.opponent.destructionPercentage : null

    if (
      !endedAt ||
      !TAG.test(opponentTag) ||
      !opponentName ||
      size === null ||
      !result ||
      stars === null ||
      opponentStars === null ||
      destruction === null ||
      opponentDestruction === null
    ) {
      continue
    }

    rows.push({
      endedAt,
      opponentName,
      opponentTag,
      size,
      result: result === 'lose' ? 'loss' : result,
      stars,
      opponentStars,
      destruction: Math.max(0, Math.min(100, destruction)),
      opponentDestruction: Math.max(0, Math.min(100, opponentDestruction)),
    })
  }

  return rows
}

export function createClashClient(options: ClashOptions): ClashClient {
  const baseUrl = options.baseUrl ?? CLASH_BASE
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? 10_000
  const maxResponseBytes = 1024 * 1024

  async function readBoundedJson(response: Response): Promise<unknown> {
    if (!response.body) {
      return (await response.json()) as unknown
    }

    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let total = 0

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          total += value.byteLength
          if (total > maxResponseBytes) {
            await reader.cancel().catch(() => undefined)
            throw new ClashUnavailable('The game sent an oversized answer.')
          }
          chunks.push(value)
        }
      }
    } finally {
      reader.releaseLock()
    }

    return JSON.parse(Buffer.concat(chunks, total).toString('utf8')) as unknown
  }

  async function withTimeout<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    try {
      return await work(controller.signal)
    } catch (error) {
      if (error instanceof ClashUnavailable) throw error
      throw new ClashUnavailable('The game did not answer in time.')
    } finally {
      clearTimeout(timer)
    }
  }

  async function request(
    path: string,
    signal: AbortSignal,
    init: RequestInit = {},
  ): Promise<Response> {
    return fetchImpl(`${baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
      redirect: 'error',
      signal,
    })
  }

  async function json(path: string): Promise<unknown> {
    return withTimeout(async (signal) => {
      const response = await request(path, signal)

      if (!response.ok) {
        // 404 is a real answer (an unknown tag); the caller treats it as no data.
        if (response.status === 404) throw new ClashNotFound('The game does not know that tag.')
        // 403 indicates access denied in the game API (for example, a private war log).
        if (response.status === 403) throw new ClashPrivate('That clan data is private.')
        throw new ClashUnavailable('The game answered with a problem.')
      }

      try {
        return await readBoundedJson(response)
      } catch (error) {
        if (error instanceof ClashUnavailable) throw error
        throw new ClashUnavailable('The game sent an answer the site could not read.')
      }
    })
  }

  return {
    async getClan(tag) {
      const cleanTag = tag.toUpperCase().replace(/^#?/, '#')
      if (!TAG.test(cleanTag)) throw new ClashUnavailable('That is not a clan tag.')

      const clan = parseClan(await json(`/clans/${encodeURIComponent(cleanTag)}`))
      if (!clan) throw new ClashUnavailable('The game sent a clan the site could not read.')
      return clan
    },

    async getClanMembers(tag) {
      const cleanTag = tag.toUpperCase().replace(/^#?/, '#')
      if (!TAG.test(cleanTag)) throw new ClashUnavailable('That is not a clan tag.')

      const members = parseClanMembers(await json(`/clans/${encodeURIComponent(cleanTag)}`))
      if (!members) throw new ClashUnavailable('The game sent a member list the site could not read.')
      return members
    },

    async getCurrentWar(tag) {      const cleanTag = tag.toUpperCase().replace(/^#?/, '#')
      if (!TAG.test(cleanTag)) throw new ClashUnavailable('That is not a clan tag.')

      const war = parseWar(await json(`/clans/${encodeURIComponent(cleanTag)}/currentwar`))
      if (!war) throw new ClashUnavailable('The game sent a war the site could not read.')
      return war
    },

    async getWarLog(tag) {
      const cleanTag = tag.toUpperCase().replace(/^#?/, '#')
      if (!TAG.test(cleanTag)) throw new ClashUnavailable('That is not a clan tag.')

      const log = parseWarLog(await json(`/clans/${encodeURIComponent(cleanTag)}/warlog`))
      // Entries that are not regular wars (league wars) carry a different shape
      // and are left out by the strict parser.
      return log.slice(0, 10)
    },

    async getPlayer(tag) {
      const cleanTag = tag.toUpperCase().replace(/^#?/, '#')
      if (!TAG.test(cleanTag)) throw new ClashUnavailable('That is not a player tag.')

      const player = parsePlayer(await json(`/players/${encodeURIComponent(cleanTag)}`))
      if (!player) throw new ClashUnavailable('The game sent a player the site could not read.')
      return player
    },

    async verifyPlayerToken(tag, token) {
      const cleanTag = tag.toUpperCase().replace(/^#?/, '#')
      if (!TAG.test(cleanTag) || token.length === 0 || token.length > 200) return false

      return withTimeout(async (signal) => {
        const response = await request(`/players/${encodeURIComponent(cleanTag)}/verifytoken`, signal, {
          method: 'POST',
          body: JSON.stringify({ token }),
        })

        if (response.status === 404) return false
        if (!response.ok) {
          throw new ClashUnavailable('The game answered with a problem.')
        }

        const payload = await readBoundedJson(response).catch(() => null)
        return isRecord(payload) && payload.status === 'ok'
      })
    },
  }
}
