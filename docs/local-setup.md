# Local setup

The site runs on the PC in Docker. Nothing here runs on the production server.

## What you need

- Docker Desktop with Compose v2
- [just](https://github.com/casey/just)
- Node.js at the version in `.node-version` (currently 26.15.1), only if you run the folders without Docker
- Ports 5173 and 8787 free on `127.0.0.1`

## First run

```powershell
just db-setup   # create nations, nations_staging, nations_test and schema site
just dev        # start db, backend and frontend with file watching
```

- Pages: <http://127.0.0.1:5173>
- API: <http://127.0.0.1:8787/api/live>

`just dev` runs `docker compose up --watch`: a saved change in
`frontend/src/` or `backend/src/` shows without a restart, and a change to a
`package*.json` rebuilds that service.

Ctrl+C stops all three services. Compose then exits with code 1; that is its
normal shutdown.

## Everyday commands

| Command | Use |
|---|---|
| `just up` | Start in the background without rebuilding |
| `just dev` | Start with watching and logs |
| `just logs` | Follow the logs of a running stack |
| `just test` | Tests in both folders, against the source on disk. Run `just db-setup` first: the database tests need `nations_test` |
| `just lint` | Security guardrails, then type checks in both folders |
| `just build` | Build the Docker images without starting anything |
| `just build-pages` | Production build of the React pages |
| `just rebuild` | Rebuild the images, then start in the background |
| `just down` | Stop the containers; the database volume stays |

Compose sets the project name to `nations-site`, so every container, image, and network of this stack starts with that prefix.

## The three services

| Service | What it runs | Address on the PC |
|---|---|---|
| `db` | Postgres 17.12, database `nations` | not published |
| `backend` | The Node server in watch mode | `127.0.0.1:8787` |
| `frontend` | Vite dev server, sending `/api/` to the backend | `127.0.0.1:5173` |

The backend waits for the database's health check before it starts.

## Settings

Compose passes the backend its database address directly, and it also reads
`backend/.env` when that file exists, so `just dev` picks up the optional keys
and links (`CLASH_API_KEY`, the login apps, the push keys, the three links).
Start from `backend/.env.example`, fill in your own values, and keep the file
out of Git (it is ignored already). To run the backend without Docker, give the
same file to Node with `--env-file=.env`.

## Running without Docker

```powershell
npm ci --prefix frontend
npm ci --prefix backend
npm test --prefix frontend
npm test --prefix backend
```

The backend needs a Postgres database and its settings (see
[The server](server.md)). `DATABASE_URL` has no default, and
`TEST_DATABASE_URL` is needed for the database tests. The server reads the
environment directly: a `.env` file is only read when you pass it with
`--env-file=.env`. Never commit a real `.env` file; it is ignored already.

## Resetting local data

The database lives in the `nations-site_nations-db-data` volume, so
`just down` keeps it. To start from an empty database, remove that volume
yourself with Docker Desktop or `docker volume rm`, then run `just db-setup`
again. Removing a volume deletes its data, so do it on purpose.
