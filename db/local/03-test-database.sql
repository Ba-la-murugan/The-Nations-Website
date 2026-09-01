-- Local Compose only. The empty database the tests run against (T-P1-05).
\set ON_ERROR_STOP on

SELECT 'CREATE DATABASE nations_test OWNER nations_site'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'nations_test')\gexec

REVOKE CONNECT ON DATABASE nations_test FROM PUBLIC;
GRANT CONNECT ON DATABASE nations_test TO nations_site;
