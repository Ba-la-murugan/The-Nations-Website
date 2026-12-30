import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import type { Pool } from 'pg'
import type { Env } from '../app.ts'
import { defineRoute } from './routes.ts'
import { readJson } from './body.ts'
import { HttpError } from './errors.ts'
import { object, text } from './validate.ts'
import { hit } from './rate-limit.ts'
import type { Services } from '../services.ts'
import { record } from './routes-me.ts'
import { pathParam } from './params.ts'

const announcementBody = object({
  title: text({ min: 1, max: 120 }),
  text: text({ min: 1, max: 4_000, trim: false }),
})

export function cleanPlainText(value: string, max: number): string {
  // Line breaks stay; every other control character goes (S9, S13).
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, max)
}

export function cleanRequiredPlainText(value: string, max: number, label = 'text'): string {
  const cleaned = cleanPlainText(value, max)
  if (cleaned.trim().length === 0) {
    throw new HttpError(400, `body.${label} is too short.`)
  }
  return cleaned
}

async function enforceAnnounceLimit(pool: Pool, personId: string, now: Date): Promise<void> {
  const limited = await hit(
    pool,
    `announce:${personId}`,
    { limit: 20, windowMs: 60 * 60 * 1000 },
    now,
  )
  if (!limited.allowed) throw new HttpError(429, 'Too many announcements this hour.')
}

export function registerAnnouncementRoutes(app: Hono<Env>, pool: Pool, services: Services): void {
  defineRoute(app, 'POST', '/api/leaders/announcements', async (c) => {
    const viewer = c.get('viewer')!
    const body = await readJson(c, announcementBody)
    const title = cleanRequiredPlainText(body.title, 120, 'title')
    const textBody = cleanRequiredPlainText(body.text, 4_000, 'text')

    await enforceAnnounceLimit(pool, viewer.personId, services.now())

    const id = randomUUID()

    await pool.query(
      'INSERT INTO announcements (id, title, body, author_id) VALUES ($1, $2, $3, $4)',
      [id, title, textBody, viewer.personId],
    )

    await pool.query(
      `INSERT INTO notifications (id, person_id, kind, body, link)
       SELECT gen_random_uuid()::text, p.id, 'announcement', $1, '/pulse'
         FROM people p
        WHERE p.id <> $2
          AND NOT EXISTS (
            SELECT 1 FROM notification_settings s
             WHERE s.person_id = p.id AND s.kind = 'announcement' AND s.on_value = false
          )`,
      [`New on Pulse: ${title.slice(0, 100)}`, viewer.personId],
    )

    await record(pool, viewer.personId, 'announcement.create', id)
    return c.json({ announcement: { id, title, text: textBody } }, 201)
  })

  defineRoute(app, 'PUT', '/api/leaders/announcements/:id', async (c) => {
    const viewer = c.get('viewer')!
    const id = pathParam(c, 'id')
    const body = await readJson(c, announcementBody)
    const title = cleanRequiredPlainText(body.title, 120, 'title')
    const textBody = cleanRequiredPlainText(body.text, 4_000, 'text')

    await enforceAnnounceLimit(pool, viewer.personId, services.now())

    const result = await pool.query(
      `UPDATE announcements SET title = $2, body = $3, edited_at = now()
        WHERE id = $1 AND removed_at IS NULL`,
      [id, title, textBody],
    )

    if (result.rowCount === 0) throw new HttpError(404, 'Not found.')

    await record(pool, viewer.personId, 'announcement.edit', id, ['title', 'body'])
    return c.json({ announcement: { id, title, text: textBody } })
  })

  defineRoute(app, 'DELETE', '/api/leaders/announcements/:id', async (c) => {
    const viewer = c.get('viewer')!
    const id = pathParam(c, 'id')

    await enforceAnnounceLimit(pool, viewer.personId, services.now())

    const result = await pool.query(
      'UPDATE announcements SET removed_at = now() WHERE id = $1 AND removed_at IS NULL',
      [id],
    )
    if (result.rowCount === 0) throw new HttpError(404, 'Not found.')

    await record(pool, viewer.personId, 'announcement.remove', id)
    return c.json({ ok: true })
  })
}
