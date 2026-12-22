-- 0006: Passkeys (WebAuthn) for passwordless backup/primary sign-in.
-- Public keys and one-time challenges only; no emails or passwords stored.

CREATE TABLE passkeys (
  id text PRIMARY KEY,
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  label text NOT NULL,
  public_key bytea NOT NULL,
  counter bigint NOT NULL DEFAULT 0,
  device_type text NOT NULL,
  backed_up boolean NOT NULL DEFAULT false,
  transports text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

CREATE INDEX passkeys_person ON passkeys (person_id, created_at DESC);

CREATE TABLE passkey_challenges (
  id_hash text PRIMARY KEY,
  challenge text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('register', 'login')),
  person_id text REFERENCES people (id) ON DELETE CASCADE,
  label text,
  expires_at timestamptz NOT NULL
);

CREATE INDEX passkey_challenges_expiry ON passkey_challenges (expires_at);
