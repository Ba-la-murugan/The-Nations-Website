-- Local PC Docker setup only (never run on the live server).
-- Run against the main "nations" database by `just db-setup`.
--
-- What this file does:
-- - Stops right away if any database command hits an error.
-- - Creates a second database named "nations_staging" for local testing,
--   skipping creation if it already exists.

\set ON_ERROR_STOP on

SELECT 'CREATE DATABASE nations_staging'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'nations_staging')\gexec
