import { Pool } from 'pg'

// One pool per setup, max 5 (SHARED_VPS V-30). No default address: a missing
// DATABASE_URL stops the server instead of reaching some other database (DEC-02).
export function createPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) {
    throw new Error('DATABASE_URL is missing; the server has no default (DEC-02).')
  }

  return new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  })
}
