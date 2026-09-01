-- Local Compose only. Never run on the VPS (T-P0-11 owns that).
-- Run against "nations" as nations_owner by `just db-setup`.
\set ON_ERROR_STOP on

SELECT 'CREATE DATABASE nations_staging'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'nations_staging')\gexec
