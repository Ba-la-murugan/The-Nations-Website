# PC-only staging recipes (SPECS S26). Every recipe runs `docker compose` from this folder,
# so `name: nations-site` in compose.yaml scopes every container, image, network and volume to
# this project (`nations-site-...` / `nations-site_...`). Running `just up` again reuses the
# same containers and images and builds only a missing image; `just rebuild` is the deliberate
# rebuild. Ctrl+C during `just dev` stops all three services; compose then reports exit code 1,
# which is its normal stop, not an error.
set shell := ["powershell.exe", "-NoLogo", "-Command"]

default:
    @just --list

# Start in the background, reusing images; builds only when an image is missing.
up:
    docker compose up -d --remove-orphans

# Start with file watching and follow the logs (Ctrl+C stops all three services).
dev:
    docker compose up --watch

# Stop this project's containers and network; images and the database volume stay.
down:
    docker compose down --remove-orphans

# Build this project's images without starting anything.
build:
    docker compose build

# Rebuild this project's images, then start in the background.
rebuild:
    docker compose build
    docker compose up -d --remove-orphans

# Run the tests in both folders inside their containers (fresh build, current source).
test:
    docker compose run --rm --build frontend npm test
    docker compose run --rm --build backend npm test

# Type checks in both folders. The linter joined CI in T-P1-09.
lint:
    docker compose run --rm frontend npm run typecheck
    docker compose run --rm backend npm run typecheck

# Production build of the pages inside the frontend container (the old `build`).
build-pages:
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
