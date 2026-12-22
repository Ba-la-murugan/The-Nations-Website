-- Migration 0006: Passkeys (WebAuthn) tables for passwordless sign-in.
-- No emails or passwords are stored anywhere in these tables.
--
-- What this file creates:
-- - passkeys: stores each user's registered device passkeys (credential ID,
--   owner person_id, friendly device name, public key bytes, signature counter,
--   device type, backup status, transport hints, creation time, and last-used time).
--   Deleted automatically if the person deletes their account.
-- - passkeys_person: fast index for listing a user's passkeys newest-first.
-- - passkey_challenges: short-lived, single-use challenge tokens (stored as hashes)
--   used while registering a new passkey or signing in with an existing passkey.
--   Deleted automatically when expired or when the person is deleted.
-- - passkey_challenges_expiry: fast index for cleaning up expired challenges daily.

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
