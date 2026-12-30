# Security Posture

## Enforced structurally
- **Route authorization (`backend/src/access.ts`, `backend/src/http/routes.ts`):** Every `/api/*` endpoint must declare an access level in `ACCESS` through `defineRoute()` or the server refuses to start. Live roles and game-derived member levels are re-read from PostgreSQL on every request; admin routes use role-based `admin` / `owner` checks (no Discord 2FA login gate); unauthorized hidden/admin routes return `404`.
- **Scoped personal data (`backend/src/db.ts` `forPerson`, SQL ownership clauses):** Every query touching personal rows (`logins`, `passkeys`, `clash_accounts`, `notifications`, `notification_settings`, `push_subscriptions`, `help_posts`, `help_comments`) scopes by `person_id` in SQL itself (`0 rows -> 404`), and `deliverQueued()` enforces `s.person_id = n.person_id`.
- **Bot schema boundary (`backend/src/data/botdb.ts`):** Only `botdb.ts` touches schema `bot`, checking `site_contract = '1'` before every read/write and writing only `bot.texts` and `bot.commands` when `BOT_WRITES` is enabled.
- **Strict input validation (`backend/src/http/body.ts`, `backend/src/http/validate.ts`):** Streaming byte caps (`16 KB` default, `64 KB` Help Desk), `Content-Type: application/json` enforcement (`415`), prototype-key rejection (`__proto__`, `constructor`, `prototype`), and strict unknown-field rejection (`400`) via `Object.hasOwn`.
- **Sessions, OAuth & Passkeys (`backend/src/auth/*`):** 256-bit CSPRNG opaque session tokens stored SHA-256 hashed at rest in `__Host-tn_session` (`HttpOnly; Secure; SameSite=Lax`), rotated on login, with 30-day idle and 90-day absolute expiry. Discord and Google OAuth enforce `state` + `S256` PKCE; BAND OAuth binds single-use attempt cookies with same-origin start enforcement and active-session link verification.
- **CSRF, CSP & Headers (`backend/src/app.ts`):** CORS is disabled (same-origin architecture); mutating `/api/*` calls enforce exact `Origin` match against `PUBLIC_URL` (required over `https://` in production); strict `Content-Security-Policy` with zero `'unsafe-inline'` or `'unsafe-eval'`.
- **Outbound HTTP & SSRF (`backend/src/push.ts`, `backend/src/clash/client.ts`, `backend/src/auth/oauth.ts`):** Web Push endpoints enforce an `https:` host allowlist with no custom ports or credentials at both write time and send time (`redirect: 'error'`, 10s timeout). Clash API calls go strictly through `https://cocproxy.royaleapi.dev/v1` with encoded tags, 10s timeouts, and 1 MB response caps.
- **Static guardrails & CI (`.github/workflows/ci.yml`, `backend/scripts/security-guardrails.mjs`):** Automated guardrail scan, TypeScript checks, integration/negative-authz suite against PostgreSQL 17, Gitleaks secret scanning, `npm audit`, pinned dependency versions, and SHA-pinned GitHub Actions.

## Enforced by review
- Multi-step business logic, optimistic concurrency (`currentRole` / `currentMark` / Help Desk `state`), and transactional row locks (`FOR UPDATE`) on account/login unlinking and per-user quotas.
- Any changes in `backend/src/auth/`, `backend/src/push.ts`, `backend/src/access.ts`, or `backend/migrations/`.

## Known gaps (tracked honestly)
- [ ] Admin Discord 2FA enforcement was intentionally removed for v1; admins should register a hardware/platform Passkey and protect linked OAuth accounts with provider MFA.
- [ ] Upgrade Tracker (`/api/me/villages*`) is currently stubbed (`503 tracker-unavailable`) pending official game item data source.
- [ ] Production VPS infrastructure controls (firewall, `nations-db` network isolation, off-VPS encrypted Google Drive `pg_dump` restore verification, and external `/api/health` uptime alerting) must be verified by the owner before first production deploy.

## Reporting a vulnerability
Please report security issues privately via [GitHub Security Advisories](https://github.com/Ba-la-murugan/The-Nations-Website/security/advisories/new) (also listed in `/.well-known/security.txt`) rather than opening a public GitHub issue or posting in public clan chat.
