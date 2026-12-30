set shell := ["powershell.exe", "-NoLogo", "-Command"]

default:
    @just --list

up:
    docker compose up -d --remove-orphans

dev:
    docker compose up --watch

down:
    docker compose down --remove-orphans

build:
    docker compose build

rebuild:
    docker compose build
    docker compose up -d --remove-orphans

test:
    docker compose run --rm --build frontend npm test
    docker compose run --rm --build backend npm test

lint:
    docker compose run --rm --no-deps -v "${PWD}:/workspace:ro" -w /workspace backend node backend/scripts/security-guardrails.mjs
    docker compose run --rm --no-deps frontend npm run typecheck
    docker compose run --rm --no-deps backend npm run typecheck

build-pages:
    docker compose run --rm frontend npm run build

db-setup:
    docker compose up -d --wait db
    docker compose exec -T db psql -v ON_ERROR_STOP=1 -U nations_owner -d nations -f /sql/01-databases.sql
    docker compose exec -T db psql -v ON_ERROR_STOP=1 -U nations_owner -d nations -v db=nations -f /sql/02-site.sql
    docker compose exec -T db psql -v ON_ERROR_STOP=1 -U nations_owner -d nations_staging -v db=nations_staging -f /sql/02-site.sql
    docker compose exec -T db psql -v ON_ERROR_STOP=1 -U nations_owner -d nations -f /sql/03-test-database.sql

logs:
    docker compose logs -f
