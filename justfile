# PC-only staging recipes (SPECS S26). The owner installs `just` and runs these on the PC.
set shell := ["powershell.exe", "-NoLogo", "-Command"]

default:
    @just --list

# Start the pages, the server and the local Postgres, and follow saved changes.
# Ctrl+C stops all three; compose reports exit code 1 on that stop, which is not an error.
dev:
    docker compose up --watch

# Stop everything. The database volume stays.
down:
    docker compose down

# Run the tests in both folders, inside their containers.
test:
    docker compose run --rm --build frontend npm test
    docker compose run --rm --build backend npm test

# Type checks in both folders. The linter joined CI in T-P1-09.
lint:
    docker compose run --rm frontend npm run typecheck
    docker compose run --rm backend npm run typecheck

# Production build of the pages, inside the frontend container.
build:
    docker compose run --rm frontend npm run build

# Create nations, nations_staging and nations_test, schema site, the site user and the revokes.
db-setup:
    docker compose up -d --wait db
    docker compose exec -T db psql -v ON_ERROR_STOP=1 -U nations_owner -d nations -f /sql/01-databases.sql
    docker compose exec -T db psql -v ON_ERROR_STOP=1 -U nations_owner -d nations -v db=nations -f /sql/02-site.sql
    docker compose exec -T db psql -v ON_ERROR_STOP=1 -U nations_owner -d nations_staging -v db=nations_staging -f /sql/02-site.sql
    docker compose exec -T db psql -v ON_ERROR_STOP=1 -U nations_owner -d nations -f /sql/03-test-database.sql

# Follow the containers' logs.
logs:
    docker compose logs -f
