-- Migration 0002: Main website feature tables inside the "site" schema.
--
-- What this file creates:
-- - logins: links each person to their external sign-in accounts (one per provider).
-- - clash_accounts: proven Clash of Clans player tags owned by a person, storing
--   in-game name, Town Hall level, clan info, rank, and which account is primary
--   (at most one primary account per person).
-- - rosters: tracks when a leader locks a clan's player list and who locked it.
-- - roster_players: saved player tags and names for each locked clan roster.
-- - player_marks: leader notes marking a player in a clan as "flagged" or "handled".
-- - announcements: news posts written by leaders, with optional edit and soft-delete dates.
-- - help_posts: text-only Help Desk tickets created by members, with an auto-numbered
--   ticket ID and open/closed status.
-- - help_comments: replies on a Help Desk ticket, noting whether an admin wrote them.
-- - help_events: timeline of when a Help Desk ticket was closed or reopened and by whom.
-- - cwl_guide: maps each CWL league to the Town Hall levels allowed in that league.
-- - board_seen: remembers which CWL board states have already triggered alerts each month.
-- - cache: short-term saved JSON responses (such as Clash API clan data).
-- - change_record: audit log of important actions (who did what, when, and on which target).
-- - notification_settings: per-person on/off switches for each notification type.
-- - notification_events: prevents sending duplicate notifications for the same event.
-- - push_subscriptions: browser Web Push endpoints and keys for each user's devices.
-- - villages: saved Clash of Clans village snapshots for the upgrade tracker.
-- - village_items: individual buildings, heroes, and troops inside a saved village.
-- - plans: ordered upgrade queue steps for a saved village.

CREATE TABLE logins (
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('discord', 'google')),
  provider_user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, provider_user_id),
  UNIQUE (person_id, provider)
);

CREATE INDEX logins_person ON logins (person_id);

CREATE TABLE clash_accounts (
  tag text PRIMARY KEY,
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  proven_at timestamptz NOT NULL DEFAULT now(),
  name text,
  town_hall integer CHECK (town_hall IS NULL OR (town_hall BETWEEN 1 AND 100)),
  clan_tag text,
  clan_name text,
  rank text,
  refreshed_at timestamptz,
  primary_account boolean NOT NULL DEFAULT false,
  home_seen_at timestamptz,
  home_rank text
);

CREATE INDEX clash_accounts_person ON clash_accounts (person_id);
CREATE UNIQUE INDEX clash_accounts_one_primary ON clash_accounts (person_id) WHERE primary_account;

CREATE TABLE rosters (
  clan_tag text PRIMARY KEY,
  locked_at timestamptz NOT NULL DEFAULT now(),
  locked_by text REFERENCES people (id) ON DELETE SET NULL
);

CREATE TABLE roster_players (
  clan_tag text NOT NULL,
  player_tag text NOT NULL,
  name text NOT NULL,
  PRIMARY KEY (clan_tag, player_tag)
);

CREATE TABLE player_marks (
  clan_tag text NOT NULL,
  player_tag text NOT NULL,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('flagged', 'handled')),
  note text NOT NULL,
  by_person text REFERENCES people (id) ON DELETE SET NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (clan_tag, player_tag, kind)
);

CREATE TABLE announcements (
  id text PRIMARY KEY,
  title text NOT NULL,
  body text NOT NULL,
  author_id text REFERENCES people (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  removed_at timestamptz
);

CREATE INDEX announcements_live ON announcements (created_at DESC) WHERE removed_at IS NULL;

CREATE TABLE help_posts (
  id text PRIMARY KEY,
  number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  body text NOT NULL,
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  closed_at timestamptz
);

CREATE INDEX help_posts_person ON help_posts (person_id, created_at DESC);
CREATE INDEX help_posts_state ON help_posts (state, created_at DESC);

CREATE TABLE help_comments (
  id text PRIMARY KEY,
  post_id text NOT NULL REFERENCES help_posts (id) ON DELETE CASCADE,
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  body text NOT NULL,
  by_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz
);

CREATE INDEX help_comments_post ON help_comments (post_id, created_at);

CREATE TABLE help_events (
  id text PRIMARY KEY,
  post_id text NOT NULL REFERENCES help_posts (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('closed', 'reopened')),
  actor_id text REFERENCES people (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX help_events_post ON help_events (post_id, created_at);

CREATE TABLE cwl_guide (
  league text NOT NULL,
  town_hall integer NOT NULL CHECK (town_hall BETWEEN 1 AND 100),
  PRIMARY KEY (league, town_hall)
);

CREATE TABLE board_seen (
  month text NOT NULL,
  clan_tag text NOT NULL,
  state text NOT NULL,
  PRIMARY KEY (month, clan_tag)
);

CREATE TABLE cache (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE change_record (
  id text PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor_id text,
  action text NOT NULL,
  target text,
  fields text[] NOT NULL DEFAULT '{}'
);

CREATE INDEX change_record_at ON change_record (at DESC);

CREATE TABLE notification_settings (
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  kind text NOT NULL,
  on_value boolean NOT NULL DEFAULT true,
  PRIMARY KEY (person_id, kind)
);

CREATE TABLE notification_events (
  event_key text PRIMARY KEY,
  made_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE push_subscriptions (
  id text PRIMARY KEY,
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_success_at timestamptz,
  failures integer NOT NULL DEFAULT 0
);

CREATE TABLE villages (
  id text PRIMARY KEY,
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  tag text NOT NULL,
  town_hall integer NOT NULL,
  builder_hall integer NOT NULL DEFAULT 0,
  builders integer NOT NULL DEFAULT 1,
  game_data_version text NOT NULL,
  pasted_at timestamptz NOT NULL DEFAULT now(),
  time_cut integer NOT NULL DEFAULT 0 CHECK (time_cut BETWEEN 0 AND 50),
  UNIQUE (person_id, tag)
);

CREATE TABLE village_items (
  village_id text NOT NULL REFERENCES villages (id) ON DELETE CASCADE,
  item text NOT NULL,
  copy integer NOT NULL DEFAULT 1,
  level integer NOT NULL,
  upgrading_until timestamptz,
  PRIMARY KEY (village_id, item, copy)
);

CREATE TABLE plans (
  village_id text NOT NULL REFERENCES villages (id) ON DELETE CASCADE,
  queue text NOT NULL,
  position integer NOT NULL,
  item text NOT NULL,
  copy integer NOT NULL DEFAULT 1,
  target_level integer NOT NULL,
  PRIMARY KEY (village_id, queue, position)
);
