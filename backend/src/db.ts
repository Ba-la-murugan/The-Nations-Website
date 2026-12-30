import { Pool, type QueryResult, type QueryResultRow } from 'pg'
import { logError } from './log.ts'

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
    query_timeout: 10_000,
  })

  // Prevent unhandled idle socket resets from crashing the Node process or
  // dumping unredacted database error details to stderr.
  pool.on('error', (error) => {
    logError('db.pool', error)
  })

  return pool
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
      return db.query<R>(sql, [personId, ...rest])
    },
  }
}
