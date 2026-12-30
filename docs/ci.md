# The build and the checks

## On every push and pull request

The `ci` workflow runs five jobs:

| Job | What it does |
|---|---|
| `checks` | Starts Postgres 17.12, prepares the same databases `just db-setup` makes, installs both folders, runs static security guardrails, type checks them, runs the tests and builds both folders |
| `secret scan` | Runs gitleaks over the whole history |
| `dependency audit` | `npm audit` for the production dependencies of both folders; high and above fails |
| `verify production image build` | On pull requests, verifies `backend/Dockerfile` (`production` target) builds cleanly |
| `image` | On a push to `master` only, after the three checks pass: builds the production image and pushes it to GHCR |

Actions are pinned to a commit SHA, not a moving tag. The Node version comes
from `.node-version`.

## The production image

`backend/Dockerfile` builds from the repository root and has four stages:

| Stage | Use |
|---|---|
| `deps` | The backend's production packages |
| `pages` | Builds the React pages with Vite |
| `dev` | What `just dev` runs |
| `production` | The server plus the built pages in `/app/public`; runs as the `node` user |

The image carries no `.env`, key or certificate. The server refuses to start
without `DATABASE_URL` and, in production, without `PUBLIC_URL` (`https://`) and
the built pages.

## Deploying

The `deploy` workflow is started by hand on `master` and only does anything when the
confirmation input is exactly `deploy`. It asks Dokploy to pull the new image
and restart the app. Production deploys happen only after the release checks and
a fresh database backup. Every image is tagged with its commit, so an earlier
one can be deployed again if a release goes wrong.

Nothing is built on the server.
