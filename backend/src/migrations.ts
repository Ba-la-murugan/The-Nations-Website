import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Pool } from 'pg'

// `backend/migrations/` in the repository; `/app/migrations` in both images.
const defaultFolder = new URL('../migrations/', import.meta.url)
const lockName = 'site.schema_migrations'

// Applies the numbered SQL files that are not applied yet, each in its own
// transaction, and records each in site.schema_migrations (DEC-28). A failure
// rolls that file back and stops the start, so nothing half-applied remains.
export async function migrate(
  pool: Pool,
  folder: URL = defaultFolder,
): Promise<string[]> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `)

  const applied = new Set(
    (await pool.query<{ version: string }>('SELECT version FROM schema_migrations')).rows.map(
      (row) => row.version,
    ),
  )

  const files = (await readdir(fileURLToPath(folder)))
    .filter((name) => name.endsWith('.sql'))
    .sort()

  const done: string[] = []

  for (const file of files) {
    const version = file.replace(/\.sql$/, '')
    if (applied.has(version)) continue

    const sql = await readFile(new URL(file, folder), 'utf8')
    const client = await pool.connect()

    try {
      await client.query('BEGIN')
      // Serializes two containers that start at the same moment (rollback overlap).
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockName])

      const already = await client.query('SELECT 1 FROM schema_migrations WHERE version = $1', [
        version,
      ])

      if (already.rowCount === 0) {
        await client.query(sql)
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version])
        done.push(version)
      }

      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(`Migration ${version} failed: ${message}`)
    } finally {
      client.release()
    }
  }

  return done
}
