# The Nations Website

The website for The Nations clan family: public pages, live clan data, member
logins, the CWL tools and the leaders' area.

The site is one Node.js server that answers `/api/` and serves the built React
pages from the same address, plus a Postgres database.

## What is in the repository today

| Part | State |
|---|---|
| `backend/` | Node.js Hono API & static server, PostgreSQL migrations (`site` schema + limited `bot` access), OAuth/Passkey auth, Web Push, scheduled cleanup & account refresh |
| `frontend/` | React 19, Vite, TypeScript, Tailwind 4 pages, dashboard workspace, PWA & Service Worker |
| `db/local/` | The SQL that `just db-setup` runs on the PC |
| `.github/` | The checks on every push and the production image build |
| `docs/` | Public documentation for this repository |

## Requirements

- Docker Desktop (Compose v2)
- [just](https://github.com/casey/just) (a small command runner; the recipes are in `justfile`)
- Node.js 26.13.1 (`.node-version`) only if you run the folders without Docker

## Quick start on the PC

```powershell
just db-setup   # create the local databases, schema and site user
just dev        # start db, backend and frontend, and follow saved changes
```

Then open:

- pages: <http://127.0.0.1:5173> (Vite dev server, proxying `/api/` to the backend)
- API: <http://127.0.0.1:8787/api/live>

Ctrl+C stops all three services. Compose reports exit code 1 on that stop; it is
its normal shutdown, not an error.

## Recipes

| Recipe | What it does |
|---|---|
| `just up` | Start in the background, reusing existing containers and images (builds only a missing image) |
| `just dev` | Start with file watching and follow the logs |
| `just down` | Stop this project's containers and network; images and the database volume stay |
| `just build` | Build this project's Docker images without starting anything |
| `just rebuild` | Rebuild the images, then start in the background |
| `just test` | Run the tests in both folders inside their containers, against the current source |
| `just lint` | Type checks in both folders inside their containers |
| `just build-pages` | Production build of the pages inside the frontend container |
| `just db-setup` | Create `nations`, `nations_staging` and `nations_test`, schema `site`, the site user and the revokes |
| `just logs` | Follow the containers' logs |

Every container, image, network and volume is named `nations-site...` because
`compose.yaml` sets the Compose project name.

## Running without Docker

```powershell
npm ci --prefix frontend
npm ci --prefix backend
npm test --prefix frontend
npm test --prefix backend
```

The backend needs a Postgres database and these settings:

| Setting | Needed | Meaning |
|---|---|---|
| `DATABASE_URL` | yes | The Postgres address, `postgres://user:password@host:5432/database`. There is no default |
| `PUBLIC_URL` | in production | The site's canonical HTTPS origin (e.g. `https://thenations.justvolpe.dev`), used for OAuth callbacks, Passkeys, and `Origin` CSRF checks |
| `TEST_DATABASE_URL` | for tests | A second, empty database the tests may write to |
| `PORT` | no | The port to listen on; default `8787` |
| `HOST` | no | The address to listen on; default `0.0.0.0` |
| `PAGES_DIR` | no | The folder holding the built pages; default `public` |
| `NODE_ENV` | no | `production` makes the server refuse to start without the built pages |

`backend/.env.example` lists the same names with placeholders. The server reads
the environment directly, so a `.env` file is only read when you ask Node to
read it (`node --env-file=.env`). Never commit a real `.env`: it is ignored by
Git for a reason.

## Tests

`just test` runs both folders. The backend keeps its settings, error shapes,
input rules, rate limits, migrations, clean-up and page serving under test; the
rate-limit and migration tests write to `TEST_DATABASE_URL`, so they need the
database that `just db-setup` creates.

## Deploying

- Every push to `master` runs the checks, the secret scan, the dependency audit
  and then builds the production image to GHCR (GitHub's container registry).
- A production deploy is started by hand from the `deploy` workflow, and only
  after the release checks and a fresh database backup. See [`docs/ci.md`](docs/ci.md).
- Nothing is built on the server: it pulls the image and restarts.

## Security

- No secret is in the repository; local settings live in your shell or in a
  `.env` file you never commit.
- The server sends a strict Content-Security-Policy, refuses framing, sets HSTS,
  `nosniff`, a referrer policy and a permissions policy on every answer.
- API answers are never cached, and the API owns `/api/` before the pages.
- Errors give the client a short message and a request ID; details stay in the log.

## Documentation

Public docs live in [`docs/`](docs/README.md).
