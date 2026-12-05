# Pages and API

What the site serves today, and the settings each part needs. The exact
behaviour is in `dev docs/SPECS.md`; this page is the short public version.

## Pages

Public, no account:

| Page | Address |
|---|---|
| Landing | `/` |
| About | `/about` |
| Clan directory | `/clans` |
| Pulse (announcements) | `/pulse` |
| Code of the Nations | `/code` |
| FWA | `/fwa` |
| Docs home and pages | `/docs`, `/docs/how-to-join`, `/docs/cwl-rules`, `/docs/how-cwl-works`, `/docs/faq` |
| Terms and privacy | `/terms`, `/privacy` |
| Log in | `/login` |

Members and above: `/cwl`, `/cwl/which-clan`, `/bases`. A visitor or a Guest
sees the members' notice instead.

Signed in: `/app` (dashboard), `/app/profile`, `/app/notifications`,
`/app/help` and `/app/help/<number>`.

Co-Leaders and above: `/app/leaders/announcements`, `/app/leaders/players`.

Reps: `/app/reps/wars`.

CWL team: `/app/cwl-team/bot`, `/app/cwl-team/which-clan`,
`/app/cwl-team/results`.

Admins (with Discord two-factor authentication): `/app/admin/users`,
`/app/admin/roles`, `/app/admin/help`, `/app/admin/record`,
`/app/admin/health`.

Every page is one React app. The Node server answers `/api/*` first, then
serves the built files and the page fallback.

## API

| Group | Examples |
|---|---|
| Health | `GET /api/live`, `GET /api/health` |
| Public data | `GET /api/public/overview`, `/api/public/clans`, `/api/public/pulse` |
| Session | `GET /api/me`, the two login starts and callbacks, log out |
| Profile | Clash accounts, logins, account deletion |
| Notifications | List, mark read, settings, push subscription |
| Leaders | Announcements, rosters, player marks |
| Reps | Clan Weights link, last ten wars |
| Help Desk | Posts, comments, edit, admin close/reopen |
| CWL team | Bot page, the Which clan rule, results link |
| Admin | Users, roles, the change record, health |

Every address declares its level in `backend/src/access.ts`; an address with no
level does not load.

## Settings

Required:

- `DATABASE_URL`: the Postgres address.

Optional; each answers "not set up yet" without it:

- `CLASH_API_KEY`: the RoyaleAPI proxy key for live clan data.
- `HOME_CLAN_TAGS`: comma-separated clan tags; defaults to the six home clans.
- `PUBLIC_URL`: the site's own address. When set, every change must carry a
  matching `Origin` header. Production always sets it.
- `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` and
  `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`: logins.
- `CLAN_WEIGHTS_LINK`, `WAR_WEIGHTS_LINK`, `RESULTS_VIEW_URL`: the three link
  buttons, each `https://`.
- `BOT_WRITES`: `on` only when the bot page may write to schema `bot`.
- `PUSH_PUBLIC_KEY`, `PUSH_PRIVATE_KEY`, `PUSH_SUBJECT`: Web Push.

No setting is committed. `backend/.env.example` holds placeholders only.
