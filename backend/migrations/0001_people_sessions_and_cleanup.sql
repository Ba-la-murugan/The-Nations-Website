-- Migration 0001: Core user, session, login, rate-limit, and notification tables.
-- All tables live inside the "site" schema (the site user's default search path).
--
-- What this file creates:
-- - people: each registered user's display name, profile picture, site role
--   (none, rep, admin, or owner), and CWL team flag. A unique rule allows at most
--   one owner across the whole site.
-- - sessions: active sign-in sessions stored as hashed tokens (never raw tokens),
--   tracking which login provider was used, Discord 2FA status, idle timeout, and
--   maximum expiry time. Deleted automatically if the person is deleted.
-- - login_attempts: short-lived, one-time login/linking checks (state, PKCE verifier,
--   and return path) cleaned up automatically after they expire.
-- - rate_limits: per-IP and per-action request counters grouped by time window
--   to stop spam and brute-force attempts.
-- - notifications: in-app alerts for each person (message, optional link, read status),
--   indexed newest-first per person and deleted automatically if the person is deleted.

CREATE TABLE people (
  id text PRIMARY KEY,
  display_name text NOT NULL,
  picture_url text,
  role text NOT NULL DEFAULT 'none' CHECK (role IN ('none', 'rep', 'admin', 'owner')),
  cwl_member boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX people_one_owner ON people (role) WHERE role = 'owner';

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  provider text NOT NULL,
  discord_two_factor boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  idle_expires_at timestamptz NOT NULL
);

CREATE INDEX sessions_person ON sessions (person_id);
CREATE INDEX sessions_expiry ON sessions (expires_at, idle_expires_at);

CREATE TABLE login_attempts (
  id_hash text PRIMARY KEY,
  provider text NOT NULL,
  state text,
  pkce_verifier text,
  nonce text,
  purpose text NOT NULL,
  person_id text REFERENCES people (id) ON DELETE SET NULL,
  return_path text,
  expires_at timestamptz NOT NULL
);

CREATE INDEX login_attempts_expiry ON login_attempts (expires_at);

CREATE TABLE rate_limits (
  key text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

CREATE INDEX rate_limits_window ON rate_limits (window_start);

CREATE TABLE notifications (
  id text PRIMARY KEY,
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  kind text NOT NULL,
  body text NOT NULL,
  link text,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX notifications_person_created ON notifications (person_id, created_at DESC);
