-- Migration 0005: Allow BAND login alongside Discord and Google.
--
-- What this file does:
-- - Replaces the old provider check rule on the "logins" table so users can
--   link and sign in with Discord, BAND, or Google accounts.

ALTER TABLE logins DROP CONSTRAINT IF EXISTS logins_provider_check;
ALTER TABLE logins ADD CONSTRAINT logins_provider_check
  CHECK (provider IN ('discord', 'band', 'google'));
