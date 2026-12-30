import { expect, test } from 'vitest'
import { safeErrorInfo, sanitizeLogText } from '../src/log.ts'

test('preserves URL hostnames while redacting credentials, paths, and query parameters', () => {
  expect(
    sanitizeLogText(
      'upstream failed at https://cocproxy.royaleapi.dev/v1/players/%23ABC?token=secret123',
    ),
  ).toBe('upstream failed at https://cocproxy.royaleapi.dev/[REDACTED]')

  expect(
    sanitizeLogText('bad url https://alice:s3cr3t@api.example.com:8443/oauth/token#frag'),
  ).toBe('bad url https://api.example.com:8443/[REDACTED]')

  expect(sanitizeLogText('db postgres://nations_site:pw@db:5432/nations failed')).toBe(
    'db postgres://[REDACTED] failed',
  )
})

test('redacts standalone sensitive cookies, OAuth secrets, and tokens while keeping normal prose', () => {
  expect(
    sanitizeLogText(
      'Cookie: __Host-tn_session=sess123; __Host-tn_oauth=oa456; other=ok',
    ),
  ).toBe('Cookie: __Host-tn_session=[REDACTED]; __Host-tn_oauth=[REDACTED]; other=ok')

  expect(
    sanitizeLogText(
      'body client_secret=super-secret&access_token=eyJ.abc.def&grant_type=code',
    ),
  ).toBe('body client_secret=[REDACTED]&access_token=[REDACTED]&grant_type=code')

  expect(
    sanitizeLogText('json {"client_secret":"topsecret","access_token": "tok999","ok":true}'),
  ).toBe('json {"client_secret":"[REDACTED]","access_token": "[REDACTED]","ok":true}')

  expect(sanitizeLogText('Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig')).toBe(
    'Authorization: Bearer [REDACTED]',
  )

  expect(sanitizeLogText('That token did not match.\r\nnext line')).toBe(
    'That token did not match. next line',
  )
})

test('safeErrorInfo sanitizes error name, code, and message', () => {
  const err = Object.assign(
    new Error('GET https://discord.com/api/oauth2/token?client_secret=abc failed\nwith __Host-tn_session=xyz'),
    { code: 'ECONNRESET' },
  )
  expect(safeErrorInfo(err)).toEqual({
    errorName: 'Error',
    errorCode: 'ECONNRESET',
    message: 'GET https://discord.com/[REDACTED] failed with __Host-tn_session=[REDACTED]',
  })
})

test('safeErrorInfo redacts PostgreSQL error message and detail, keeping only SQLSTATE code and constraint', () => {
  const uniqueViolation = Object.assign(
    new Error('duplicate key value violates unique constraint "logins_pkey"'),
    {
      code: '23505',
      constraint: 'logins_pkey',
      detail: 'Key (provider, provider_user_id)=(discord, 999888777) already exists.',
    },
  )
  expect(safeErrorInfo(uniqueViolation)).toEqual({
    code: '23505',
    constraint: 'logins_pkey',
  })

  const badEncoding = Object.assign(
    new Error('invalid byte sequence for encoding "UTF8": #QPGPQ0RP'),
    { code: '22021' },
  )
  expect(safeErrorInfo(badEncoding)).toEqual({ code: '22021' })

  const plpgsqlErr = Object.assign(new Error('sensitive trigger detail #QPGPQ0RP'), {
    code: 'P0001',
    constraint: 'custom_check',
  })
  expect(safeErrorInfo(plpgsqlErr)).toEqual({ code: 'P0001', constraint: 'custom_check' })

  // 5-letter Node POSIX error codes such as EPERM are not Postgres SQLSTATEs.
  const posixErr = Object.assign(new Error('operation not permitted'), { code: 'EPERM' })
  expect(safeErrorInfo(posixErr)).toEqual({
    errorName: 'Error',
    errorCode: 'EPERM',
    message: 'operation not permitted',
  })
})
