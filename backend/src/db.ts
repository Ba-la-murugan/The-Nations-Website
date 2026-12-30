import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg'
import { logError } from './log.ts'

const ROLLBACK_TIMEOUT_MS = 5_000

// One pool per setup, max 5 (SHARED_VPS V-30). No default address: a missing
// DATABASE_URL stops the server instead of reaching some other database (DEC-02).
export function createPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) {
    throw new Error('DATABASE_URL is missing; the server has no default (DEC-02).')
  }

  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 10_000,
    query_timeout: 20_000,
  })

  // Prevent unhandled idle socket resets from crashing the Node process or
  // dumping unredacted database error details to stderr.
  pool.on('error', (error) => {
    logError('db.pool', error)
  })

  return pool
}

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value))
}

function isTimedOutOrBrokenConnection(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const err = error as { message?: unknown; code?: unknown }

  if (typeof err.message === 'string') {
    if (
      err.message.includes('Query read timeout') ||
      err.message.includes('Connection terminated') ||
      err.message.includes('Client has encountered a connection error')
    ) {
      return true
    }
  }

  if (typeof err.code === 'string') {
    if (
      err.code === '57014' ||
      err.code === '57P01' ||
      err.code === '57P02' ||
      err.code === '57P03' ||
      err.code.startsWith('08') ||
      err.code === 'ECONNRESET' ||
      err.code === 'ETIMEDOUT' ||
      err.code === 'EPIPE'
    ) {
      return true
    }
  }

  return false
}

async function rollbackWithTimeout(client: PoolClient): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const rollback = client.query('ROLLBACK')
    rollback.catch(() => undefined)
    await Promise.race([
      rollback,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Transaction rollback timeout')),
          ROLLBACK_TIMEOUT_MS,
        )
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

// Runs work inside a single transaction and protects pool health: normal errors
// roll back cleanly and reuse the client, while timed-out, broken, or
// failed-rollback connections are destroyed via `client.release(err)` so a
// poisoned session is never returned to the pool.
export async function withTransaction<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect()
  let destroyError: Error | undefined

  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    if (isTimedOutOrBrokenConnection(error)) {
      destroyError = toError(error)
    } else {
      try {
        await rollbackWithTimeout(client)
      } catch (rollbackError) {
        destroyError = toError(rollbackError)
      }
    }
    throw error
  } finally {
    client.release(destroyError)
  }
}

export type Queryable = Pick<Pool, 'query'>

// Scoped personal-data helper (AGENTS.md, scaffold-security): binds personId as
// `$1` so personal queries structurally include the acting user in SQL.
export function forPerson(db: Queryable, personId: string) {
  if (!personId) throw new Error('forPerson requires a non-empty personId.')

  return {
    personId,
    query<R extends QueryResultRow = QueryResultRow>(
      sql: string,
      rest: unknown[] = [],
    ): Promise<QueryResult<R>> {
      if (!/\$1\b/.test(sql)) {
        throw new Error('forPerson query must reference $1 for personId.')
      }
      return db.query<R>(sql, [personId, ...rest])
    },
  }
}
