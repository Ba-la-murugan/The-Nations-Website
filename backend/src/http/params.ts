import type { Context } from 'hono'
import { HttpError } from './errors.ts'

// Hono types a route parameter as possibly missing; a matched route always has
// it. One helper keeps every caller honest.
export function pathParam(c: Context, name: string): string {
  const value = c.req.param(name)
  if (value === undefined || value.length === 0) throw new HttpError(404, 'Not found.')
  return value
}
