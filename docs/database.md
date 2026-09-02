# The database

One Postgres database, `nations`, holds two schemas:

| Schema | Owner | What it holds |
|---|---|---|
| `site` | the website | The site's own tables |
| `bot` | the Discord bot | The bot's tables; the site reads a small part with limited rights |

The site's user has its search path set to `site`, so migrations never write a
schema name.

## On the PC

`just db-setup` runs the three files in `db/local/` against the Compose
database:

1. `01-databases.sql` creates `nations`, `nations_staging` and `nations_test`.
2. `02-site.sql` creates schema `site`, the site's user and the revokes. It is
   run once for `nations` and once for `nations_staging`.
3. `03-test-database.sql` prepares `nations_test` for the tests.

The data lives in the `nations-site_nations-db-data` volume, so stopping the
stack keeps it.

## Migrations

- Files live in `backend/migrations/`, numbered in order.
- The server applies the pending ones at startup and logs what it applied.
- A failed migration stops the start instead of running on a half-changed
  database.
- Migrations are add-only: they change the database forward and are never
  edited after they have run.

## Tests

The tests that touch the database use `TEST_DATABASE_URL`, never the real one.
They need `nations_test` to exist, which `just db-setup` creates. Some tests
also need the site user, because they run with the same limited rights the
server has.

## Backups

Production keeps a daily encrypted `pg_dump` in Google Drive. The steps are
written down with the deploy and recovery notes, and a restore into a scratch
database is tested before release.
