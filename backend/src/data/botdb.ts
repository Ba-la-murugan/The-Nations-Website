import type { Pool } from 'pg'
import { HttpError } from '../http/errors.ts'
import type { BoardSnapshot } from '../notifications.ts'

// The ONLY module in the backend that names schema `bot` (AGENTS.md, S10).
// Every read and write checks `site_contract = '1'` first, and writes are
// refused unless BOT_WRITES is on.

export const SITE_CONTRACT = '1'

export const EDITABLE_TEXT_NAMES = ['help', 'cwl', 'cwlrules', 'clans', 'bonus', 'fwa'] as const
const EDITABLE_TEXT_SET = new Set<string>(EDITABLE_TEXT_NAMES)

const VALID_STATES = new Set(['open', 'full', 'started', 'finished', 'not_open', 'no_data'] as const)
export type BoardState = 'open' | 'full' | 'started' | 'finished' | 'not_open' | 'no_data'

export type BoardRow = {
  tag: string
  name: string
  league: string
  position: number
  state: BoardState
  spots: number
  filled: number
  month: string
  savedAt: string
  badgeUrl: string | null
}

export type BoardData = {
  rows: BoardRow[]
  checkedAt: string | null
}

export type BaseLink = {
  level: number
  url: string
}

export type BotCommandsPublic = {
  help: string | null
  commands: { name: string; reply: string }[]
}

export type BotAdminPayload = {
  writable: boolean
  texts: { name: string; saved: string | null; starting: string | null; changedAt: string | null }[]
  links: { level: number; saved: string | null; starting: string | null; changedAt: string | null }[]
  commands: { name: string; reply: string; audience: 'everyone' | 'admins'; changedAt: string | null }[]
}

const COMMAND_NAME_RE = /^[a-z0-9_]{1,32}$/
const TH_NAME_RE = /^th(\d+)$/
const RESERVED_TH_COMMAND_RE = /^(?:cwl)?th\d+$/i
const BOARD_TAG_RE = /^#[0289PYLQGRJCUV]{3,15}$/
const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}/
const MAX_CUSTOM_COMMANDS = 50
const COC_LINK_PREFIX = 'https://link.clashofclans.com/'
// eslint-disable-next-line no-control-regex
const NON_LINEBREAK_CONTROL_RE = /[\u0000-\u0009\u000b-\u001f\u007f]/
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_GLOBAL_RE = /[\u0000-\u001f\u007f]/g

function botUnavailable(): HttpError {
  return new HttpError(503, "The bot's data is not available right now.", 'bot-unavailable')
}

function parseBoardState(raw: unknown): BoardState | null {
  if (typeof raw !== 'string') return null
  const lower = raw.trim().toLowerCase()
  return VALID_STATES.has(lower as BoardState) ? (lower as BoardState) : null
}

function cleanBoardText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const cleaned = value.replace(CONTROL_CHARS_GLOBAL_RE, ' ').replace(/\s+/g, ' ').trim()
  return cleaned.length > 0 ? cleaned.slice(0, max) : null
}

function parseBadgeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 500) return null
  if (/\s/.test(raw) || CONTROL_CHARS_RE.test(raw)) return null
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null
    if (
      parsed.hostname !== 'api-assets.clashofclans.com' &&
      !parsed.hostname.endsWith('.clashofclans.com')
    ) {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

function parseBoardInt(value: unknown, min: number, max: number): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= min && value <= max ? value : null
  }
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    const parsed = Number(value.trim())
    return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : null
  }
  return null
}

function parseIsoTimestamp(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : null
  }
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!ISO_TIMESTAMP_RE.test(trimmed)) return null
  const parsed = new Date(trimmed)
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null
}

export function isValidClashLink(url: string): boolean {
  if (url.length === 0 || url.length > 300) return false
  if (/\s/.test(url) || CONTROL_CHARS_RE.test(url)) return false
  if (!url.startsWith(COC_LINK_PREFIX)) return false
  try {
    const parsed = new URL(url)
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'link.clashofclans.com' &&
      (parsed.pathname.length > 1 || parsed.search.length > 1)
    )
  } catch {
    return false
  }
}

function cleanBotText(raw: string): string {
  const normalised = raw.replace(/\r\n/g, '\n')
  if (normalised.trim().length === 0 || normalised.length > 2000) {
    throw new HttpError(400, 'Text must be between 1 and 2000 characters.')
  }
  if (normalised.includes('\r') || NON_LINEBREAK_CONTROL_RE.test(normalised)) {
    throw new HttpError(400, 'Text cannot contain control characters.')
  }
  return normalised
}

function assertWritable(writable: boolean): void {
  if (!writable) {
    throw new HttpError(403, 'Bot writing is turned off.', 'bot-writes-off')
  }
}

export async function assertContract(pool: Pool): Promise<void> {
  try {
    const result = await pool.query<{ value: string }>(
      "SELECT value FROM bot.settings WHERE name = 'site_contract'",
    )
    if (result.rows[0]?.value !== SITE_CONTRACT) {
      throw botUnavailable()
    }
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw botUnavailable()
  }
}

export async function readBoard(pool: Pool): Promise<BoardData> {
  await assertContract(pool)

  try {
    const [boardSettingRes, result] = await Promise.all([
      pool.query<{ value: unknown }>(
        "SELECT value FROM bot.settings WHERE name = 'board_checked_at'",
      ),
      pool.query<{
        tag: unknown
        name: unknown
        league: unknown
        filled: unknown
        spots: unknown
        state: unknown
        cwl_month: unknown
        sort_order: unknown
        checked_at: unknown
        badge_url: unknown
      }>(
        `SELECT tag, name, league, filled, spots, state, cwl_month, sort_order, checked_at, badge_url
         FROM bot.board
         ORDER BY sort_order ASC, name ASC`,
      ),
    ])

    let latestMs = 0
    const rows: BoardRow[] = []

    for (const row of result.rows) {
      const tag =
        typeof row.tag === 'string'
          ? row.tag.trim().toUpperCase().replace(/^#?/, '#')
          : ''
      const name = cleanBoardText(row.name, 40)
      const league = cleanBoardText(row.league, 40)
      const state = parseBoardState(row.state)
      const spots = parseBoardInt(row.spots, 0, 50)
      const filled = parseBoardInt(row.filled, 0, 50)
      const position =
        row.sort_order === null || row.sort_order === undefined
          ? 0
          : parseBoardInt(row.sort_order, 0, 10_000)
      const savedAt = parseIsoTimestamp(row.checked_at)

      if (
        !BOARD_TAG_RE.test(tag) ||
        !name ||
        !league ||
        !state ||
        spots === null ||
        filled === null ||
        position === null ||
        !savedAt
      ) {
        continue
      }

      const ms = new Date(savedAt).getTime()
      if (ms > latestMs) latestMs = ms

      rows.push({
        tag,
        name,
        league,
        position,
        state,
        spots,
        filled,
        month: cleanBoardText(row.cwl_month, 20) ?? '',
        savedAt,
        badgeUrl: parseBadgeUrl(row.badge_url),
      })
    }

    const settingCheckedAt = parseIsoTimestamp(boardSettingRes.rows[0]?.value)

    return {
      rows,
      checkedAt: settingCheckedAt ?? (latestMs > 0 ? new Date(latestMs).toISOString() : null),
    }
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw botUnavailable()
  }
}

export async function readBoardSnapshot(pool: Pool): Promise<BoardSnapshot | null> {
  try {
    const board = await readBoard(pool)
    if (!board.checkedAt) return null

    return {
      fetchedAt: new Date(board.checkedAt),
      rows: board.rows.map((row) => ({
        clanTag: row.tag,
        clanName: row.name,
        league: row.league,
        state: row.state,
        freeSpots: Math.max(0, row.spots - row.filled),
      })),
    }
  } catch {
    return null
  }
}

export async function readBases(pool: Pool): Promise<BaseLink[]> {
  await assertContract(pool)

  try {
    const [defaultsRes, savedRes] = await Promise.all([
      pool.query<{ name: string; value: string }>(
        "SELECT name, value FROM bot.text_defaults WHERE name ~ '^th[0-9]+$'",
      ),
      pool.query<{ name: string; value: string }>(
        "SELECT name, value FROM bot.texts WHERE name ~ '^th[0-9]+$'",
      ),
    ])

    const byLevel = new Map<number, string>()

    for (const row of defaultsRes.rows) {
      const match = TH_NAME_RE.exec(row.name)
      if (!match) continue
      const level = Number(match[1])
      if (level >= 8 && level <= 30 && isValidClashLink(row.value)) {
        byLevel.set(level, row.value)
      }
    }

    for (const row of savedRes.rows) {
      const match = TH_NAME_RE.exec(row.name)
      if (!match) continue
      const level = Number(match[1])
      if (level >= 8 && level <= 30 && isValidClashLink(row.value)) {
        byLevel.set(level, row.value)
      }
    }

    return [...byLevel.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([level, url]) => ({ level, url }))
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw botUnavailable()
  }
}

export async function readPublicCommands(pool: Pool): Promise<BotCommandsPublic> {
  await assertContract(pool)

  try {
    const [savedHelp, defaultHelp, commandsRes] = await Promise.all([
      pool.query<{ value: string }>("SELECT value FROM bot.texts WHERE name = 'help'"),
      pool.query<{ value: string }>("SELECT value FROM bot.text_defaults WHERE name = 'help'"),
      pool.query<{ name: string; value: string }>('SELECT name, value FROM bot.commands ORDER BY name ASC'),
    ])

    return {
      help: savedHelp.rows[0]?.value ?? defaultHelp.rows[0]?.value ?? null,
      commands: commandsRes.rows.map((row) => ({ name: row.name, reply: row.value })),
    }
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw botUnavailable()
  }
}

export async function readBotAdmin(pool: Pool, writable: boolean): Promise<BotAdminPayload> {
  await assertContract(pool)

  try {
    const [defaultsRes, savedRes, commandsRes] = await Promise.all([
      pool.query<{ name: string; value: string }>('SELECT name, value FROM bot.text_defaults'),
      pool.query<{ name: string; value: string; updated_at: Date | string }>(
        'SELECT name, value, updated_at FROM bot.texts',
      ),
      pool.query<{ name: string; value: string; updated_at: Date | string }>(
        'SELECT name, value, updated_at FROM bot.commands ORDER BY name ASC',
      ),
    ])

    const defaults = new Map(defaultsRes.rows.map((row) => [row.name, row.value]))
    const saved = new Map(
      savedRes.rows.map((row) => [
        row.name,
        { value: row.value, changedAt: new Date(row.updated_at).toISOString() },
      ]),
    )

    const texts = EDITABLE_TEXT_NAMES.map((name) => {
      const override = saved.get(name)
      return {
        name,
        saved: override?.value ?? null,
        starting: defaults.get(name) ?? null,
        changedAt: override?.changedAt ?? null,
      }
    })

    const levels = new Set<number>()
    for (const key of [...defaults.keys(), ...saved.keys()]) {
      const match = TH_NAME_RE.exec(key)
      if (!match) continue
      const level = Number(match[1])
      if (level >= 8 && level <= 30) levels.add(level)
    }

    const links = [...levels]
      .sort((a, b) => b - a)
      .map((level) => {
        const key = `th${level}`
        const override = saved.get(key)
        return {
          level,
          saved: override?.value ?? null,
          starting: defaults.get(key) ?? null,
          changedAt: override?.changedAt ?? null,
        }
      })

    const commands = commandsRes.rows.map((row) => ({
      name: row.name,
      reply: row.value,
      audience: 'everyone' as const,
      changedAt: new Date(row.updated_at).toISOString(),
    }))

    return { writable, texts, links, commands }
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw botUnavailable()
  }
}

export async function saveBotText(
  pool: Pool,
  writable: boolean,
  name: string,
  rawText: string,
  actorId: string,
): Promise<void> {
  assertWritable(writable)
  if (!EDITABLE_TEXT_SET.has(name)) {
    throw new HttpError(404, 'Not found.')
  }
  const value = cleanBotText(rawText)
  await assertContract(pool)

  try {
    await pool.query(
      `INSERT INTO bot.texts (name, value, updated_by, updated_by_actor, updated_at)
       VALUES ($1, $2, 0, $3, now())
       ON CONFLICT (name) DO UPDATE SET
         value = EXCLUDED.value,
         updated_by = 0,
         updated_by_actor = EXCLUDED.updated_by_actor,
         updated_at = now()`,
      [name, value, actorId],
    )
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw botUnavailable()
  }
}

export async function resetBotText(pool: Pool, writable: boolean, name: string): Promise<void> {
  assertWritable(writable)
  if (!EDITABLE_TEXT_SET.has(name)) {
    throw new HttpError(404, 'Not found.')
  }
  await assertContract(pool)

  try {
    await pool.query('DELETE FROM bot.texts WHERE name = $1', [name])
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw botUnavailable()
  }
}

export async function saveBotLink(
  pool: Pool,
  writable: boolean,
  level: number,
  url: string,
  actorId: string,
): Promise<void> {
  assertWritable(writable)
  if (!Number.isInteger(level) || level < 8 || level > 30) {
    throw new HttpError(400, 'Town Hall level must be between 8 and 30.')
  }
  const trimmed = url.trim()
  if (!isValidClashLink(trimmed)) {
    throw new HttpError(400, 'Link must be a full https://link.clashofclans.com/ address.')
  }
  await assertContract(pool)

  try {
    await pool.query(
      `INSERT INTO bot.texts (name, value, updated_by, updated_by_actor, updated_at)
       VALUES ($1, $2, 0, $3, now())
       ON CONFLICT (name) DO UPDATE SET
         value = EXCLUDED.value,
         updated_by = 0,
         updated_by_actor = EXCLUDED.updated_by_actor,
         updated_at = now()`,
      [`th${level}`, trimmed, actorId],
    )
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw botUnavailable()
  }
}

export async function resetBotLink(pool: Pool, writable: boolean, level: number): Promise<void> {
  assertWritable(writable)
  if (!Number.isInteger(level) || level < 8 || level > 30) {
    throw new HttpError(400, 'Town Hall level must be between 8 and 30.')
  }
  await assertContract(pool)

  try {
    await pool.query('DELETE FROM bot.texts WHERE name = $1', [`th${level}`])
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw botUnavailable()
  }
}

export async function createBotCommand(
  pool: Pool,
  writable: boolean,
  rawName: string,
  rawReply: string,
  actorId: string,
): Promise<void> {
  assertWritable(writable)
  const name = rawName.trim().toLowerCase()
  if (!COMMAND_NAME_RE.test(name)) {
    throw new HttpError(400, 'Command name must be 1 to 32 lowercase letters, numbers, or underscores.')
  }
  if (RESERVED_TH_COMMAND_RE.test(name)) {
    throw new HttpError(409, `Cannot use !${name}: Town Hall commands are reserved by the bot.`)
  }
  const value = cleanBotText(rawReply)
  await assertContract(pool)

  try {
    const builtIn = await pool.query<{ name: string; aliases?: string | null }>(
      'SELECT name, aliases FROM bot.command_names',
    )
    for (const row of builtIn.rows) {
      const builtInName = row.name.trim().toLowerCase()
      const aliases = (row.aliases ?? '')
        .split(/[\s,]+/)
        .map((alias) => alias.trim().replace(/^!/, '').toLowerCase())
        .filter((alias) => alias.length > 0)
      if (builtInName === name || aliases.includes(name)) {
        throw new HttpError(409, `Cannot use !${name}: that is already a built-in bot command.`)
      }
    }

    const existing = await pool.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM bot.commands',
    )
    if (Number(existing.rows[0]?.count ?? 0) >= MAX_CUSTOM_COMMANDS) {
      throw new HttpError(400, `You can have at most ${MAX_CUSTOM_COMMANDS} custom commands.`)
    }

    await pool.query(
      `INSERT INTO bot.commands (name, value, updated_by, updated_at)
       VALUES ($1, $2, $3, now())`,
      [name, value, actorId],
    )
  } catch (error) {
    if (error instanceof HttpError) throw error
    if ((error as { code?: string }).code === '23505') {
      throw new HttpError(409, `Command !${name} already exists.`)
    }
    throw botUnavailable()
  }
}

export async function updateBotCommand(
  pool: Pool,
  writable: boolean,
  rawName: string,
  rawReply: string,
  actorId: string,
): Promise<void> {
  assertWritable(writable)
  const name = rawName.trim().toLowerCase()
  if (!COMMAND_NAME_RE.test(name)) {
    throw new HttpError(404, 'Not found.')
  }
  const value = cleanBotText(rawReply)
  await assertContract(pool)

  try {
    const result = await pool.query(
      `UPDATE bot.commands
       SET value = $2, updated_by = $3, updated_at = now()
       WHERE name = $1`,
      [name, value, actorId],
    )
    if (result.rowCount === 0) {
      throw new HttpError(404, 'Not found.')
    }
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw botUnavailable()
  }
}

export async function deleteBotCommand(pool: Pool, writable: boolean, rawName: string): Promise<void> {
  assertWritable(writable)
  const name = rawName.trim().toLowerCase()
  if (!COMMAND_NAME_RE.test(name)) {
    throw new HttpError(404, 'Not found.')
  }
  await assertContract(pool)

  try {
    const result = await pool.query('DELETE FROM bot.commands WHERE name = $1', [name])
    if (result.rowCount === 0) {
      throw new HttpError(404, 'Not found.')
    }
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw botUnavailable()
  }
}
