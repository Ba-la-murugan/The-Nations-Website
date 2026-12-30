import type { Context } from 'hono'
import { HttpError } from './errors.ts'

const POSITIVE_BIGINT_RE = /^[1-9][0-9]{0,17}$/

// Hono types a route parameter as possibly missing; a matched route always has
// it. One helper keeps every caller honest.
export function pathParam(c: Context, name: string): string {
  const value = c.req.param(name)
  if (value === undefined || value.length === 0 || value.includes('\u0000')) {
    throw new HttpError(404, 'Not found.')
  }
  return value
}

// Positive 64-bit integer route parameter (e.g. Help Desk post `:number`).
// Refuses non-digits or oversized numbers with 404 before reaching Postgres.
export function postNumberParam(c: Context, name: string): string {
  const value = pathParam(c, name)
  if (!POSITIVE_BIGINT_RE.test(value)) throw new HttpError(404, 'Not found.')
  return value
}
