#!/usr/bin/env bash
# The API's local commands, run for this checkout's worktree slot (the root package's
# api:* scripts call them through apps/api/package.json):
#
#   db-up    start the slot's PostgreSQL 18 container if it is not running, then
#            bootstrap its roles and local logins (tools/bootstrap_database.py)
#   db-down  stop and remove it, keeping its data volume
#   migrate  db-up, then the migrations, as the migration login
#   seed     migrate, then truncate and deterministically seed local data (tools/seed)
#   dev      migrate, then the local mock OIDC server on OIDC_PORT and the API
#            with reload on the slot's API_PORT, as the application's login, its
#            traces sent to the shared Jaeger if it answers as the API starts,
#            under the service roadmaps-api-<slot> (never auto-seeds)
#   e2e      the editor's full-stack E2E suite's API (CHO-061): db-up, then a fresh
#            roadmaps_e2e database beside the dev one, migrated and seeded, then the
#            mock OIDC server and the API on dev's ports, without reload or traces,
#            for the editor served on EDITOR_FULL_STACK_PORT
#   test     db-up, then pytest under coverage against it, locally and in CI, holding
#            the 100% floor only on a run given no pytest arguments
#   jaeger, jaeger-stop
#            start or stop the Jaeger every worktree shares (jaeger/compose.yaml),
#            on fixed ports
#
# Ports and the Compose project come from the .env.worktree that
# scripts/worktree/worktree.sh writes; outside a worktree the API takes 8000, the
# local mock OIDC server 8001, its database 15432 and its service name roadmaps-api,
# and the full-stack suite's editor 4176 (scripts/worktree/dev-ports.ts).
set -euo pipefail

API_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$API_DIR/../../.env.worktree"

# One KEY=value line of .env.worktree, read without sourcing the file.
worktree_value() {
  sed -n "s/^$1=\([A-Za-z0-9-]*\)\$/\1/p" "$ENV_FILE" | tail -n 1
}

if [ -f "$ENV_FILE" ]; then
  DEV_PORT="$(worktree_value DEV_PORT)"
  API_PORT="$(worktree_value API_PORT)"
  DB_PORT="$(worktree_value DB_PORT)"
  OIDC_PORT="$(worktree_value OIDC_PORT)"
  FULL_STACK_PORT="$(worktree_value EDITOR_FULL_STACK_PORT)"
  DB_PROJECT="$(worktree_value API_DB_PROJECT)"
  SLOT="$(worktree_value WORKTREE_SLOT)"
  if [ -z "$DEV_PORT" ] || [ -z "$API_PORT" ] || [ -z "$DB_PORT" ] || [ -z "$DB_PROJECT" ] || [ -z "$SLOT" ]; then
    echo "api: .env.worktree has no DEV_PORT, API_PORT, DB_PORT, API_DB_PROJECT or WORKTREE_SLOT — rerun pnpm worktree:setup" >&2
    exit 1
  fi
  SERVICE_NAME="roadmaps-api-$SLOT"
else
  # The editor's dev proxy falls back to the same 5173 and 8000 (scripts/worktree/dev-ports.ts).
  DEV_PORT=5173
  API_PORT=8000
  DB_PORT=15432
  OIDC_PORT=8001
  FULL_STACK_PORT=4176
  DB_PROJECT=roadmaps-api
  SERVICE_NAME=roadmaps-api
fi

# The database dev, migrate and seed use, and the one the full-stack suite's API uses
# beside it, so the suite's seed never truncates a developer's data.
DEV_DATABASE=roadmaps
E2E_DATABASE=roadmaps_e2e

# A URL of the slot's container for one database: as Compose's superuser, taken only by
# the bootstrap, the local seeder and the test harness, or as a login the bootstrap
# makes, with the fixed local passwords of tools/bootstrap_database.py.
admin_url() { echo "postgresql+psycopg://roadmaps:roadmaps@127.0.0.1:$DB_PORT/$1"; }
migration_url() { echo "postgresql+psycopg://roadmaps_migrator_login:roadmaps@127.0.0.1:$DB_PORT/$1"; }
app_url() { echo "postgresql+psycopg://roadmaps_app_login:roadmaps@127.0.0.1:$DB_PORT/$1"; }

compose() {
  DB_PORT="$DB_PORT" docker compose --project-name "$DB_PROJECT" \
    --file "$API_DIR/compose.yaml" "$@"
}

# Runs the bootstrap in one database of the slot's container.
bootstrap() {
  ROADMAPS_ENV=local ROADMAPS_ADMIN_DATABASE_URL="$(admin_url "$1")" \
    uv run --locked python -m tools.bootstrap_database
}

db_up() {
  compose up --detach --wait --quiet-pull db
  bootstrap "$DEV_DATABASE"
}

# One Compose project on the host, whichever worktree runs it.
jaeger() {
  docker compose --project-name roadmaps-jaeger --file "$API_DIR/jaeger/compose.yaml" "$@"
}

# Migrates one database, already bootstrapped.
migrate_database() {
  # Only this command's environment holds the migration login (STY-091 D31).
  ROADMAPS_MIGRATION_DATABASE_URL="$(migration_url "$1")" \
    uv run --locked python -m roadmaps_api.migrate
}

migrate() {
  db_up
  migrate_database "$DEV_DATABASE"
}

# Truncates and seeds one database, already migrated; extra arguments go to the seeder.
seed_database() {
  local database="$1"
  shift
  ROADMAPS_ENV=local ROADMAPS_ADMIN_DATABASE_URL="$(admin_url "$database")" \
    uv run --locked python -m tools.seed "$@"
}

# Fails, before anything starts, when .env.worktree names no port for one of the
# commands that serve: the variable's name, then its value as read.
require_port() {
  if [ -z "$2" ]; then
    echo "api: .env.worktree has no $1 — rerun pnpm worktree:setup" >&2
    exit 1
  fi
}

# The full-stack suite's database, dropped and made again, so each run starts from the
# seed whatever the last one wrote.
recreate_e2e_database() {
  compose exec -T db psql --quiet --username=roadmaps --dbname="$DEV_DATABASE" \
    --set=ON_ERROR_STOP=1 \
    --command="DROP DATABASE IF EXISTS $E2E_DATABASE WITH (FORCE)" \
    --command="CREATE DATABASE $E2E_DATABASE"
  bootstrap "$E2E_DATABASE"
}

# Runs the local mock OIDC server on OIDC_PORT, then the API on API_PORT, as the
# application's login of database $1, for the editor at origin $2, until the API exits;
# any further arguments go to the API's server.
serve() {
  local database="$1" editor_origin="$2"
  shift 2
  echo "==> API on http://127.0.0.1:$API_PORT, mock OIDC on http://127.0.0.1:$OIDC_PORT, database $database on 127.0.0.1:$DB_PORT, for the editor at $editor_origin" >&2
  # The API refuses to start with the migration or purge login in its environment.
  unset ROADMAPS_MIGRATION_DATABASE_URL ROADMAPS_ADMIN_DATABASE_URL ROADMAPS_PURGE_DATABASE_URL
  export ROADMAPS_ENV=local
  ROADMAPS_DATABASE_URL="$(app_url "$database")"
  export ROADMAPS_DATABASE_URL
  export ROADMAPS_ALLOWED_HOSTS="127.0.0.1,localhost"
  export ROADMAPS_EDITOR_ORIGIN="$editor_origin"
  export ROADMAPS_LOCAL_MOCK_OIDC_URL="http://127.0.0.1:$OIDC_PORT"
  export ROADMAPS_SERVICE_NAME="$SERVICE_NAME"
  uv run --locked python -m tools.mock_oidc --port "$OIDC_PORT" &
  MOCK_OIDC_PID=$!
  API_PID=""
  cleanup_serve() {
    if [ -n "$API_PID" ]; then
      kill "$API_PID" 2>/dev/null || true
      wait "$API_PID" 2>/dev/null || true
    fi
    kill "$MOCK_OIDC_PID" 2>/dev/null || true
    wait "$MOCK_OIDC_PID" 2>/dev/null || true
  }
  trap cleanup_serve EXIT INT TERM
  for _ in $(seq 1 50); do
    if ! kill -0 "$MOCK_OIDC_PID" 2>/dev/null; then
      echo "api: mock OIDC exited before becoming ready on 127.0.0.1:$OIDC_PORT" >&2
      exit 1
    fi
    if curl --noproxy '*' -fsS --max-time 1 "http://127.0.0.1:$OIDC_PORT/health" >/dev/null 2>&1; then
      break
    fi
    sleep 0.1
  done
  if ! kill -0 "$MOCK_OIDC_PID" 2>/dev/null; then
    echo "api: mock OIDC exited before becoming ready on 127.0.0.1:$OIDC_PORT" >&2
    exit 1
  fi
  if ! curl --noproxy '*' -fsS --max-time 1 "http://127.0.0.1:$OIDC_PORT/health" >/dev/null 2>&1; then
    echo "api: mock OIDC did not become ready on 127.0.0.1:$OIDC_PORT" >&2
    exit 1
  fi
  uv run --locked python -m roadmaps_api.server --port "$API_PORT" "$@" &
  API_PID=$!
  wait "$API_PID"
}

cd "$API_DIR"
case "${1:-}" in
  db-up) db_up ;;
  db-down) compose down ;;
  migrate) migrate ;;
  seed)
    shift
    if [ "${1:-}" = "--" ]; then
      shift
    fi
    migrate
    seed_database "$DEV_DATABASE" "$@"
    ;;
  dev)
    require_port OIDC_PORT "$OIDC_PORT"
    migrate
    # --local-traces: the shared Jaeger, if it answers now and no endpoint is set.
    serve "$DEV_DATABASE" "http://localhost:$DEV_PORT" --reload --local-traces
    ;;
  e2e)
    require_port OIDC_PORT "$OIDC_PORT"
    require_port EDITOR_FULL_STACK_PORT "$FULL_STACK_PORT"
    db_up
    recreate_e2e_database
    migrate_database "$E2E_DATABASE"
    seed_database "$E2E_DATABASE"
    serve "$E2E_DATABASE" "http://localhost:$FULL_STACK_PORT"
    ;;
  jaeger)
    jaeger up --detach --wait --quiet-pull
    echo "==> Jaeger on http://127.0.0.1:16686; a pnpm api:dev started before it sends traces once restarted" >&2
    ;;
  jaeger-stop) jaeger down ;;
  test)
    shift
    db_up
    # Privileged logins a developer exported stay out of the test run.
    unset ROADMAPS_MIGRATION_DATABASE_URL ROADMAPS_PURGE_DATABASE_URL
    # The harness builds a template database from it, then one per worker
    # (tests/integration/AGENTS.md).
    ROADMAPS_ADMIN_DATABASE_URL="$(admin_url "$DEV_DATABASE")"
    export ROADMAPS_ADMIN_DATABASE_URL
    uv run --locked coverage erase
    uv run --locked coverage run -m pytest "$@"
    uv run --locked coverage combine --quiet
    # A run given pytest arguments is taken to be partial, so only a run given none, as
    # CI's is, holds pyproject.toml's 100% floor.
    if [ "$#" -gt 0 ]; then
      uv run --locked coverage report --fail-under=0
      echo "The 100% coverage floor holds only on a run given no pytest arguments." >&2
    else
      uv run --locked coverage report
    fi
    ;;
  *)
    echo "usage: $0 {db-up|db-down|migrate|seed [--seed <int>]|dev|e2e|test [pytest args]|jaeger|jaeger-stop}" >&2
    exit 2
    ;;
esac
