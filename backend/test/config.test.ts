import { createECDH } from 'node:crypto'
import { expect, test } from 'vitest'
import { readConfig } from '../src/config.ts'
import { bufferToBase64Url } from '../src/push.ts'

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

test('production requires an https PUBLIC_URL and normalizes trailing slashes', () => {
  expect(() =>
    readConfig({
      DATABASE_URL: database,
      NODE_ENV: 'production',
    }),
  ).toThrow(/PUBLIC_URL is required in production/)

  expect(() =>
    readConfig({
      DATABASE_URL: database,
      NODE_ENV: 'production',
      PUBLIC_URL: 'http://thenations.justvolpe.dev',
    }),
  ).toThrow(/https:\/\//)

  const config = readConfig({
    DATABASE_URL: database,
    NODE_ENV: 'production',
    PUBLIC_URL: 'https://thenations.justvolpe.dev/',
    PORT: '9000',
    HOST: '127.0.0.1',
    PAGES_DIR: '/app/public',
  })

  expect(config.production).toBe(true)
  expect(config.publicUrl).toBe('https://thenations.justvolpe.dev')
  expect(config.port).toBe(9000)
  expect(config.host).toBe('127.0.0.1')
  expect(config.pagesDir).toBe('/app/public')
})

test('refuses half-configured OAuth or Push key pairs, invalid VAPID keys, and off-host RESULTS_VIEW_URL', () => {
  expect(() =>
    readConfig({
      DATABASE_URL: database,
      DISCORD_CLIENT_ID: 'only-id',
    }),
  ).toThrow(/DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET/)

  expect(() =>
    readConfig({
      DATABASE_URL: database,
      PUSH_PUBLIC_KEY: 'only-pub',
    }),
  ).toThrow(/PUSH_PUBLIC_KEY and PUSH_PRIVATE_KEY/)

  expect(() =>
    readConfig({
      DATABASE_URL: database,
      PUSH_PUBLIC_KEY: 'bad',
      PUSH_PRIVATE_KEY: 'bad',
    }),
  ).toThrow(/PUSH_PUBLIC_KEY/)

  expect(() =>
    readConfig({
      DATABASE_URL: database,
      RESULTS_VIEW_URL: 'https://evil.example.com/sheet',
    }),
  ).toThrow(/docs\.google\.com/)

  const ecdh = createECDH('prime256v1')
  const pub = bufferToBase64Url(ecdh.generateKeys())
  const priv = bufferToBase64Url(ecdh.getPrivateKey())

  const otherEcdh = createECDH('prime256v1')
  const otherPub = bufferToBase64Url(otherEcdh.generateKeys())

  // Non-base64url characters are rejected even if byte length would otherwise decode.
  expect(() =>
    readConfig({
      DATABASE_URL: database,
      PUSH_PUBLIC_KEY: `${pub.slice(0, -1)}!`,
      PUSH_PRIVATE_KEY: priv,
    }),
  ).toThrow(/PUSH_PUBLIC_KEY/)

  expect(() =>
    readConfig({
      DATABASE_URL: database,
      PUSH_PUBLIC_KEY: pub,
      PUSH_PRIVATE_KEY: `${priv.slice(0, -1)}+`,
    }),
  ).toThrow(/PUSH_PRIVATE_KEY/)

  // Off-curve 65-byte point (0x04 + 64 zeros) and all-zero scalar are rejected.
  const zeroPoint = Buffer.alloc(65)
  zeroPoint[0] = 0x04
  expect(() =>
    readConfig({
      DATABASE_URL: database,
      PUSH_PUBLIC_KEY: bufferToBase64Url(zeroPoint),
      PUSH_PRIVATE_KEY: priv,
    }),
  ).toThrow(/P-256/)

  expect(() =>
    readConfig({
      DATABASE_URL: database,
      PUSH_PUBLIC_KEY: pub,
      PUSH_PRIVATE_KEY: bufferToBase64Url(Buffer.alloc(32)),
    }),
  ).toThrow(/PUSH_PRIVATE_KEY/)

  // Valid but mismatched P-256 public and private keys are rejected.
  expect(() =>
    readConfig({
      DATABASE_URL: database,
      PUSH_PUBLIC_KEY: otherPub,
      PUSH_PRIVATE_KEY: priv,
    }),
  ).toThrow(/does not match/)

  const valid = readConfig({
    DATABASE_URL: database,
    PUSH_PUBLIC_KEY: pub,
    PUSH_PRIVATE_KEY: priv,
    RESULTS_VIEW_URL: 'https://docs.google.com/spreadsheets/d/abc/pubhtml',
  })
  expect(valid.push?.publicKey).toBe(pub)
  expect(valid.resultsViewUrl).toBe('https://docs.google.com/spreadsheets/d/abc/pubhtml')
})
