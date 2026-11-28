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
#   test     db-up, then pytest under coverage against it, locally and in CI, holding
#            the 100% floor only on a run given no pytest arguments
#   jaeger, jaeger-stop
#            start or stop the Jaeger every worktree shares (jaeger/compose.yaml),
#            on fixed ports
#
# Ports and the Compose project come from the .env.worktree that
# scripts/worktree/worktree.sh writes; outside a worktree the API takes 8000, the
# local mock OIDC server 8001, its database 15432 and its service name roadmaps-api.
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
  DB_PROJECT=roadmaps-api
  SERVICE_NAME=roadmaps-api
fi

# Compose's superuser, taken only by the bootstrap, the local seeder and the test harness,
# and the logins the bootstrap makes, with the fixed local passwords of
# tools/bootstrap_database.py.
DB_ADDRESS="127.0.0.1:$DB_PORT/roadmaps"
ADMIN_DATABASE_URL="postgresql+psycopg://roadmaps:roadmaps@$DB_ADDRESS"
MIGRATION_DATABASE_URL="postgresql+psycopg://roadmaps_migrator_login:roadmaps@$DB_ADDRESS"
APP_DATABASE_URL="postgresql+psycopg://roadmaps_app_login:roadmaps@$DB_ADDRESS"

compose() {
  DB_PORT="$DB_PORT" docker compose --project-name "$DB_PROJECT" \
    --file "$API_DIR/compose.yaml" "$@"
}

db_up() {
  compose up --detach --wait --quiet-pull db
  ROADMAPS_ENV=local ROADMAPS_ADMIN_DATABASE_URL="$ADMIN_DATABASE_URL" \
    uv run --locked python -m tools.bootstrap_database
}

# One Compose project on the host, whichever worktree runs it.
jaeger() {
  docker compose --project-name roadmaps-jaeger --file "$API_DIR/jaeger/compose.yaml" "$@"
}

migrate() {
  db_up
  # Only this command's environment holds the migration login (STY-091 D31).
  ROADMAPS_MIGRATION_DATABASE_URL="$MIGRATION_DATABASE_URL" \
    uv run --locked python -m roadmaps_api.migrate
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
    ROADMAPS_ENV=local ROADMAPS_ADMIN_DATABASE_URL="$ADMIN_DATABASE_URL" \
      uv run --locked python -m tools.seed "$@"
    ;;
  dev)
    if [ -z "$OIDC_PORT" ]; then
      echo "api: .env.worktree has no OIDC_PORT — rerun pnpm worktree:setup" >&2
      exit 1
    fi
    migrate
    echo "==> API on http://127.0.0.1:$API_PORT, mock OIDC on http://127.0.0.1:$OIDC_PORT, database on 127.0.0.1:$DB_PORT" >&2
    # The API refuses to start with the migration or purge login in its environment.
    unset ROADMAPS_MIGRATION_DATABASE_URL ROADMAPS_ADMIN_DATABASE_URL ROADMAPS_PURGE_DATABASE_URL
    export ROADMAPS_ENV=local
    export ROADMAPS_DATABASE_URL="$APP_DATABASE_URL"
    export ROADMAPS_ALLOWED_HOSTS="127.0.0.1,localhost"
    export ROADMAPS_EDITOR_ORIGIN="http://localhost:$DEV_PORT"
    export ROADMAPS_LOCAL_MOCK_OIDC_URL="http://127.0.0.1:$OIDC_PORT"
    export ROADMAPS_SERVICE_NAME="$SERVICE_NAME"
    uv run --locked python -m tools.mock_oidc --port "$OIDC_PORT" &
    MOCK_OIDC_PID=$!
    API_PID=""
    cleanup_dev() {
      if [ -n "$API_PID" ]; then
        kill "$API_PID" 2>/dev/null || true
        wait "$API_PID" 2>/dev/null || true
      fi
      kill "$MOCK_OIDC_PID" 2>/dev/null || true
      wait "$MOCK_OIDC_PID" 2>/dev/null || true
    }
    trap cleanup_dev EXIT INT TERM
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
    # --local-traces: the shared Jaeger, if it answers now and no endpoint is set.
    uv run --locked python -m roadmaps_api.server --port "$API_PORT" --reload --local-traces &
    API_PID=$!
    wait "$API_PID"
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
    export ROADMAPS_ADMIN_DATABASE_URL="$ADMIN_DATABASE_URL"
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
    echo "usage: $0 {db-up|db-down|migrate|seed [--seed <int>]|dev|test [pytest args]|jaeger|jaeger-stop}" >&2
    exit 2
    ;;
esac
