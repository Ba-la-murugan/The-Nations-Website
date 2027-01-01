# Documentation

Public documentation for this repository. Everything here describes what the
code does today.

## Repository layout

| Folder | What it holds |
|---|---|
| `backend/` | Node.js API and server (Hono), PostgreSQL migrations, sign-in, push, scheduled jobs |
| `frontend/` | React pages, dashboard, and the installable app (PWA) |
| `db/local/` | Local database setup SQL that `just db-setup` runs on the PC |
| `.github/` | CI workflows and the production image build |
| `docs/` | This documentation |

## Pages in this documentation

| Page | What it covers |
|---|---|
| [Pages and API](features.md) | Every page and API group, and the settings it needs |
| [Local setup](local-setup.md) | Running the site on the PC with Docker |
| [The server](server.md) | Settings, endpoints, headers, caching and startup checks |
| [The database](database.md) | Schemas, local SQL, migrations and the test database |
| [The build and checks](ci.md) | What GitHub runs on every push, and how a deploy starts |
| [Deploying and recovering](deploy.md) | Release, rollback, health checks and a scratch restore |

More pages are added as the features land.
