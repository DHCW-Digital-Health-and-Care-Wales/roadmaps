#!/usr/bin/env bash
# Proves hosted `dev`'s stack (STY-124 S1, S2; ADR-018 _EPC-023 amendments_) with Docker
# alone, as one Cloud Run instance runs it: every container shares the PostgreSQL
# sidecar's network namespace, and so one loopback.
#
#   scripts/container/verify-dev-stack.sh <production image> <dev tools image>
#
# - The `dev` tools image runs as a non-root UID, and holds the tools hosted `dev` runs,
#   faker and httpx2, but not the rest of the API's dev dependencies or tools.
# - postgres (the stock image apps/api/db/Dockerfile pins), then dev-oidc
#   (`tools.dev_start`: bootstrap, migrate and seed, then the hosted mock, /health 200),
#   then app (the unchanged production image on 127.0.0.1:8000, /ready 200), then
#   ingress (`tools.dev_ingress` on 8080), each with ROADMAPS_ENV=dev and a Cloud Run
#   marker, as hosted `dev` sets them.
# - Through the ingress: /ready, a sign-in start's redirect to the editor's
#   /__dev-oidc/authorize and its 200 with the hosted mock's headers, and 404 for every
#   other mock path and /_test/* (dev_stack_checks.py).
# - A second ingress, in front of an echo of each request in place of the app and the
#   mock, passes on none of IAP's identity headers, and no cookie but the API's own to
#   the app and none to the mock.
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "usage: $0 <production image> <dev tools image>" >&2
  exit 2
fi
prod="$1"
tools="$2"
here="$(dirname "$0")"
checks="$here/dev_stack_checks.py"
# The stock PostgreSQL 18 the API's database image builds on, pinned there by digest.
postgres="$(sed -n 's/^FROM \(postgres:[^ ]*\).*/\1/p' "$here/../../apps/api/db/Dockerfile")"
[ -n "$postgres" ] || { echo "no postgres image in apps/api/db/Dockerfile" >&2; exit 1; }
run="verify-dev-stack-$$"
containers=()

cleanup() {
  for container in "${containers[@]}"; do
    docker rm --force "$container" > /dev/null 2>&1 || true
  done
}
trap cleanup EXIT

fail() {
  echo "FAILED: $*" >&2
  for container in "${containers[@]}"; do
    echo "== log of $container" >&2
    docker logs "$container" >&2 2>&1 || true
  done
  exit 1
}

# Starts a named container in the background, remembered for clean-up.
start() {
  local name="$1"
  shift
  containers+=("$name")
  docker run --detach --name "$name" "$@" > /dev/null
}

# Runs one of dev_stack_checks.py's checks inside a container.
checks_in() {
  docker exec --interactive "$1" python - "$2" < "$checks"
}

echo "== the dev tools image"
uid="$(docker run --rm "$tools" id -u)"
[ "$uid" != 0 ] || fail "the dev tools image runs as root"
echo "ok: runs as UID $uid"
docker run --rm "$tools" python -c \
  "import faker, httpx2, tools.bootstrap_database, tools.dev_ingress, tools.dev_start, tools.mock_oidc, tools.seed" \
  || fail "the dev tools image lacks a tool hosted dev runs"
echo "ok: holds the tools hosted dev runs"
for module in pytest tools.check_permissions tools.export_openapi; do
  if docker run --rm "$tools" python -c "import $module" > /dev/null 2>&1; then
    fail "the dev tools image holds $module"
  fi
  echo "ok: import $module fails"
done

# Hosted `dev`'s settings, as its Cloud Run service sets them, for the app and the ingress.
dev_env=(
  --env ROADMAPS_ENV=dev
  --env K_SERVICE=roadmaps-dev
  --env ROADMAPS_EDITOR_ORIGIN=https://dev.example
)
app_env=(
  "${dev_env[@]}"
  --env ROADMAPS_DATABASE_URL=postgresql+psycopg://roadmaps_app_login:roadmaps@127.0.0.1:5432/roadmaps
  --env ROADMAPS_ALLOWED_HOSTS=dev.example
  --env ROADMAPS_LOCAL_MOCK_OIDC_URL=http://127.0.0.1:8001
)

echo "== hosted dev's stack"
start "$run-postgres" --env POSTGRES_PASSWORD=dev-superuser --env POSTGRES_DB=roadmaps \
  "$postgres" -c listen_addresses=127.0.0.1
for _ in $(seq 60); do
  if docker exec "$run-postgres" pg_isready --quiet --host=127.0.0.1 --dbname=roadmaps; then
    break
  fi
  sleep 1
done
docker exec "$run-postgres" pg_isready --quiet --host=127.0.0.1 --dbname=roadmaps \
  || fail "PostgreSQL never became ready"
shared=(--network "container:$run-postgres")

start "$run-dev-oidc" "${shared[@]}" "${dev_env[@]}" \
  --env ROADMAPS_ADMIN_DATABASE_URL=postgresql+psycopg://postgres:dev-superuser@127.0.0.1:5432/roadmaps \
  "$tools"
checks_in "$run-dev-oidc" health || fail "dev-oidc"
# Read whole before searching: `grep -q` leaving a pipe early fails it under pipefail.
dev_oidc_log="$(docker logs "$run-dev-oidc" 2>&1)"
grep -qF '"dev_start.ready"' <<< "$dev_oidc_log" || fail "dev-oidc never logged dev_start.ready"
echo "ok: dev_start bootstrapped, migrated and seeded, then exec'd the mock"

start "$run-app" "${shared[@]}" "${app_env[@]}" "$prod" \
  python -m roadmaps_api.server --host 127.0.0.1 --port 8000
checks_in "$run-dev-oidc" ready || fail "app"

start "$run-ingress" "${shared[@]}" "${app_env[@]}" --env PORT=8080 "$tools" \
  python -m tools.dev_ingress
for _ in $(seq 30); do
  if checks_in "$run-dev-oidc" ingress > /dev/null 2>&1; then
    break
  fi
  sleep 1
done
checks_in "$run-dev-oidc" ingress || fail "the ingress"

echo "== the ingress strips IAP's identity and every cookie but the API's own"
start "$run-echo" --entrypoint python "$tools" -c "$(cat "$checks")" echo
start "$run-echo-ingress" --network "container:$run-echo" "${app_env[@]}" --env PORT=8080 \
  "$tools" python -m tools.dev_ingress
for _ in $(seq 30); do
  if checks_in "$run-echo" stripping > /dev/null 2>&1; then
    break
  fi
  sleep 1
done
checks_in "$run-echo" stripping || fail "the ingress's stripping"

echo "The dev stack passed every check."
