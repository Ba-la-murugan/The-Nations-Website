-- 0005: BAND replaces Google as the second login (T-P3-02). BAND's Open API
-- returns a user_key, which becomes the provider user ID. No route accepts
-- 'google' any more; the value stays allowed only so rows made before the
-- switch keep a valid constraint instead of failing this migration.

ALTER TABLE logins DROP CONSTRAINT IF EXISTS logins_provider_check;
ALTER TABLE logins ADD CONSTRAINT logins_provider_check
  CHECK (provider IN ('discord', 'band', 'google'));
