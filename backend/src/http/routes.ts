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
    const viewer = c.get('viewer')

    if (!allows(level, viewer)) {
      // A members' address answers 401 without a session and 403 to a Guest
      // (S8). A hidden address answers "not found" to everyone else (S8, S19).
      if (level === 'member') {
        if (!viewer) throw new HttpError(401, 'Please log in.')
        throw new HttpError(403, 'This page is for members.', 'members-only')
      }

      if (level === 'logged-in' && !viewer) {
        throw new HttpError(401, 'Please log in.')
      }

      throw new HttpError(404, 'Not found.')
    }

    // Admin pages also need Discord's 2FA (S8).
    if (level === 'admin' && !viewer?.discordTwoFactor) {
      throw new HttpError(401, 'Admin needs a Discord login with two-factor authentication on.', 'discord-2fa')
    }

    return handler(c)
  })
}
