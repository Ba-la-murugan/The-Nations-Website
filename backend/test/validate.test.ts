import { expect, test } from 'vitest'
import { choose, integer, object, text, yesOrNo } from '../src/http/validate.ts'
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

test('refuses a missing required field', () => {
  expect(() => person.parse({ name: 'Ada', townHall: 12 })).toThrow(/body.tag is required/)
})

test('refuses the wrong type', () => {
  expect(() => person.parse({ name: 5, tag: '#ABC', townHall: 12 })).toThrow(/must be text/)
  expect(() => person.parse({ name: 'Ada', tag: '#ABC', townHall: '12' })).toThrow(
    /must be a whole number/,
  )
})

test('refuses a list where an object belongs', () => {
  expect(() => person.parse([{ name: 'Ada' }])).toThrow(/must be an object/)
})

test('refuses out-of-range values and text that is too long', () => {
  expect(() => person.parse({ name: 'Ada', tag: '#ABC', townHall: 99 })).toThrow(/out of range/)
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
