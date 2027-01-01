import { describe, expect, it } from 'vitest'
import { Pool } from 'pg'
import {
  assertContract,
  createBotCommand,
  deleteBotCommand,
  isValidClashLink,
  readBases,
  readBoard,
  readBoardSnapshot,
  readBotAdmin,
  readPublicCommands,
  resetBotText,
  saveBotLink,
  saveBotText,
  updateBotCommand,
} from '../src/data/botdb.ts'

type QueryHandler = (sql: string, params?: unknown[]) => { rows: unknown[]; rowCount?: number }

function fakePool(handler: QueryHandler): Pool {
  return {
    query: async (sql: string, params?: unknown[]) => handler(sql, params),
  } as unknown as Pool
}

describe('botdb', () => {
  it('checks site_contract = 1 and throws 503 otherwise', async () => {
    const okPool = fakePool(() => ({ rows: [{ value: '1' }] }))
    await expect(assertContract(okPool)).resolves.toBeUndefined()

    const wrongVersion = fakePool(() => ({ rows: [{ value: '2' }] }))
    await expect(assertContract(wrongVersion)).rejects.toMatchObject({ status: 503 })

    const missing = fakePool(() => ({ rows: [] }))
    await expect(assertContract(missing)).rejects.toMatchObject({ status: 503 })

    const broken = fakePool(() => {
      throw new Error('permission denied')
    })
    await expect(assertContract(broken)).rejects.toMatchObject({ status: 503 })
  })

  it('reads board rows, prefers board_checked_at from bot.settings, and skips invalid rows safely', async () => {
    const rowChecked = new Date('2026-12-09T00:00:00.000Z')
    const settingChecked = '2026-12-09T01:30:00.000Z'
    let boardCheckedSetting: string | null = settingChecked

    const pool = fakePool((sql) => {
      if (sql.includes("name = 'site_contract'")) return { rows: [{ value: '1' }] }
      if (sql.includes("name = 'board_checked_at'")) {
        return { rows: boardCheckedSetting === null ? [] : [{ value: boardCheckedSetting }] }
      }
      if (sql.includes('bot.board')) {
        return {
          rows: [
            {
              tag: '#2PP8Q9V0',
              name: 'Nations\u0007 M1  ',
              league: 'Master 1',
              filled: 26,
              spots: 30,
              state: 'open',
              cwl_month: '2026-12',
              sort_order: 1,
              checked_at: rowChecked,
              badge_url: 'https://api-assets.clashofclans.com/badges/70/nations-m1.png',
            },
            // Invalid rows that must be skipped without crashing or passing nulls.
            {
              tag: '#INVALID1',
              name: 'Bad tag',
              league: 'Master 1',
              filled: 10,
              spots: 30,
              state: 'open',
              cwl_month: '2026-12',
              sort_order: 2,
              checked_at: rowChecked,
            },
            {
              tag: '#2PP8Q9V2',
              name: null,
              league: 'Master 1',
              filled: 10,
              spots: 30,
              state: 'open',
              cwl_month: '2026-12',
              sort_order: 3,
              checked_at: rowChecked,
            },
            {
              tag: '#2PP8Q9V8',
              name: 'Bad state',
              league: 'Master 1',
              filled: 10,
              spots: 30,
              state: 'bogus',
              cwl_month: '2026-12',
              sort_order: 4,
              checked_at: rowChecked,
            },
            {
              tag: '#2PP8Q9V9',
              name: 'Bad spots',
              league: 'Master 1',
              filled: null,
              spots: 99,
              state: 'open',
              cwl_month: '2026-12',
              sort_order: 5,
              checked_at: rowChecked,
            },
            {
              tag: '#2PP8Q9VP',
              name: 'Bad timestamp',
              league: 'Master 1',
              filled: 5,
              spots: 30,
              state: 'open',
              cwl_month: '2026-12',
              sort_order: 6,
              checked_at: null,
            },
          ],
        }
      }
      return { rows: [] }
    })

    const board = await readBoard(pool)
    expect(board.checkedAt).toBe(settingChecked)
    expect(board.rows).toHaveLength(1)
    expect(board.rows[0]).toMatchObject({
      tag: '#2PP8Q9V0',
      name: 'Nations M1',
      league: 'Master 1',
      state: 'open',
      spots: 30,
      filled: 26,
      position: 1,
      badgeUrl: 'https://api-assets.clashofclans.com/badges/70/nations-m1.png',
    })

    // When board_checked_at is absent, fall back to max valid row checked_at.
    boardCheckedSetting = null
    const fallbackBoard = await readBoard(pool)
    expect(fallbackBoard.checkedAt).toBe('2026-12-09T00:00:00.000Z')

    // Invalid board_checked_at setting values also fall back safely.
    boardCheckedSetting = '1'
    const invalidSettingBoard = await readBoard(pool)
    expect(invalidSettingBoard.checkedAt).toBe('2026-12-09T00:00:00.000Z')

    const snapshot = await readBoardSnapshot(pool)
    expect(snapshot?.rows[0]).toMatchObject({
      clanTag: '#2PP8Q9V0',
      clanName: 'Nations M1',
      freeSpots: 4,
    })

    const broken = fakePool(() => {
      throw new Error('db down')
    })
    await expect(readBoardSnapshot(broken)).resolves.toBeNull()
  })

  it('merges base links, drops non-Clash URLs, and sorts highest TH first', async () => {
    const pool = fakePool((sql) => {
      if (sql.includes('bot.settings')) return { rows: [{ value: '1' }] }
      if (sql.includes('bot.text_defaults')) {
        return {
          rows: [
            { name: 'th16', value: 'https://link.clashofclans.com/en?action=OpenLayout&id=TH16' },
            { name: 'th18', value: 'https://link.clashofclans.com/en?action=OpenLayout&id=TH18_old' },
            { name: 'th15', value: 'https://evil.test/phish' },
          ],
        }
      }
      if (sql.includes('bot.texts')) {
        return {
          rows: [
            { name: 'th18', value: 'https://link.clashofclans.com/en?action=OpenLayout&id=TH18_new' },
          ],
        }
      }
      return { rows: [] }
    })

    const links = await readBases(pool)
    expect(links).toEqual([
      { level: 18, url: 'https://link.clashofclans.com/en?action=OpenLayout&id=TH18_new' },
      { level: 16, url: 'https://link.clashofclans.com/en?action=OpenLayout&id=TH16' },
    ])
  })

  it('reads public commands and admin payload', async () => {
    const now = new Date('2026-12-09T00:00:00.000Z')
    const pool = fakePool((sql) => {
      if (sql.includes('bot.settings')) return { rows: [{ value: '1' }] }
      if (sql.includes('bot.text_defaults')) {
        return {
          rows: [
            { name: 'help', value: 'Default help' },
            { name: 'th18', value: 'https://link.clashofclans.com/en?action=OpenLayout&id=TH18' },
          ],
        }
      }
      if (sql.includes('bot.texts')) {
        return {
          rows: [{ name: 'help', value: 'Custom help', updated_at: now }],
        }
      }
      if (sql.includes('bot.commands')) {
        return {
          rows: [{ name: 'rules', value: 'Be kind.', updated_at: now }],
        }
      }
      return { rows: [] }
    })

    const pub = await readPublicCommands(pool)
    expect(pub.help).toBe('Custom help')
    expect(pub.commands).toEqual([{ name: 'rules', reply: 'Be kind.' }])

    const admin = await readBotAdmin(pool, true)
    expect(admin.writable).toBe(true)
    expect(admin.texts.find((t) => t.name === 'help')?.saved).toBe('Custom help')
    expect(admin.links).toHaveLength(1)
    expect(admin.commands[0]?.name).toBe('rules')
  })

  it('refuses writes when BOT_WRITES is off and validates inputs when on', async () => {
    const okPool = fakePool((sql) => {
      if (sql.includes('bot.settings')) return { rows: [{ value: '1' }] }
      if (sql.includes('bot.command_names')) return { rows: [{ name: 'cwlclans' }] }
      return { rows: [], rowCount: 0 }
    })

    await expect(saveBotText(okPool, false, 'help', 'Hi', 'actor-1')).rejects.toMatchObject({ status: 403 })
    await expect(resetBotText(okPool, false, 'help')).rejects.toMatchObject({ status: 403 })
    await expect(saveBotLink(okPool, false, 18, 'https://link.clashofclans.com/a', 'actor-1')).rejects.toMatchObject({ status: 403 })
    await expect(createBotCommand(okPool, false, 'rules', 'Be kind', 'actor-1')).rejects.toMatchObject({ status: 403 })

    await expect(saveBotText(okPool, true, 'unknown', 'Hi', 'actor-1')).rejects.toMatchObject({ status: 404 })
    await expect(saveBotText(okPool, true, 'help', 'Bad\u0007bell', 'actor-1')).rejects.toMatchObject({ status: 400 })
    await expect(saveBotLink(okPool, true, 18, 'https://evil.test/x', 'actor-1')).rejects.toMatchObject({ status: 400 })
    await expect(createBotCommand(okPool, true, 'BAD NAME!', 'Hi', 'actor-1')).rejects.toMatchObject({ status: 400 })
    await expect(createBotCommand(okPool, true, 'cwlclans', 'Hi', 'actor-1')).rejects.toMatchObject({ status: 409 })
    await expect(updateBotCommand(okPool, true, 'missing', 'Hi', 'actor-1')).rejects.toMatchObject({ status: 404 })
    await expect(deleteBotCommand(okPool, true, 'missing')).rejects.toMatchObject({ status: 404 })

    expect(isValidClashLink('https://link.clashofclans.com/en?action=OpenLayout&id=1')).toBe(true)
    expect(isValidClashLink('javascript:alert(1)')).toBe(false)
  })

  it('refuses built-in aliases, reserved TH names, and creating more than 50 custom commands', async () => {
    let commandCount = 49
    const inserted: string[] = []
    const pool = fakePool((sql, params) => {
      if (sql.includes('bot.settings')) return { rows: [{ value: '1' }] }
      if (sql.includes('bot.command_names')) {
        return {
          rows: [
            { name: 'cwlclans', aliases: 'cwlboard, !board' },
            { name: 'help', aliases: '' },
          ],
        }
      }
      if (sql.includes('SELECT count(*)')) {
        return { rows: [{ count: String(commandCount) }] }
      }
      if (sql.includes('INSERT INTO bot.commands')) {
        inserted.push(String(params?.[0]))
        commandCount += 1
        return { rows: [], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    })

    // Built-in aliases (both comma-separated and leading-bang) are refused.
    await expect(createBotCommand(pool, true, 'cwlboard', 'Custom reply', 'actor-1')).rejects.toMatchObject({
      status: 409,
    })
    await expect(createBotCommand(pool, true, 'board', 'Custom reply', 'actor-1')).rejects.toMatchObject({
      status: 409,
    })

    // Reserved Town Hall command names are refused regardless of case.
    await expect(createBotCommand(pool, true, 'th18', 'Custom reply', 'actor-1')).rejects.toMatchObject({
      status: 409,
    })
    await expect(createBotCommand(pool, true, 'CWLTH17', 'Custom reply', 'actor-1')).rejects.toMatchObject({
      status: 409,
    })

    // 50th custom command (count = 49) succeeds; 51st (count = 50) is refused.
    await expect(createBotCommand(pool, true, 'custom50', 'Fifty is ok', 'actor-1')).resolves.toBeUndefined()
    expect(inserted).toEqual(['custom50'])
    await expect(createBotCommand(pool, true, 'custom51', 'Too many', 'actor-1')).rejects.toMatchObject({
      status: 400,
    })
  })

  it('enforces least-privilege Postgres grants for nations_site on schema bot when provisioned', async () => {
    const databaseUrl = process.env.DATABASE_URL
    if (!databaseUrl || !process.env.TEST_DATABASE_URL) return

    const parsed = new URL(databaseUrl)
    if (parsed.username !== 'nations_site' || parsed.pathname !== '/nations') return

    const livePool = new Pool({ connectionString: databaseUrl, max: 1 })
    try {
      const schemaCheck = await livePool.query<{ has_bot: boolean }>(
        "SELECT EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'bot') AS has_bot",
      )
      if (!schemaCheck.rows[0]?.has_bot) return

      // Schema-level grants: USAGE allowed, CREATE denied.
      const schemaPriv = await livePool.query<{ can_usage: boolean; can_create: boolean }>(
        `SELECT has_schema_privilege('nations_site', 'bot', 'USAGE') AS can_usage,
                has_schema_privilege('nations_site', 'bot', 'CREATE') AS can_create`,
      )
      expect(schemaPriv.rows[0]).toEqual({ can_usage: true, can_create: false })

      // Read-only tables allow SELECT and deny INSERT/UPDATE/DELETE.
      for (const table of ['bot.settings', 'bot.board', 'bot.text_defaults', 'bot.command_names']) {
        const priv = await livePool.query<{
          sel: boolean
          ins: boolean
          upd: boolean
          del: boolean
        }>(
          `SELECT has_table_privilege('nations_site', $1, 'SELECT') AS sel,
                  has_table_privilege('nations_site', $1, 'INSERT') AS ins,
                  has_table_privilege('nations_site', $1, 'UPDATE') AS upd,
                  has_table_privilege('nations_site', $1, 'DELETE') AS del`,
          [table],
        )
        expect(priv.rows[0]).toEqual({ sel: true, ins: false, upd: false, del: false })
      }

      // Writable tables allow SELECT/INSERT/UPDATE/DELETE.
      for (const table of ['bot.texts', 'bot.commands']) {
        const priv = await livePool.query<{
          sel: boolean
          ins: boolean
          upd: boolean
          del: boolean
        }>(
          `SELECT has_table_privilege('nations_site', $1, 'SELECT') AS sel,
                  has_table_privilege('nations_site', $1, 'INSERT') AS ins,
                  has_table_privilege('nations_site', $1, 'UPDATE') AS upd,
                  has_table_privilege('nations_site', $1, 'DELETE') AS del`,
          [table],
        )
        expect(priv.rows[0]).toEqual({ sel: true, ins: true, upd: true, del: true })
      }

      // Runtime enforcement: forbidden writes raise 42501; allowed writes succeed and roll back.
      const client = await livePool.connect()
      try {
        await client.query('BEGIN')

        const forbiddenStatements = [
          "INSERT INTO bot.settings (name, value, updated_by, updated_at) VALUES ('probe', '1', 0, now())",
          "UPDATE bot.board SET filled = 0 WHERE tag = '#NONE'",
          "DELETE FROM bot.text_defaults WHERE name = 'none'",
          "DELETE FROM bot.command_names WHERE name = 'none'",
          'CREATE TABLE bot.grant_probe (id int)',
        ]

        for (const stmt of forbiddenStatements) {
          await client.query('SAVEPOINT sp_grant')
          await expect(client.query(stmt)).rejects.toMatchObject({ code: '42501' })
          await client.query('ROLLBACK TO SAVEPOINT sp_grant')
        }

        await client.query(
          `INSERT INTO bot.texts (name, value, updated_by, updated_by_actor, updated_at)
           VALUES ('__grant_probe__', 'ok', 0, 'test', now())`,
        )
        await client.query(
          `INSERT INTO bot.commands (name, value, updated_by, updated_at)
           VALUES ('grant_probe_cmd', 'ok', 'test', now())`,
        )
      } finally {
        await client.query('ROLLBACK').catch(() => undefined)
        client.release()
      }
    } finally {
      await livePool.end()
    }
  })
})
