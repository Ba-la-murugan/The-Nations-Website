# The Nations

Public pages, live clan data, member logins, CWL tools, and the leaders' area for The Nations Clash of Clans clan family.

One Node.js server answers `/api/` and serves the built React pages from the same address, backed by PostgreSQL 17.

## Documentation

Full documentation lives in [docs/](docs/README.md): every page and API group, local setup, server settings, database, build and checks, and deploying and recovering.

## Quick start

```powershell
just db-setup
just dev
```

Then open <http://127.0.0.1:5173>. Full steps are in [Local setup](docs/local-setup.md).
