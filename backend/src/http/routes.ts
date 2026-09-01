import type { Context, Hono } from 'hono'
import { ACCESS, allows, type Level } from '../access.ts'
import type { Env } from '../app.ts'
import { HttpError } from './errors.ts'

export type Method = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'

// Deny by default: a route with no level in the access table cannot be
// registered, so an address without a level never loads (S1).
export function defineRoute(
  app: Hono<Env>,
  method: Method,
  path: string,
  handler: (c: Context<Env>) => Response | Promise<Response>,
): void {
  const level: Level | undefined = ACCESS[`${method} ${path}` as keyof typeof ACCESS]

  if (!level) {
    throw new Error(
      `No access level for ${method} ${path}; add it to src/access.ts (S1, S19).`,
    )
  }

  app.on(method, path, async (c) => {
    if (!allows(level, c.get('viewer'))) {
      throw c.get('viewer')
        ? new HttpError(403, 'This page is for members.', 'members-only')
        : new HttpError(401, 'Please log in.')
    }

    return handler(c)
  })
}
