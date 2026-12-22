-- Local PC Docker setup only. Run on both "nations" and "nations_staging" by `just db-setup`.
--
-- What this file does, in order:
-- 1. Site database user and schema:
--    - Creates the "nations_site" database login if it does not exist yet,
--      and gives it a throwaway local-only password.
--    - Removes default public access to the database and default schema so only
--      approved users can connect or create tables.
--    - Creates the "site" schema owned by "nations_site", sets "site" as its
--      default search path, and grants it permission to connect to the database.
-- 2. Shared "bot" schema and tables (mirrors the Discord bot database):
--    - bot.texts: custom reply texts that leaders can edit from the website.
--    - bot.settings: bot configuration values, including the contract version.
--    - bot.board: live CWL clan list with league, filled/total spots, status,
--      and month (YYYY-MM).
--    - bot.text_defaults: built-in fallback texts synced from the bot.
--    - bot.command_names: list of bot commands, aliases, access level, and help text.
--    - bot.commands: custom leader-created bot commands (lowercase names, up to 2000 chars).
-- 3. Least-privilege permissions on the "bot" schema for "nations_site":
--    - Allows reading all six bot tables.
--    - Allows adding, editing, and deleting rows ONLY in bot.texts and bot.commands.
--    - Blocks writing to bot.settings, bot.board, bot.text_defaults, and bot.command_names,
--      and blocks creating new tables in the bot schema.
-- 4. Local sample data (safe to run more than once; existing rows are kept):
--    - Sets bot.settings.site_contract to '1' so the website knows the bot schema matches.
--    - Inserts default bot texts, command descriptions, and three sample CWL clans
--      for local testing on your PC.

\set ON_ERROR_STOP on

SELECT 'CREATE ROLE nations_site LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nations_site')\gexec

ALTER ROLE nations_site WITH LOGIN PASSWORD 'nations_site_local';

REVOKE CONNECT ON DATABASE :"db" FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

CREATE SCHEMA IF NOT EXISTS site AUTHORIZATION nations_site;
ALTER ROLE nations_site SET search_path = site;
ALTER ROLE nations_site IN DATABASE :"db" SET search_path = site;
GRANT CONNECT ON DATABASE :"db" TO nations_site;

CREATE SCHEMA IF NOT EXISTS bot;

CREATE TABLE IF NOT EXISTS bot.texts (
  name             TEXT PRIMARY KEY,
  value            TEXT NOT NULL,
  updated_by       BIGINT NOT NULL DEFAULT 0,
  updated_by_actor TEXT,
  updated_at       TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS bot.settings (
  name       TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_by BIGINT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS bot.board (
  tag        TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  league     TEXT NOT NULL,
  filled     INTEGER NOT NULL CHECK (filled >= 0),
  spots      INTEGER NOT NULL CHECK (spots >= 0),
  state      TEXT NOT NULL,
  cwl_month  TEXT NOT NULL CHECK (cwl_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  sort_order INTEGER NOT NULL DEFAULT 0,
  checked_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS bot.text_defaults (
  name      TEXT PRIMARY KEY,
  value     TEXT NOT NULL,
  synced_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS bot.command_names (
  name        TEXT PRIMARY KEY,
  aliases     TEXT NOT NULL DEFAULT '',
  access      TEXT NOT NULL CHECK (access IN ('public', 'admin')),
  description TEXT NOT NULL,
  synced_at   TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS bot.commands (
  name       TEXT PRIMARY KEY CHECK (name ~ '^[a-z0-9_]{1,32}$'),
  value      TEXT NOT NULL CHECK (length(value) > 0 AND length(value) <= 2000),
  updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

GRANT USAGE ON SCHEMA bot TO nations_site;
GRANT SELECT ON bot.settings, bot.texts, bot.board, bot.text_defaults, bot.command_names, bot.commands TO nations_site;
GRANT INSERT, UPDATE, DELETE ON bot.texts, bot.commands TO nations_site;
REVOKE INSERT, UPDATE, DELETE ON bot.settings, bot.board, bot.text_defaults, bot.command_names FROM nations_site;
REVOKE CREATE ON SCHEMA bot FROM nations_site;

INSERT INTO bot.settings (name, value, updated_by, updated_at)
VALUES ('site_contract', '1', 0, now())
ON CONFLICT (name) DO NOTHING;

INSERT INTO bot.text_defaults (name, value, synced_at) VALUES
  ('help', 'Use !cwlclans for open CWL clans, !fwa for FWA info, or !cwlrules for the CWL rules.', now()),
  ('cwl', 'CWL sign-ups open on the 1st of each month. Check !cwlclans for open spots.', now()),
  ('clans', 'The Nations runs six FWA home clans and CWL satellite clans.', now()),
  ('cwlrules', 'Join an open CWL clan matching your Town Hall, do all attacks, and return home after CWL.', now()),
  ('bonus', 'CWL bonuses are awarded by clan leaders based on stars and participation.', now()),
  ('fwa', 'Keep an active FWA war base at all times and follow war mail.', now()),
  ('th18', 'https://link.clashofclans.com/en?action=OpenLayout&id=TH18%3AWB%3AAAAAFQAAAAJ_mock_th18', now()),
  ('th17', 'https://link.clashofclans.com/en?action=OpenLayout&id=TH17%3AWB%3AAAAAFQAAAAJ_mock_th17', now()),
  ('th16', 'https://link.clashofclans.com/en?action=OpenLayout&id=TH16%3AWB%3AAAAAFQAAAAJ_mock_th16', now())
ON CONFLICT (name) DO NOTHING;

INSERT INTO bot.command_names (name, aliases, access, description, synced_at) VALUES
  ('help', '', 'public', 'Show the help message.', now()),
  ('cwlclans', 'cwlboard', 'public', 'Show the live CWL board.', now()),
  ('cwl', '', 'public', 'Show CWL information.', now()),
  ('cwlrules', '', 'public', 'Show CWL rules and battle directions.', now()),
  ('fwa', '', 'public', 'Show FWA information.', now()),
  ('settext', '', 'admin', 'Update a bot reply text.', now())
ON CONFLICT (name) DO NOTHING;

INSERT INTO bot.board (tag, name, league, filled, spots, state, cwl_month, sort_order, checked_at) VALUES
  ('#MOCKM1A', 'Nations M1 Alpha', 'Master 1', 26, 30, 'open', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM'), 1, now()),
  ('#MOCKM2A', 'Nations M2 Bravo', 'Master 2', 30, 30, 'full', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM'), 2, now()),
  ('#MOCKM3A', 'Nations M3 Charlie', 'Master 3', 18, 30, 'open', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM'), 3, now())
ON CONFLICT (tag) DO NOTHING;
