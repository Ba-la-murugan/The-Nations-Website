import { expect, test } from 'vitest'
import { choose, integer, list, object, text, unknownObject, yesOrNo } from '../src/http/validate.ts'
import { InputError } from '../src/http/errors.ts'

const person = object({
  name: text({ min: 1, max: 40 }),
  tag: text({ max: 12 }),
  townHall: integer({ min: 1, max: 18 }),
})

test('takes a good object and trims its text', () => {
  const parsed = person.parse({ name: '  Ada  ', tag: '#ABC', townHall: 12 })

  expect(parsed).toEqual({ name: 'Ada', tag: '#ABC', townHall: 12 })
})

test('refuses an unknown field', () => {
  expect(() => person.parse({ name: 'Ada', tag: '#ABC', townHall: 12, isAdmin: true })).toThrow(
    /unknown field: isAdmin/,
  )
})

test.each(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty'])(
  'refuses Object.prototype and prototype-pollution key %s',
  (forbiddenKey) => {
    const raw = JSON.parse(
      `{"name":"Ada","tag":"#ABC","townHall":12,${JSON.stringify(forbiddenKey)}:{"admin":true}}`,
    ) as unknown
    expect(() => person.parse(raw)).toThrow(/unknown field/)
    expect(({} as { admin?: unknown }).admin).toBeUndefined()
  },
)

test('refuses a missing required field', () => {
  expect(() => person.parse({ name: 'Ada', townHall: 12 })).toThrow(/body.tag is required/)
})

test('refuses the wrong type', () => {
  expect(() => person.parse({ name: 5, tag: '#ABC', townHall: 12 })).toThrow(/must be text/)
  expect(() => person.parse({ name: 'Ada', tag: '#ABC', townHall: '12' })).toThrow(
    /must be a whole number/,
  )
  expect(() => integer().parse(12.5)).toThrow(/must be a whole number/)
  expect(() => integer().parse(Number.NaN)).toThrow(/must be a whole number/)
  expect(() => integer().parse(Number.POSITIVE_INFINITY)).toThrow(/must be a whole number/)
})

test('refuses a list where an object belongs and enforces list bounds', () => {
  expect(() => person.parse([{ name: 'Ada' }])).toThrow(/must be an object/)

  const tags = list(text({ min: 1, max: 10 }), { min: 1, max: 3 })
  expect(() => tags.parse('not-a-list')).toThrow(/must be a list/)
  expect(() => tags.parse([])).toThrow(/too short/)
  expect(() => tags.parse(['a', 'b', 'c', 'd'])).toThrow(/too long/)
  expect(() => tags.parse(['a', ''])).toThrow(/value\[1\] is too short/)
  expect(tags.parse(['one', 'two'])).toEqual(['one', 'two'])
})

test('refuses out-of-range values and text that is too long', () => {
  expect(() => person.parse({ name: 'Ada', tag: '#ABC', townHall: 99 })).toThrow(/out of range/)
  expect(() => person.parse({ name: 'Ada', tag: '#ABC', townHall: 0 })).toThrow(/out of range/)
  expect(() => person.parse({ name: 'x'.repeat(41), tag: '#ABC', townHall: 12 })).toThrow(
    /too long/,
  )
  expect(() => text({ min: 3 }).parse('ab')).toThrow(/too short/)
})

test('refuses a value outside the allowed set', () => {
  const schema = choose(['open', 'closed'] as const)

  expect(schema.parse('open')).toBe('open')
  expect(() => schema.parse('deleted')).toThrow(InputError)
})

test('refuses a missing boolean', () => {
  expect(() => yesOrNo().parse('yes')).toThrow(/yes or no/)
})

test('lets an optional field be absent but not wrongly typed', () => {
  const schema = object({ note: text({ max: 5 }) }, { optional: ['note'] })

  expect(schema.parse({})).toEqual({})
  expect(() => schema.parse({ note: 7 })).toThrow(/must be text/)
})

test('text refuses embedded NUL bytes whether trimmed or untrimmed', () => {
  expect(() => text({ min: 1, max: 50 }).parse('hello\u0000world')).toThrow(InputError)
  expect(() => text({ min: 1, max: 50, trim: false }).parse('\u0000')).toThrow(/NUL/)
})

test('unknownObject recursively rejects forbidden keys, NUL strings, and excessive depth', () => {
  const schema = unknownObject()

  expect(schema.parse({ credProps: { rk: true }, list: [{ ok: 'yes' }] })).toEqual({
    credProps: { rk: true },
    list: [{ ok: 'yes' }],
  })

  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const nested = JSON.parse(`{"outer":{"inner":{${JSON.stringify(key)}:true}}}`) as unknown
    expect(() => schema.parse(nested)).toThrow(/forbidden field/)

    const inArray = JSON.parse(`{"items":[{${JSON.stringify(key)}:1}]}`) as unknown
    expect(() => schema.parse(inArray)).toThrow(/forbidden field/)
  }

  expect(() => schema.parse({ nested: { note: 'bad\u0000text' } })).toThrow(/NUL/)

  let deep: Record<string, unknown> = { leaf: 'ok' }
  for (let i = 0; i < 12; i += 1) {
    deep = { child: deep }
  }
  expect(() => schema.parse(deep)).toThrow(/nested too deeply/)
})
