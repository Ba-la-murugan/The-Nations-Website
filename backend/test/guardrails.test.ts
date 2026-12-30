import { expect, test } from 'vitest'
// @ts-expect-error ESM guardrail script has no .d.ts declaration
import { checkBackendSource } from '../scripts/security-guardrails.mjs'

test('catches multi-line generic SQL interpolation in .query() while allowing parameterized queries', () => {
  const unsafeMultiline = `
    await pool.query<{
      id: string
      tags: Array<string>
    }>(\`SELECT * FROM people WHERE id = '\${userId}'\`)
  `
  expect(checkBackendSource('backend/src/http/routes-admin.ts', unsafeMultiline)).toContain(
    'SQL template literal interpolation (${...}) inside .query() is forbidden.',
  )

  const safeMultiline = `
    await pool.query<{
      id: string
      tags: Array<string>
    }>(\`SELECT * FROM people WHERE id = $1\`, [userId])
  `
  expect(checkBackendSource('backend/src/http/routes-admin.ts', safeMultiline)).toEqual([])
})

test('catches multi-line runtime pg imports outside db.ts while allowing import type', () => {
  const unsafeMultilineImport = `
    import {
      Pool,
      type PoolClient,
    } from 'pg'
  `
  expect(checkBackendSource('backend/src/http/routes-admin.ts', unsafeMultilineImport)).toContain(
    'Runtime pg client imports are restricted to backend/src/db.ts.',
  )
  expect(checkBackendSource('backend/src/db.ts', unsafeMultilineImport)).toEqual([])

  const safeTypeImport = `
    import type {
      Pool,
      PoolClient,
    } from 'pg'
  `
  expect(checkBackendSource('backend/src/http/routes-admin.ts', safeTypeImport)).toEqual([])
})

test('catches schema bot.* references outside botdb.ts while allowing audit action strings', () => {
  const unsafeSql = `await pool.query('SELECT * FROM bot.clans')`
  expect(checkBackendSource('backend/src/http/routes-internal.ts', unsafeSql)).toContain(
    'References to schema bot.* are restricted to backend/src/data/botdb.ts.',
  )
  expect(checkBackendSource('backend/src/data/botdb.ts', unsafeSql)).toEqual([])

  const safeAudit = `await record(pool, viewer.personId, 'bot.text.save', name)`
  expect(checkBackendSource('backend/src/http/routes-internal.ts', safeAudit)).toEqual([])
})
