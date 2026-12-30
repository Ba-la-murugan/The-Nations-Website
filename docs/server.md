# The server

One Node.js process answers `/api/` and serves the built React pages from the
same address.

## Startup order

1. Read and check the settings. A missing or malformed value stops the start.
2. In production, refuse to start when the built pages are missing from
   `PAGES_DIR`.
3. Connect to Postgres and apply the pending migrations. A failed migration
   stops the start.
4. Start the scheduled job (it runs the daily clean-up), then listen on
   `HOST:PORT`.

## Settings

| Name | Needed | Default | Notes |
|---|---|---|---|
| `DATABASE_URL` | yes | none | Must be a `postgres://` or `postgresql://` address with a host |
| `PUBLIC_URL` | in production | unset | Canonical `https://` origin (no path); turns on `Origin` CSRF checks and OAuth/Passkey origin binding |
| `PORT` | no | `8787` | A whole number from 1 to 65535 |
| `HOST` | no | `0.0.0.0` | |
| `PAGES_DIR` | no | `public` | The built pages; the production image sets `/app/public` |
| `NODE_ENV` | no | unset | `production` requires `PUBLIC_URL` (`https://`) and the built pages |
| `TEST_DATABASE_URL` | tests only | none | The tests' own empty database |

## Endpoints

| Address | Answer |
|---|---|
| `GET /api/live` | `{"status":"ok"}` when the process is up |
| `GET /api/health` | `{"status":"ok"}` after a database round trip; `{"status":"problem"}` with 503 when the database does not answer |
| anything else under `/api/` | A plain 404 with a request ID |

Every answer carries an `X-Request-Id` header, and an error repeats the ID in
its body, so a report can be matched to a log line. Unknown addresses never
return a stack trace or a database message.

## Pages

- `/api/` is answered first; the pages never shadow it.
- A request for a real file is served from `PAGES_DIR`.
- An unknown page address returns `index.html`, so the app can route it.
- A missing file under `/assets/` stays a 404 instead of returning the app.
- Without `PAGES_DIR` the API still runs; that is what the PC setup needs,
  because Vite serves the pages there.

## Headers on every answer

```text
Content-Security-Policy: default-src 'self'; ... frame-ancestors 'none'; object-src 'none'
X-Frame-Options: DENY
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

The policy allows pictures from Discord's and BAND's picture hosts and frames
from `docs.google.com` only (the CWL results sheet). Nothing else is allowed.

## Caching

| What | Cache |
|---|---|
| `/api/` answers | `no-store` |
| Files under `/assets/` (their names carry a hash) | One year, immutable |
| Other pages and files | Re-checked every time |

## Rate limits and errors

- Requests are counted per client address in Postgres, 120 a minute. Over the
  limit the answer is 429 with a short message.
- `/api/live` and `/api/health` are left out of the counter on purpose: a health
  check must answer even when the database is down.
- If the counter cannot be read, the request is allowed and the failure is
  logged; a broken counter must not take the API down.
- Errors are short for the client and detailed only in the log.
