import { randomUUID } from 'node:crypto'
import type { Context, Hono } from 'hono'
import type { Pool } from 'pg'
import type { Env } from '../app.ts'
import { forPerson } from '../db.ts'
import { defineRoute } from './routes.ts'
import { readJson } from './body.ts'
import { HttpError } from './errors.ts'
import { choose, object, text } from './validate.ts'
import { readPage } from './routes-public.ts'
import type { Services } from '../services.ts'
import { isAdminLevel } from '../access.ts'
import { record } from './routes-me.ts'
import { cleanRequiredPlainText } from './routes-announcements.ts'
import { pathParam, postNumberParam } from './params.ts'
import { hit } from './rate-limit.ts'

const bodySchema = object({ body: text({ min: 1, max: 10_000, trim: false }) })
const stateSchema = object({ state: choose(['open', 'closed'] as const) })

type PostRow = {
  id: string
  number: string
  person_id: string
  body: string
  state: 'open' | 'closed'
  created_at: Date
  edited_at: Date | null
  display_name: string | null
  picture_url: string | null
}

// Scoped inside SQL (S25, AC-2): only the writer or an admin can fetch a post;
// anyone else receives 0 rows -> 404.
async function postByNumberForViewer(
  pool: Pool,
  number: string,
  personId: string,
  admin: boolean,
): Promise<PostRow | null> {
  const result = await pool.query<PostRow>(
    `SELECT h.id, h.number::text AS number, h.person_id, h.body, h.state, h.created_at, h.edited_at,
            p.display_name, p.picture_url
       FROM help_posts h JOIN people p ON p.id = h.person_id
      WHERE h.number = $1 AND ($2::boolean OR h.person_id = $3)`,
    [number, admin, personId],
  )

  return result.rows[0] ?? null
}

async function adminPostByNumber(pool: Pool, number: string): Promise<PostRow | null> {
  const result = await pool.query<PostRow>(
    `SELECT h.id, h.number::text AS number, h.person_id, h.body, h.state, h.created_at, h.edited_at,
            p.display_name, p.picture_url
       FROM help_posts h JOIN people p ON p.id = h.person_id
      WHERE h.number = $1`,
    [number],
  )

  return result.rows[0] ?? null
}

async function notifyAdmins(pool: Pool, number: string): Promise<void> {
  await pool.query(
    `INSERT INTO notifications (id, person_id, kind, body, link)
     SELECT gen_random_uuid()::text, p.id, 'help', $1, $2
       FROM people p
      WHERE p.role IN ('admin', 'owner')
        AND NOT EXISTS (
          SELECT 1 FROM notification_settings s
           WHERE s.person_id = p.id AND s.kind = 'help' AND s.on_value = false
        )`,
    [`New Help Desk post #${number}.`, `/app/help/${number}`],
  )
}

async function notifyWriter(pool: Pool, personId: string, number: string): Promise<void> {
  await pool.query(
    `INSERT INTO notifications (id, person_id, kind, body, link)
     SELECT gen_random_uuid()::text, $1, 'help', $2, $3
      WHERE NOT EXISTS (
        SELECT 1 FROM notification_settings s
         WHERE s.person_id = $1 AND s.kind = 'help' AND s.on_value = false
      )`,
    [personId, `An admin answered your Help Desk post #${number}.`, `/app/help/${number}`],
  )
}

export function registerHelpRoutes(app: Hono<Env>, pool: Pool, services: Services): void {
  defineRoute(app, 'GET', '/api/help/posts', async (c) => {
    const viewer = c.get('viewer')!
    const state = c.req.query('state') === 'closed' ? 'closed' : 'open'
    const page = readPage(c.req.query('page'))

    const result = await forPerson(pool, viewer.personId).query<{
      id: string
      number: string
      body: string
      state: 'open' | 'closed'
      created_at: Date
      edited_at: Date | null
      comment_count: string
    }>(
      `SELECT h.id, h.number::text AS number, h.body, h.state, h.created_at, h.edited_at,
              (SELECT count(*)::text FROM help_comments c WHERE c.post_id = h.id) AS comment_count
         FROM help_posts h
        WHERE h.person_id = $1 AND h.state = $2
        ORDER BY h.created_at DESC, h.number DESC
        LIMIT $3 OFFSET $4`,
      [state, 21, (page - 1) * 20],
    )

    return c.json({
      items: result.rows.slice(0, 20).map((row) => ({
        id: row.id,
        number: Number(row.number),
        body: row.body,
        state: row.state,
        createdAt: new Date(row.created_at).toISOString(),
        editedAt: row.edited_at ? new Date(row.edited_at).toISOString() : null,
        commentCount: Number(row.comment_count),
      })),
      page,
      hasMore: result.rows.length > 20,
    })
  })

  defineRoute(app, 'POST', '/api/help/posts', async (c) => {
    const viewer = c.get('viewer')!
    const body = await readJson(c, bodySchema, 64 * 1024)
    const textBody = cleanRequiredPlainText(body.body, 10_000, 'body')
    const id = randomUUID()
    let number = ''

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const scoped = forPerson(client, viewer.personId)
      await scoped.query('SELECT 1 FROM people WHERE id = $1 FOR UPDATE')

      const today = await scoped.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM help_posts
          WHERE person_id = $1 AND created_at > now() - interval '1 day'`,
      )
      if (Number(today.rows[0]?.count ?? 0) >= 5) {
        throw new HttpError(429, 'Five posts a day is the limit.')
      }

      const open = await scoped.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM help_posts WHERE person_id = $1 AND state = 'open'",
      )
      if (Number(open.rows[0]?.count ?? 0) >= 10) {
        throw new HttpError(
          429,
          'You already have ten open posts. Close one, or wait for an answer.',
        )
      }

      const result = await scoped.query<{ number: string }>(
        'INSERT INTO help_posts (person_id, id, body) VALUES ($1, $2, $3) RETURNING number::text AS number',
        [id, textBody],
      )
      number = result.rows[0].number
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }

    await notifyAdmins(pool, number)
    await record(pool, viewer.personId, 'help.post', number)

    return c.json({ post: { id, number: Number(number), body: textBody, state: 'open' } }, 201)
  })

  defineRoute(app, 'GET', '/api/help/posts/:number', async (c) => {
    const viewer = c.get('viewer')!
    const admin = isAdminLevel(viewer)
    const number = postNumberParam(c, 'number')
    const post = await postByNumberForViewer(pool, number, viewer.personId, admin)

    // S25: everyone else, leaders included, gets 404.
    if (!post) {
      throw new HttpError(404, 'Not found.')
    }

    const comments = await pool.query<{
      id: string
      body: string
      by_admin: boolean
      created_at: Date
      edited_at: Date | null
      person_id: string
      display_name: string | null
      picture_url: string | null
    }>(
      `SELECT c.id, c.body, c.by_admin, c.created_at, c.edited_at, c.person_id,
              p.display_name, p.picture_url
         FROM help_comments c JOIN people p ON p.id = c.person_id
        WHERE c.post_id = $1
        ORDER BY c.created_at ASC, c.id ASC
        LIMIT 500`,
      [post.id],
    )

    const events = await pool.query<{
      id: string
      kind: 'closed' | 'reopened'
      created_at: Date
      display_name: string | null
    }>(
      `SELECT e.id, e.kind, e.created_at, p.display_name
         FROM help_events e LEFT JOIN people p ON p.id = e.actor_id
        WHERE e.post_id = $1
        ORDER BY e.created_at ASC, e.id ASC
        LIMIT 500`,
      [post.id],
    )

    const accounts = admin
      ? (
          await pool.query<{ tag: string; name: string | null }>(
            'SELECT tag, name FROM clash_accounts WHERE person_id = $1 ORDER BY primary_account DESC, tag ASC',
            [post.person_id],
          )
        ).rows
      : undefined

    return c.json({
      id: post.id,
      number: Number(post.number),
      body: post.body,
      state: post.state,
      createdAt: new Date(post.created_at).toISOString(),
      editedAt: post.edited_at ? new Date(post.edited_at).toISOString() : null,
      commentCount: comments.rows.length,
      canEdit: post.person_id === viewer.personId,
      writer: { id: post.person_id, name: post.display_name, pictureUrl: post.picture_url },
      level: admin ? viewer.level : undefined,
      accounts,
      comments: comments.rows.map((row) => ({
        id: row.id,
        body: row.body,
        byAdmin: row.by_admin,
        createdAt: new Date(row.created_at).toISOString(),
        editedAt: row.edited_at ? new Date(row.edited_at).toISOString() : null,
        writer: { id: row.person_id, name: row.display_name, pictureUrl: row.picture_url },
      })),
      events: events.rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        actorName: row.display_name,
        createdAt: new Date(row.created_at).toISOString(),
      })),
    })
  })

  defineRoute(app, 'PUT', '/api/help/posts/:number', async (c) => {
    const viewer = c.get('viewer')!
    const number = postNumberParam(c, 'number')
    const body = await readJson(c, bodySchema, 64 * 1024)
    const textBody = cleanRequiredPlainText(body.body, 10_000, 'body')

    const result = await forPerson(pool, viewer.personId).query(
      'UPDATE help_posts SET body = $3, edited_at = now() WHERE person_id = $1 AND number = $2',
      [number, textBody],
    )

    if (result.rowCount === 0) throw new HttpError(404, 'Not found.')
    await record(pool, viewer.personId, 'help.edit', number)
    return c.json({ ok: true })
  })

  defineRoute(app, 'POST', '/api/help/posts/:number/comments', async (c) => {
    const viewer = c.get('viewer')!
    const admin = isAdminLevel(viewer)
    const number = postNumberParam(c, 'number')
    const post = await postByNumberForViewer(pool, number, viewer.personId, admin)
    if (!post) {
      throw new HttpError(404, 'Not found.')
    }

    const body = await readJson(c, bodySchema, 64 * 1024)
    const textBody = cleanRequiredPlainText(body.body, 10_000, 'body')

    const limited = await hit(
      pool,
      `comment:${viewer.personId}`,
      { limit: 30, windowMs: 60 * 60 * 1000 },
      services.now(),
    )
    if (!limited.allowed) throw new HttpError(429, 'Too many comments this hour.')

    const id = randomUUID()
    await pool.query(
      'INSERT INTO help_comments (id, post_id, person_id, body, by_admin) VALUES ($1, $2, $3, $4, $5)',
      [id, post.id, viewer.personId, textBody, admin],
    )

    if (admin) await notifyWriter(pool, post.person_id, post.number)
    else await notifyAdmins(pool, post.number)

    await record(pool, viewer.personId, 'help.comment', post.number)
    return c.json({ comment: { id, body: textBody } }, 201)
  })

  defineRoute(app, 'PUT', '/api/help/comments/:id', async (c) => {
    const viewer = c.get('viewer')!
    const id = pathParam(c, 'id')
    const body = await readJson(c, bodySchema, 64 * 1024)
    const textBody = cleanRequiredPlainText(body.body, 10_000, 'body')

    const result = await forPerson(pool, viewer.personId).query(
      'UPDATE help_comments SET body = $3, edited_at = now() WHERE person_id = $1 AND id = $2',
      [id, textBody],
    )

    if (result.rowCount === 0) throw new HttpError(404, 'Not found.')
    await record(pool, viewer.personId, 'help.comment-edit', id)
    return c.json({ ok: true })
  })

  defineRoute(app, 'GET', '/api/admin/help/posts', async (c) => {
    const state = c.req.query('state')
    const page = readPage(c.req.query('page'))

    const result = await pool.query<{
      id: string
      number: string
      body: string
      state: 'open' | 'closed'
      created_at: Date
      edited_at: Date | null
      comment_count: string
    }>(
      `SELECT h.id, h.number::text AS number, h.body, h.state, h.created_at, h.edited_at,
              (SELECT count(*)::text FROM help_comments c WHERE c.post_id = h.id) AS comment_count
         FROM help_posts h
        WHERE ($1::text IS NULL OR h.state = $1)
        ORDER BY h.created_at DESC, h.number DESC
        LIMIT $2 OFFSET $3`,
      [state === 'open' || state === 'closed' ? state : null, 21, (page - 1) * 20],
    )

    return c.json({
      items: result.rows.slice(0, 20).map((row) => ({
        id: row.id,
        number: Number(row.number),
        body: row.body,
        state: row.state,
        createdAt: new Date(row.created_at).toISOString(),
        editedAt: row.edited_at ? new Date(row.edited_at).toISOString() : null,
        commentCount: Number(row.comment_count),
      })),
      page,
      hasMore: result.rows.length > 20,
    })
  })

  defineRoute(app, 'POST', '/api/admin/help/posts/:number/close', async (c) => {
    await changeState(c, pool, postNumberParam(c, 'number'), 'closed')
    return c.json({ ok: true })
  })

  defineRoute(app, 'POST', '/api/admin/help/posts/:number/reopen', async (c) => {
    await changeState(c, pool, postNumberParam(c, 'number'), 'open')
    return c.json({ ok: true })
  })

  defineRoute(app, 'DELETE', '/api/admin/help/posts/:number', async (c) => {
    const viewer = c.get('viewer')!
    const number = postNumberParam(c, 'number')
    const result = await pool.query('DELETE FROM help_posts WHERE number = $1', [number])
    if (result.rowCount === 0) throw new HttpError(404, 'Not found.')

    await record(pool, viewer.personId, 'help.remove', number)
    return c.json({ ok: true })
  })

  defineRoute(app, 'DELETE', '/api/admin/help/comments/:id', async (c) => {
    const viewer = c.get('viewer')!
    const id = pathParam(c, 'id')
    const result = await pool.query('DELETE FROM help_comments WHERE id = $1', [id])
    if (result.rowCount === 0) throw new HttpError(404, 'Not found.')

    await record(pool, viewer.personId, 'help.comment-remove', id)
    return c.json({ ok: true })
  })

  void services
}

async function changeState(
  c: Context<Env>,
  pool: Pool,
  number: string,
  next: 'open' | 'closed',
): Promise<void> {
  const viewer = c.get('viewer')!
  const body = await readJson(c, stateSchema)
  const current = next === 'closed' ? 'open' : 'closed'

  if (body.state !== current) throw new HttpError(400, 'That post is in a different state.')

  const post = await adminPostByNumber(pool, number)
  if (!post) throw new HttpError(404, 'Not found.')

  const result = await pool.query(
    `UPDATE help_posts SET state = $2, closed_at = CASE WHEN $2 = 'closed' THEN now() ELSE NULL END
      WHERE number = $1 AND state = $3`,
    [number, next, current],
  )

  if (result.rowCount === 0) {
    throw new HttpError(409, 'This post changed meanwhile. Reload and try again.')
  }

  await pool.query('INSERT INTO help_events (id, post_id, kind, actor_id) VALUES ($1, $2, $3, $4)', [
    randomUUID(),
    post.id,
    next === 'closed' ? 'closed' : 'reopened',
    viewer.personId,
  ])

  await notifyWriter(pool, post.person_id, number)
  await record(pool, viewer.personId, next === 'closed' ? 'help.close' : 'help.reopen', number)
}
