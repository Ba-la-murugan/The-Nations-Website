import { describe, expect, it } from 'vitest'
import type { Pool } from 'pg'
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

  it('reads board rows and maps them to BoardSnapshot for the job', async () => {
    const checked = new Date('2026-12-09T00:00:00.000Z')
    const pool = fakePool((sql) => {
      if (sql.includes('bot.settings')) return { rows: [{ value: '1' }] }
      if (sql.includes('bot.board')) {
        return {
          rows: [
            {
              tag: '#M1A',
              name: 'Nations M1',
              league: 'Master 1',
              filled: 26,
              spots: 30,
              state: 'open',
              cwl_month: '2026-12',
              sort_order: 1,
              checked_at: checked,
            },
          ],
        }
      }
      return { rows: [] }
    })

    const board = await readBoard(pool)
    expect(board.checkedAt).toBe('2026-12-09T00:00:00.000Z')
    expect(board.rows).toHaveLength(1)
    expect(board.rows[0]).toMatchObject({
      tag: '#M1A',
      name: 'Nations M1',
      state: 'open',
      spots: 30,
      filled: 26,
      position: 1,
    })

    const snapshot = await readBoardSnapshot(pool)
    expect(snapshot?.rows[0]).toMatchObject({
      clanTag: '#M1A',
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
})
