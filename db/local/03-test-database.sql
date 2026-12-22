-- Local PC Docker setup only. Creates a separate empty database for automated tests
-- so tests never touch your real local development data.
--
-- What this file does:
-- - Stops right away if any database command hits an error.
-- - Creates the "nations_test" database owned by "nations_site" if it does not exist yet.
-- - Removes default public access and grants connect access only to "nations_site".

\set ON_ERROR_STOP on

SELECT 'CREATE DATABASE nations_test OWNER nations_site'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'nations_test')\gexec

REVOKE CONNECT ON DATABASE nations_test FROM PUBLIC;
GRANT CONNECT ON DATABASE nations_test TO nations_site;
