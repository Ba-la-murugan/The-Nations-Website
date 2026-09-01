import { expect, test } from 'vitest'
import { readConfig } from '../src/config.ts'

const database = 'postgres://nations_site:secret@db:5432/nations'

test('a missing DATABASE_URL stops the server instead of guessing one', () => {
  expect(() => readConfig({})).toThrow(/DATABASE_URL is missing/)
})

test('a database address that is not Postgres is refused', () => {
  expect(() => readConfig({ DATABASE_URL: 'mysql://user:pass@db:3306/nations' })).toThrow(
    /Postgres/,
  )
})

test('a database address that is not a URL is refused', () => {
  expect(() => readConfig({ DATABASE_URL: 'nations' })).toThrow(/not a valid address/)
})

test('the port and the host are the only defaults', () => {
  const config = readConfig({ DATABASE_URL: database })

  expect(config.port).toBe(8787)
  expect(config.host).toBe('0.0.0.0')
  expect(config.pagesDir).toBe('public')
  expect(config.production).toBe(false)
})

test('a port outside 1-65535 is refused', () => {
  expect(() => readConfig({ DATABASE_URL: database, PORT: '70000' })).toThrow(/PORT/)
  expect(() => readConfig({ DATABASE_URL: database, PORT: 'eighty' })).toThrow(/PORT/)
})

test('production is read from NODE_ENV', () => {
  const config = readConfig({
    DATABASE_URL: database,
    NODE_ENV: 'production',
    PORT: '9000',
    HOST: '127.0.0.1',
    PAGES_DIR: '/app/public',
  })

  expect(config.production).toBe(true)
  expect(config.port).toBe(9000)
  expect(config.host).toBe('127.0.0.1')
  expect(config.pagesDir).toBe('/app/public')
})
