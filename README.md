# The Nations

Public pages, live clan data, member logins, CWL tools, and the leaders' area for The Nations Clash of Clans clan family.

One Node.js server answers `/api/` and serves the built React pages from the same address, backed by PostgreSQL 17.

## What is inside

- Public pages with live clan data: home, clan directory, updates, family rules, and guides. Live numbers only count as live when the game data is fresh, otherwise the page shows when it was last updated.
- Sign-in with Discord, Google, BAND, or a passkey. Passkeys and account linking are protected with recent-login and origin checks.
- Tools for members and leaders: CWL board, base links, and the Which Clan guide; leaders' announcements and roster tools; reps' weights link and last 10 wars; a text-only Help Desk; and role-based admin tools.
- Notifications with header bell sync, optional encrypted Web Push, and an installable app behavior (PWA) with an offline fallback page.

## Quick start

You need Docker Desktop with Compose v2 and [just](https://github.com/casey/just).

```powershell
just db-setup
just dev
```

Then open <http://127.0.0.1:5173> for the pages and <http://127.0.0.1:8787/api/live> to check the API. Press Ctrl+C to stop; Compose reporting exit code 1 on that stop is its normal shutdown.

Run `just test` for both test suites (run `just db-setup` first, the database tests need it) and `just lint` for the security guardrails plus type checks. Full steps are in [Local setup](docs/local-setup.md).

## Documentation

Full documentation lives in [docs/](docs/README.md):

- [Pages and API](docs/features.md): every page and API group, and the settings each part needs
- [Local setup](docs/local-setup.md): running the site on the PC, everyday commands, and running without Docker
- [The server](docs/server.md): settings, endpoints, headers, caching, and rate limits
- [The database](docs/database.md): schemas, local SQL, migrations, and backups
- [The build and checks](docs/ci.md): what GitHub runs on every push
- [Deploying and recovering](docs/deploy.md): releases, rollback, health checks, and restores
