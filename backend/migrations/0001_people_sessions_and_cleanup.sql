-- 0001: the tables the daily clean-up (DEC-17) and the login work need first.
-- No schema name anywhere: the site user's search_path is `site` (S18, DEC-28).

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
