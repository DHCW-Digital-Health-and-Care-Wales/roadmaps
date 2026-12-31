#!/usr/bin/env bash
# The API's local commands, run for this checkout's worktree slot (the root package's
# api:* scripts call them through apps/api/package.json):
#
#   db-up    start the slot's PostgreSQL 18 container if it is not running, then
#            bootstrap its roles and local logins (tools/bootstrap_database.py)
#   db-down  stop and remove it, keeping its data volume
#   migrate  db-up, then the migrations, as the migration login
#   seed     migrate, then truncate and deterministically seed local data (tools/seed);
#            --access-only leaves lists and roadmaps for import-sheets
#   import-sheets
#            the temporary Google Sheets import (roadmaps-import-sheets, STY-165) against
#            the slot's database, as the migration login, run from where pnpm was run so
#            --input-dir and --report-path resolve there; it neither starts nor migrates
#            the database (pnpm api:seed -- --access-only does both)
#   create-tenant, invite-admin, revoke-invitation, lookup-person, disable-person,
#   enable-person, remove-identity
#            the platform operator command roadmaps-<name> (STY-104, STY-263, STY-259)
#            against the slot's database, as the platform login; the first two print an
#            Admin's invitation link for the editor pnpm dev serves, and lookup-person the
#            person as JSON; none starts or migrates the database
#   dev      migrate, then the local mock OIDC server on OIDC_PORT and the API
#            with reload on the slot's API_PORT, as the application's login, its
#            traces sent to the shared Jaeger if it answers as the API starts,
#            under the service roadmaps-api-<slot> (never auto-seeds)
#   public   migrate, then the API in public mode (ROADMAPS_SERVE_MODE=public) with
#            reload on the slot's API_PORT, as the site reader's login, its traces
#            sent to the shared Jaeger as dev's are; no mock OIDC, no editor, and it
#            takes API_PORT, so it runs instead of dev, not beside it (never
#            auto-seeds: pnpm api:seed gives it DHCW's roadmaps)
#   e2e      the editor's full-stack E2E suite's API (CHO-061): db-up, then a fresh
#            roadmaps_e2e database beside the dev one, migrated and seeded, then the
#            mock OIDC server and the API on dev's ports, without reload or traces,
#            for the editor served on EDITOR_FULL_STACK_PORT
#   public-read-e2e <tenant-slug>
#            one-shot GET /api/v1/public/<tenant-slug>/roadmaps against roadmaps_e2e as
#            the site reader's login (tools.public_read), printing the JSON payload for
#            full-stack E2E proofs (`STY-218` S5, D1)
#   e2e-image <image> <dev tools image>
#            the same suite against a built production image (CHO-070): db-up, then a
#            fresh roadmaps_e2e database, migrated from the image and seeded, then the
#            mock OIDC server from the `dev` tools image on 127.0.0.1:OIDC_PORT and the
#            image under ROADMAPS_ENV=test, serving the editor and the API together on
#            127.0.0.1:EDITOR_FULL_STACK_PORT, in one network namespace (CHO-097)
#   image-smoke <image>
#            the image's production smoke (CHO-070): db-up, then a fresh roadmaps_e2e
#            database migrated from the image, then the image in the background under
#            production's settings, off Cloud Run since the slot's database takes a
#            password (STY-254), on 127.0.0.1:EDITOR_FULL_STACK_PORT, until
#            image-smoke-stop
#   image-smoke-stop
#            print the smoke container's log when asked (--log), then remove it
#   image-stop
#            remove the containers the image commands start, failing unless Docker
#            confirms them gone, as pnpm verify:gate runs it before stopping what
#            listens on the suites' ports
#   test     db-up, then pytest under coverage against it, locally and in CI, holding
#            the coverage floor only on a run given no pytest arguments
#   jaeger, jaeger-stop
#            start or stop the Jaeger every worktree shares (jaeger/compose.yaml),
#            on fixed ports
#
# The image commands run their containers on Docker's default bridge, beside the slot's
# database, each port published on 127.0.0.1 alone, so they need no host networking
# (CHO-097): rootless Docker runs them as rootful Linux does, and Docker Desktop and a
# Docker-in-Docker daemon whose ports published on 127.0.0.1 reach this machine should
# too, though neither has been observed. They fail
# before migrating when a port they publish is taken. Their servers listen on their
# container's interfaces, where a published port reaches them, so other containers on
# the default bridge reach them too, as they reach the slot's database
# (ADR-018 _CHO-097 amendments_).
#
# Ports and the Compose project come from the .env.worktree that
# scripts/worktree/worktree.sh writes, refused before any command runs unless its slot
# is the one the slot registry holds for this checkout and it names that slot's project
# and valid ports; a linked worktree without the file is refused too. Outside a worktree
# the API takes 8000, the local mock OIDC server 8001, its database 15432 and its
# service name roadmaps-api, and the full-stack suite's editor 4176
# (scripts/worktree/dev-ports.ts).
set -euo pipefail

API_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROOT="$(cd "$API_DIR/../.." && pwd)"
ENV_FILE="$ROOT/.env.worktree"
REGISTRY="${RE_WORKTREE_REGISTRY:-${XDG_STATE_HOME:-${HOME:-}/.local/state}/roadmaps/worktree-slots}"

# The value of the last KEY=value line of .env.worktree for $1, as written, read
# without sourcing the file; every value read is checked below before any use.
worktree_value() {
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1
}

# Fails, naming the .env.worktree variable $1, for a value pnpm worktree:setup never
# writes: a hand-edited or damaged file could otherwise aim Compose's up and down, the
# seed's truncation and the image commands' `docker rm` at another slot's database and
# containers, or at a project no worktree owns.
refuse_worktree_value() {
  echo "api: .env.worktree has no valid $1 — rerun pnpm worktree:setup" >&2
  exit 1
}

# Whether $1 is a slot worktree.sh claims, 1 to 99, in ASCII digits whatever the locale.
is_slot() {
  local LC_ALL=C
  [[ "$1" =~ ^[1-9][0-9]?$ ]]
}

# Whether $1 is a TCP port in ASCII digits, or empty: the check above has refused an empty
# DEV_PORT, API_PORT or DB_PORT, and require_port refuses an empty port a serving
# command needs. Stricter than scripts/worktree/dev-ports.ts, which takes leading zeros
# and surrounding whitespace that worktree.sh never writes.
is_port_or_empty() {
  local LC_ALL=C
  [ -z "$1" ] || { [[ "$1" =~ ^[1-9][0-9]{0,4}$ ]] && [ "$1" -le 65535 ]; }
}

# Whether worktree.sh's slot registry holds slot $1 for this checkout: its file there
# names, on its first line, an absolute path to this checkout, compared once symlinks are
# resolved (own_slot compares the path as written). A file copied whole from another
# worktree, or left after this checkout's slot was released and claimed by another, is
# self-consistent; only the registry ties a slot to a checkout.
holds_slot() {
  local owner="" root
  if [ -f "$REGISTRY/$1" ]; then
    owner="$(sed -n 1p "$REGISTRY/$1")"
  fi
  root="$(cd -- "$ROOT" && pwd -P)"
  [[ "$owner" == /* ]] && [ -n "$root" ] && [ "$(cd -- "$owner" 2>/dev/null && pwd -P)" = "$root" ]
}

SLOT=""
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
  # A slot and project as scripts/worktree/worktree.sh writes and checks them.
  is_slot "$SLOT" || refuse_worktree_value WORKTREE_SLOT
  [ "$DB_PROJECT" = "roadmaps-slot-$SLOT" ] || refuse_worktree_value API_DB_PROJECT
  is_port_or_empty "$DEV_PORT" || refuse_worktree_value DEV_PORT
  is_port_or_empty "$API_PORT" || refuse_worktree_value API_PORT
  is_port_or_empty "$DB_PORT" || refuse_worktree_value DB_PORT
  is_port_or_empty "$OIDC_PORT" || refuse_worktree_value OIDC_PORT
  is_port_or_empty "$FULL_STACK_PORT" || refuse_worktree_value EDITOR_FULL_STACK_PORT
  if ! holds_slot "$SLOT"; then
    echo "api: .env.worktree names slot $SLOT, which the worktree slot registry does not hold for this checkout — rerun pnpm worktree:setup" >&2
    exit 1
  fi
  SERVICE_NAME="roadmaps-api-$SLOT"
elif [ -f "$ROOT/.git" ]; then
  # As scripts/worktree/dev-ports.ts refuses it (CHO-027): the defaults below are the
  # main checkout's database and ports.
  echo "api: this linked git worktree has no .env.worktree, so it would use the main checkout's database and ports — run pnpm worktree:setup" >&2
  exit 1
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

# A URL of the slot's container for database $1, at the address $2, else this machine's
# 127.0.0.1:DB_PORT: as Compose's superuser, taken only by the bootstrap, the local
# seeder and the test harness, or as a login the bootstrap makes, with the fixed local
# passwords of tools/bootstrap_database.py.
admin_url() { echo "postgresql+psycopg://roadmaps:roadmaps@${2:-127.0.0.1:$DB_PORT}/$1"; }
migration_url() { echo "postgresql+psycopg://roadmaps_migrator_login:roadmaps@${2:-127.0.0.1:$DB_PORT}/$1"; }
app_url() { echo "postgresql+psycopg://roadmaps_app_login:roadmaps@${2:-127.0.0.1:$DB_PORT}/$1"; }
platform_url() { echo "postgresql+psycopg://roadmaps_platform_login:roadmaps@${2:-127.0.0.1:$DB_PORT}/$1"; }
site_reader_url() { echo "postgresql+psycopg://roadmaps_site_reader_login:roadmaps@${2:-127.0.0.1:$DB_PORT}/$1"; }

require_docker() {
  docker compose version >/dev/null 2>&1 || {
    echo "api: this command needs Docker with Compose (docs/operations/machine-setup.md)" >&2
    exit 1
  }
}

compose() {
  require_docker
  DB_PORT="$DB_PORT" docker compose --project-name "$DB_PROJECT" \
    --file "$API_DIR/compose.yaml" "$@"
}

# Runs the bootstrap in one database of the slot's container.
bootstrap() {
  ROADMAPS_ENV=local ROADMAPS_ADMIN_DATABASE_URL="$(admin_url "$1")" \
    uv run --locked python -m tools.bootstrap_database
}

# Acquires the same symlink lock scripts/worktree/worktree.sh uses, only for the brief
# ownership check + .db-used stamp in db_up() so api.sh cannot race an in-flight reap's
# remove_database/stop_database.
lock_registry() {
  local lock="$REGISTRY/.lock" tries=0 owner
  mkdir -p "$REGISTRY" 2>/dev/null || return 1
  until ln -s "$$" "$lock" 2>/dev/null; do
    owner="$(readlink "$lock" 2>/dev/null || true)"
    if [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null; then
      if ln -s "$$" "$lock.break" 2>/dev/null; then
        [ "$(readlink "$lock" 2>/dev/null || true)" = "$owner" ] && rm -f "$lock"
        rm -f "$lock.break"
        continue
      fi
    fi
    tries=$((tries + 1))
    [ "$tries" -lt "${RE_WORKTREE_LOCK_TRIES:-600}" ] || {
      echo "api: worktree registry lock held by pid ${owner:-?}" >&2
      return 1
    }
    sleep "${RE_WORKTREE_LOCK_POLL:-0.1}"
  done
  trap 'rm -f "$REGISTRY/.lock"' EXIT
  trap 'rm -f "$REGISTRY/.lock"; exit 130' INT
  trap 'rm -f "$REGISTRY/.lock"; exit 143' TERM
}

unlock_registry() {
  rm -f "$REGISTRY/.lock"
  trap - EXIT INT TERM
}

# Revalidates slot ownership and stamps `.db-used/$SLOT` under the registry lock before
# `compose up`, so an in-flight reap cannot delete or stop the database mid-startup.
stamp_slot_under_lock() {
  [ -n "$SLOT" ] || return 0
  lock_registry || exit 1
  if ! holds_slot "$SLOT"; then
    unlock_registry
    echo "api: .env.worktree names slot $SLOT, which the worktree slot registry does not hold for this checkout — rerun pnpm worktree:setup" >&2
    exit 1
  fi
  mkdir -p "$REGISTRY/.db-used" 2>/dev/null && touch "$REGISTRY/.db-used/$SLOT" 2>/dev/null || true
  unlock_registry
}

db_up() {
  stamp_slot_under_lock
  # One `compose up` at a time for this checkout: two would both create the container, and
  # one fail on its name. Python locks this file through the shell's descriptor, as macOS
  # has no flock(1), and the kernel drops the lock with it, however the script ends.
  exec 9< "$API_DIR/scripts/api.sh"
  uv run --locked python -c "import fcntl; fcntl.flock(9, fcntl.LOCK_EX)"
  compose up --detach --wait --quiet-pull db 9<&-
  exec 9<&-
  bootstrap "$DEV_DATABASE"
}

# One Compose project on the host, whichever worktree runs it.
jaeger() {
  require_docker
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

# The waits and the port check (tools/readiness.py), which exit 1 naming what failed.
readiness() {
  uv run --locked python -m tools.readiness "$@"
}

# Starts the local mock OIDC server on OIDC_PORT in the background, as MOCK_OIDC_PID, in
# the environment the caller exports, and returns once it answers /health.
MOCK_OIDC_PID=""
start_mock_oidc() {
  uv run --locked python -m tools.mock_oidc --port "$OIDC_PORT" &
  MOCK_OIDC_PID=$!
  readiness process "$MOCK_OIDC_PID" "http://127.0.0.1:$OIDC_PORT/health" "mock OIDC"
}

stop_mock_oidc() {
  [ -n "$MOCK_OIDC_PID" ] || return 0
  kill "$MOCK_OIDC_PID" 2>/dev/null || true
  wait "$MOCK_OIDC_PID" 2>/dev/null || true
}

# Runs the local mock OIDC server on OIDC_PORT, then the API on API_PORT, as the
# application's login of database $1, for the editor at origin $2, until the API exits;
# any further arguments go to the API's server.
serve() {
  local database="$1" editor_origin="$2"
  shift 2
  echo "==> API on http://127.0.0.1:$API_PORT, mock OIDC on http://127.0.0.1:$OIDC_PORT, database $database on 127.0.0.1:$DB_PORT, for the editor at $editor_origin" >&2
  # The API refuses to start with the migration, purge or platform login in its
  # environment.
  unset ROADMAPS_MIGRATION_DATABASE_URL ROADMAPS_ADMIN_DATABASE_URL ROADMAPS_PURGE_DATABASE_URL \
    ROADMAPS_PLATFORM_DATABASE_URL
  export ROADMAPS_ENV=local
  ROADMAPS_DATABASE_URL="$(app_url "$database")"
  export ROADMAPS_DATABASE_URL
  export ROADMAPS_ALLOWED_HOSTS="127.0.0.1,localhost"
  export ROADMAPS_EDITOR_ORIGIN="$editor_origin"
  export ROADMAPS_LOCAL_MOCK_OIDC_URL="http://127.0.0.1:$OIDC_PORT"
  export ROADMAPS_SERVICE_NAME="$SERVICE_NAME"
  API_PID=""
  cleanup_serve() {
    if [ -n "$API_PID" ]; then
      kill "$API_PID" 2>/dev/null || true
      wait "$API_PID" 2>/dev/null || true
    fi
    stop_mock_oidc
  }
  trap cleanup_serve EXIT INT TERM
  start_mock_oidc
  uv run --locked python -m roadmaps_api.server --port "$API_PORT" "$@" &
  API_PID=$!
  wait "$API_PID"
}

# Takes every ROADMAPS_ setting a developer exported out of this shell, for a command that
# refuses to start with one it does not read, leaving the one named $1, if any.
unset_settings() {
  local keep="${1:-}" name
  while IFS= read -r name; do
    [ "$name" = "$keep" ] || unset "$name"
  done < <(compgen -e | grep '^ROADMAPS_' || true)
}

# Public mode refuses to start with any other ROADMAPS_ setting (STY-118 D3).
prepare_public_env() {
  local database="$1" allowed_hosts="$2" service_name="$3"
  unset_settings
  export ROADMAPS_ENV=local
  export ROADMAPS_SERVE_MODE=public
  ROADMAPS_DATABASE_URL="$(site_reader_url "$database")"
  export ROADMAPS_DATABASE_URL
  export ROADMAPS_ALLOWED_HOSTS="$allowed_hosts"
  export ROADMAPS_SERVICE_NAME="$service_name"
}

# Runs the API in public mode on API_PORT, as the site reader's login of database $1,
# until it exits; any further arguments go to the API's server.
serve_public() {
  local database="$1"
  shift
  echo "==> public API on http://127.0.0.1:$API_PORT, database $database on 127.0.0.1:$DB_PORT, as the site reader" >&2
  prepare_public_env "$database" "127.0.0.1,localhost" "$SERVICE_NAME"
  exec uv run --locked python -m roadmaps_api.server --port "$API_PORT" "$@"
}

# Runs one in-process public-mode read against database $1 for tenant $2.
read_public() {
  local database="$1" tenant_slug="$2"
  prepare_public_env "$database" "testserver" "$SERVICE_NAME-public-e2e"
  exec uv run --locked python -m tools.public_read "$tenant_slug"
}

# The image commands' container names, one set per slot's Compose project, so worktrees
# never remove each other's; pnpm worktree:teardown removes them by the same names
# (scripts/worktree/worktree.sh).
SMOKE_CONTAINER="$DB_PROJECT-image-smoke"
E2E_CONTAINER="$DB_PROJECT-image-e2e"
E2E_OIDC_CONTAINER="$DB_PROJECT-image-e2e-oidc"

# The slot's database on Docker's default bridge, where the image commands' containers
# reach it, as host:port (prepare_image_run).
BRIDGE_DB=""

# Removes the containers the image commands start, and fails unless Docker then lists
# none of them: on rootless Docker a port one publishes is Docker's own listener, the
# process every worktree's containers run under, so stopping that port's listener by its
# port would stop them all. A machine without Docker has none.
remove_image_containers() {
  command -v docker >/dev/null 2>&1 || return 0
  local name filters=() left
  # `docker rm` may fail for a container that is not there, so only what is left counts.
  docker rm --force "$SMOKE_CONTAINER" "$E2E_CONTAINER" "$E2E_OIDC_CONTAINER" >/dev/null 2>&1 || true
  for name in "$SMOKE_CONTAINER" "$E2E_CONTAINER" "$E2E_OIDC_CONTAINER"; do
    filters+=(--filter "name=^$name\$")
  done
  if ! left="$(docker ps --all --quiet "${filters[@]}")" || [ -n "$left" ]; then
    echo "api: Docker could not confirm the image commands' containers removed ($SMOKE_CONTAINER, $E2E_CONTAINER, $E2E_OIDC_CONTAINER)" >&2
    return 1
  fi
}

# Prepares an image command that publishes the ports given: removes the containers an
# interrupted run left behind, which would otherwise hold them, fails unless each is free
# on 127.0.0.1, then reads the slot's database container's address on the default
# bridge. Read afresh on each run, never kept: every slot's database has the same
# logins, so a stale address could reach another slot's data.
prepare_image_run() {
  remove_image_containers
  readiness ports-free "$@"
  local address
  address="$(docker inspect --format '{{with index .NetworkSettings.Networks "bridge"}}{{.IPAddress}}{{end}}' "$(compose ps --quiet db)")"
  if [ -z "$address" ]; then
    echo "api: the slot's database container has no address on Docker's default bridge (apps/api/compose.yaml keeps it there)" >&2
    exit 1
  fi
  BRIDGE_DB="$address:5432"
}

# Migrates database $2, already bootstrapped, from image $1, as the migration login.
migrate_from_image() {
  docker run --rm \
    --env "ROADMAPS_MIGRATION_DATABASE_URL=$(migration_url "$2" "$BRIDGE_DB")" \
    "$1" python -m roadmaps_api.migrate
}

# Starts the image's production smoke in the background: production's settings, with no
# Cloud Run marker, which would refuse the slot's database (STY-254 S2), over database
# $2, migrated from image $1. It returns once the container answers /ready, as the
# allowed host `localhost`, on its port published on 127.0.0.1:EDITOR_FULL_STACK_PORT.
image_smoke() {
  docker run --detach --name "$SMOKE_CONTAINER" \
    --publish "127.0.0.1:$FULL_STACK_PORT:$FULL_STACK_PORT" \
    --env ROADMAPS_ENV=production \
    --env "ROADMAPS_DATABASE_URL=$(app_url "$2" "$BRIDGE_DB")" --env ROADMAPS_ALLOWED_HOSTS=localhost \
    --env ROADMAPS_EDITOR_ORIGIN=https://localhost \
    --env ROADMAPS_GOOGLE_CLIENT_ID=image-smoke \
    --env ROADMAPS_GOOGLE_CLIENT_SECRET=image-smoke \
    --env ROADMAPS_GOOGLE_ALLOWED_HD=wales.nhs.uk \
    "$1" python -m roadmaps_api.server --host 0.0.0.0 --port "$FULL_STACK_PORT" >/dev/null
  readiness container "$SMOKE_CONTAINER" "http://127.0.0.1:$FULL_STACK_PORT/ready" \
    --host-header "localhost:$FULL_STACK_PORT"
  echo "==> image $1 under production's settings on http://localhost:$FULL_STACK_PORT/ (stop with image-smoke-stop)" >&2
}

# Runs the mock OIDC server from `dev` tools image $2, then image $1 under
# ROADMAPS_ENV=test, off Cloud Run, over database $3, serving the editor and the API on
# 127.0.0.1:EDITOR_FULL_STACK_PORT, until either is stopped. `test` keeps production's
# `__Host-` cookies, HSTS and closed live OpenAPI, and still admits the loopback mock.
# Both share the mock's network namespace, so each reaches the other, and the browser
# both, at the same literal 127.0.0.1 origins: the mock publishes both ports, since a
# container that joins another's namespace can publish none, and listens on its
# interfaces, which a published port reaches, by the argument only this command passes
# (ADR-018 _CHO-097 amendments_).
serve_image() {
  local image="$1" tools="$2" database="$3" origin="http://localhost:$FULL_STACK_PORT"
  echo "==> image $image on $origin, mock OIDC from $tools on http://127.0.0.1:$OIDC_PORT, database $database on $BRIDGE_DB" >&2
  IMAGE_PID=""
  cleanup_serve_image() {
    docker rm --force "$E2E_CONTAINER" "$E2E_OIDC_CONTAINER" >/dev/null 2>&1 || true
    if [ -n "$IMAGE_PID" ]; then
      wait "$IMAGE_PID" 2>/dev/null || true
    fi
  }
  trap cleanup_serve_image EXIT INT TERM
  docker run --detach --name "$E2E_OIDC_CONTAINER" \
    --publish "127.0.0.1:$OIDC_PORT:$OIDC_PORT" \
    --publish "127.0.0.1:$FULL_STACK_PORT:$FULL_STACK_PORT" \
    --env ROADMAPS_ENV=test \
    "$tools" python -m tools.mock_oidc --port "$OIDC_PORT" --all-interfaces >/dev/null
  readiness container "$E2E_OIDC_CONTAINER" "http://127.0.0.1:$OIDC_PORT/health"
  docker run --rm --name "$E2E_CONTAINER" --network "container:$E2E_OIDC_CONTAINER" \
    --env ROADMAPS_ENV=test \
    --env "ROADMAPS_DATABASE_URL=$(app_url "$database" "$BRIDGE_DB")" \
    --env ROADMAPS_ALLOWED_HOSTS=localhost \
    --env "ROADMAPS_EDITOR_ORIGIN=$origin" \
    --env "ROADMAPS_LOCAL_MOCK_OIDC_URL=http://127.0.0.1:$OIDC_PORT" \
    --env "ROADMAPS_SERVICE_NAME=$SERVICE_NAME" \
    "$image" python -m roadmaps_api.server --host 0.0.0.0 --port "$FULL_STACK_PORT" &
  IMAGE_PID=$!
  wait "$IMAGE_PID"
}

# Fails with image command $1's usage, its arguments $2, unless its last argument, $3,
# is given.
require_image() {
  if [ -z "$3" ]; then
    echo "usage: $0 $1 $2" >&2
    exit 2
  fi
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
  import-sheets)
    shift
    if [ "${1:-}" = "--" ]; then
      shift
    fi
    # Only this command's environment holds the migration login (STY-091 D31).
    cd "${INIT_CWD:-$PWD}"
    ROADMAPS_MIGRATION_DATABASE_URL="$(migration_url "$DEV_DATABASE")" \
      uv run --project "$API_DIR" --locked roadmaps-import-sheets "$@"
    ;;
  create-tenant | invite-admin | revoke-invitation | lookup-person | disable-person | \
    enable-person | remove-identity)
    command="$1"
    shift
    if [ "${1:-}" = "--" ]; then
      shift
    fi
    # The one setting of a developer's own it reads: the domains Google may invite.
    unset_settings ROADMAPS_GOOGLE_ALLOWED_HD
    cd "$API_DIR"
    # Only this command's environment holds the platform login (STY-104 D8).
    ROADMAPS_ENV=local ROADMAPS_PLATFORM_DATABASE_URL="$(platform_url "$DEV_DATABASE")" \
      ROADMAPS_EDITOR_ORIGIN="http://localhost:$DEV_PORT" \
      uv run --locked "roadmaps-$command" "$@"
    ;;
  dev)
    require_port OIDC_PORT "$OIDC_PORT"
    migrate
    # --local-traces: the shared Jaeger, if it answers now and no endpoint is set.
    serve "$DEV_DATABASE" "http://localhost:$DEV_PORT" --reload --local-traces
    ;;
  public)
    migrate
    serve_public "$DEV_DATABASE" --reload --local-traces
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
  public-read-e2e)
    if [ -z "${2:-}" ]; then
      echo "api: public-read-e2e takes <tenant-slug>" >&2
      exit 2
    fi
    read_public "$E2E_DATABASE" "$2"
    ;;
  e2e-image)
    require_image e2e-image "<image> <dev tools image>" "${3:-}"
    require_port OIDC_PORT "$OIDC_PORT"
    require_port EDITOR_FULL_STACK_PORT "$FULL_STACK_PORT"
    db_up
    prepare_image_run "$OIDC_PORT" "$FULL_STACK_PORT"
    recreate_e2e_database
    migrate_from_image "$2" "$E2E_DATABASE"
    seed_database "$E2E_DATABASE"
    serve_image "$2" "$3" "$E2E_DATABASE"
    ;;
  image-smoke)
    require_image image-smoke "<image>" "${2:-}"
    require_port EDITOR_FULL_STACK_PORT "$FULL_STACK_PORT"
    db_up
    prepare_image_run "$FULL_STACK_PORT"
    recreate_e2e_database
    migrate_from_image "$2" "$E2E_DATABASE"
    image_smoke "$2" "$E2E_DATABASE"
    ;;
  image-smoke-stop)
    if [ "${2:-}" = --log ]; then
      docker logs "$SMOKE_CONTAINER" 2>&1 || true
    fi
    docker rm --force "$SMOKE_CONTAINER" >/dev/null 2>&1 || true
    ;;
  image-stop) remove_image_containers || exit 1 ;;
  jaeger)
    jaeger up --detach --wait --quiet-pull
    echo "==> Jaeger on http://127.0.0.1:16686; a pnpm api:dev started before it sends traces once restarted" >&2
    ;;
  jaeger-stop) jaeger down ;;
  test)
    shift
    db_up
    # Privileged logins a developer exported stay out of the test run.
    unset ROADMAPS_MIGRATION_DATABASE_URL ROADMAPS_PURGE_DATABASE_URL \
      ROADMAPS_PLATFORM_DATABASE_URL
    # The harness builds a template database from it, then one per worker
    # (tests/integration/AGENTS.md).
    ROADMAPS_ADMIN_DATABASE_URL="$(admin_url "$DEV_DATABASE")"
    export ROADMAPS_ADMIN_DATABASE_URL
    # The run's own data, which a run beside it neither erases nor combines.
    COVERAGE_DIR="$(mktemp -d)"
    trap 'rm -rf "$COVERAGE_DIR"' EXIT
    export COVERAGE_FILE="$COVERAGE_DIR/.coverage"
    uv run --locked coverage run -m pytest "$@"
    uv run --locked coverage combine --quiet
    # A run given pytest arguments is taken to be partial, so only a run given none, as
    # CI's is, holds pyproject.toml's coverage floor.
    if [ "$#" -gt 0 ]; then
      uv run --locked coverage report --fail-under=0
      echo "The coverage floor holds only on a run given no pytest arguments." >&2
    else
      uv run --locked coverage report
    fi
    ;;
  *)
    echo "usage: $0 {db-up|db-down|migrate|seed [--seed <int>] [--access-only]|import-sheets <args>|create-tenant <args>|invite-admin <args>|revoke-invitation <args>|lookup-person <args>|disable-person <args>|enable-person <args>|remove-identity <args>|dev|public|e2e|public-read-e2e <tenant-slug>|e2e-image <image> <dev tools image>|image-smoke <image>|image-smoke-stop [--log]|image-stop|test [pytest args]|jaeger|jaeger-stop}" >&2
    exit 2
    ;;
esac
