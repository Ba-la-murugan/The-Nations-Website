-- Local Compose only. Applied to nations and nations_staging by `just db-setup`.
-- Mirrors T-P0-11's steps (schema site, the site's user, the revokes, search_path).
\set ON_ERROR_STOP on

SELECT 'CREATE ROLE nations_site LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nations_site')\gexec

-- Throwaway local password; the real one lives only in each setup's settings.
ALTER ROLE nations_site WITH LOGIN PASSWORD 'nations_site_local';

REVOKE CONNECT ON DATABASE :"db" FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

CREATE SCHEMA IF NOT EXISTS site AUTHORIZATION nations_site;
ALTER ROLE nations_site SET search_path = site;
ALTER ROLE nations_site IN DATABASE :"db" SET search_path = site;
GRANT CONNECT ON DATABASE :"db" TO nations_site;

-- Schema bot and the site user's grants there arrive with T-P6-00 (the bot's
-- column names are still unknown), then this file gains the mock rows.
