import type { Context } from 'hono'
import type { Schema } from './validate.ts'
import { HttpError, InputError } from './errors.ts'

// Bodies over 16 KB are refused; the village export (256 KB) and a Help Desk
// post or comment (64 KB) pass their own limit (S17).
export const SMALL_BODY = 16 * 1024
export const VILLAGE_BODY = 256 * 1024
export const HELP_DESK_BODY = 64 * 1024

export async function readJson<T>(
  c: Context,
  schema: Schema<T>,
  maxBytes: number = SMALL_BODY,
): Promise<T> {
  const declared = Number(c.req.header('content-length') ?? '0')

  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new HttpError(413, 'That is too large to send.')
  }

  const type = c.req.header('content-type') ?? ''
  if (!type.toLowerCase().includes('application/json')) {
    throw new HttpError(415, 'Send this as JSON.')
  }

  const raw = await c.req.text()

  // The declared length can lie, so the real one is checked too.
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    throw new HttpError(413, 'That is too large to send.')
  }

  let parsed: unknown

  try {
    parsed = raw.length === 0 ? {} : JSON.parse(raw)
  } catch {
    throw new HttpError(400, 'That is not valid JSON.')
  }

  try {
    return schema.parse(parsed)
  } catch (error) {
    if (error instanceof InputError) throw new HttpError(400, error.message)
    throw error
  }
}
