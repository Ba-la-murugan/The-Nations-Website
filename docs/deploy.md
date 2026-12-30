# Deploying and recovering

What the pipeline does, and what to do when a deploy or the database goes wrong.
The owner runs the production steps; CI and the server do the rest.

## How a release starts

1. A change lands on `master`.
2. GitHub Actions runs `checks` (guardrails, types, tests on `postgres:17`,
   backend and pages build), `secret scan`, `dependency audit`, then `image`.
3. `image` builds `backend/Dockerfile`'s `production` stage and pushes it to
   GHCR as both `:<sha>` and `:latest`. Nothing is built on the VPS.
4. After `/shipcheck` and a manual `pg_dump` backup, the owner triggers the
   manual `deploy` workflow (typing `deploy`), which calls Dokploy's deploy
   hook so Dokploy pulls the image and restarts the `nations` application.
5. The new container runs its pending migrations before it answers. A
   failed migration stops the start and leaves the previous version in place.

## Health checks

- `/api/live`: the server answers; no database, no outside service. Dokploy's
  own check.
- `/api/health`: the server and its database. The external uptime monitor
  watches `https://thenations.justvolpe.dev/api/health`; a `503` means the
  database is down or the server cannot reach it.

## Before a production deploy

1. Run `/shipcheck` and `/secreview` on the change.
2. Take a manual backup (the daily job is not enough for a release):
   `pg_dump` the `nations` database, encrypt it, and upload it with `rclone`.
3. Confirm the GHCR image for the commit exists.
4. Deploy in Dokploy. Keep `FailureAction: rollback` and `Order: stop-first` on
   the application.

## Rollback

1. In Dokploy, open the application's deployments and redeploy the previous
   image tag (`:<sha>`). The database is not rolled back automatically.
2. If only the application is broken, a previous image is enough. If a
   migration is the problem, restore the database (below) before starting the
   old image, because migrations are add-only and the old code ignores new
   tables but not a half-applied file (a failed file rolls itself back).
3. Check `/api/health`, then the landing page, then one members' page.

## Restore a scratch database

Never restore over the live database. Restore into a new database, check it,
then decide:

```bash
createdb -h <host> -U <owner> nations_restore
rclone copy gdrive:nations-backups/<file>.gpg /tmp/
gpg --decrypt /tmp/<file>.gpg | psql -h <host> -U <owner> -d nations_restore
psql -h <host> -U <owner> -d nations_restore -c "SELECT count(*) FROM people;"
```

Point a scratch Dokploy application at `nations_restore` to test it. Only the
owner deletes the scratch database afterwards.

## If the site is down

1. `/api/live` fails: the container is not running. Check Dokploy's logs and
   restart the application.
2. `/api/live` answers but `/api/health` is `503`: the database or its network
   is down. Check the `nations-db` service and `DATABASE_URL`.
3. Pages load but data is missing: check `CLASH_API_KEY` and the bot's tables.
   The public pages say live data is unavailable instead of guessing.
4. Login fails: check the provider settings and the exact redirect address
   (`/api/auth/<provider>/callback`).

## Secrets

Production secrets live only in Dokploy. They are never committed and never
put in a client bundle. `backend/.env.example` shows the names with
placeholders.
