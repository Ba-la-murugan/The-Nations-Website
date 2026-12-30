# Pages and API

What the site serves today, and the settings each part needs.

## Pages

Public, no account:

| Page | Address |
|---|---|
| Landing | `/` |
| About | `/about` |
| Clan directory | `/clans` |
| Updates (announcements) | `/updates` (legacy `/pulse` redirects) |
| Family Rules | `/family-rules` (legacy `/code` redirects) |
| About FWA | `/about-fwa` (legacy `/fwa` redirects) |
| Rules overview and guides | `/rules`, `/rules/how-to-join`, `/rules/cwl-rules`, `/rules/monthly-cwl-schedule`, `/rules/faq` |
| Terms and privacy | `/terms-of-use`, `/privacy-policy` (legacy `/terms`, `/privacy` redirect) |
| BAND group short link | `/band` (`302` redirect to The Nations BAND group) |
| Log in | `/login` (Discord, Google, BAND, and device passkeys) |

Members and above: `/cwl`, `/cwl/which-clan`, `/bases`, `/rules/bot-commands`. A visitor or a Guest
sees the members' notice instead.

Signed in: `/app` (dashboard), `/app/profile`, `/app/upgrades`, `/app/notifications`,
`/app/help` and `/app/help/<number>`.

Co-Leaders and above: `/app/leaders/announcements`, `/app/leaders/players`.

Reps: `/app/reps/wars`.

CWL team: `/app/cwl-team/bot`, `/app/cwl-team/which-clan`,
`/app/cwl-team/results`.

Admins (role-based `admin` / `owner` access, no Discord 2FA login gate): `/app/admin/users`, `/app/admin/roles`, `/app/admin/help`,
`/app/admin/record`, `/app/admin/health`.

Every page is one React app. The Node server answers `/api/*` first, then
serves the built files and the page fallback.

## API

| Group | Examples |
|---|---|
| Health | `GET /api/live`, `GET /api/health` |
| Public data | `GET /api/public/overview`, `/api/public/clans`, `/api/public/pulse` |
| Session | `GET /api/me`, Discord / Google / BAND OAuth login starts (`POST`/`GET`) and callbacks, Passkey sign-in, log out |
| Profile | Clash accounts, linked logins, device passkeys, account deletion |
| Notifications | List, mark read, settings, push subscription |
| Leaders | Announcements, rosters, player marks |
| Reps | Clan Weights link, last ten wars |
| Help Desk | Posts, comments, post edit, and admin close/reopen in the UI (comment edit and admin post/comment removal also have API routes) |
| CWL team | Bot page, the Which clan rule, results link |
| Admin | Users, roles, end sessions/access, the change record, health |

Every address declares its level in `backend/src/access.ts`; an address with no
level does not load.

## Settings

Required:

- `DATABASE_URL`: the Postgres address.
- `PUBLIC_URL` (required in production): the site's own `https://` origin. Every mutating request must carry a matching `Origin` header.

Optional; each answers "not set up yet" without it:

- `CLASH_API_KEY`: the RoyaleAPI proxy key for live clan data.
- `HOME_CLAN_TAGS`: comma-separated clan tags; defaults to the six home clans.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `BAND_CLIENT_ID` / `BAND_CLIENT_SECRET`, and `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET`: OAuth logins (both ID and secret must be set together).
- `CLAN_WEIGHTS_LINK`, `WAR_WEIGHTS_LINK`, `RESULTS_VIEW_URL`: the three `https://` links (`RESULTS_VIEW_URL` uses `docs.google.com`).
- `BOT_WRITES`: `on` only when the bot page may write to schema `bot`.
- `PUSH_PUBLIC_KEY`, `PUSH_PRIVATE_KEY`, `PUSH_SUBJECT`: Web Push VAPID keys.

No setting is committed. `backend/.env.example` holds placeholders only.
