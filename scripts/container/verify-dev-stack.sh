#!/usr/bin/env bash
# Proves hosted `dev`'s stacks, the editor's (STY-124 S1, S2; ADR-018 _EPC-023
# amendments_) and the public read's (STY-163 S1), with Docker alone, as one Cloud Run
# instance runs each: every container of a stack shares its PostgreSQL sidecar's network
# namespace, and so one loopback, on which each reaches the others. Each listens on the
# namespace's interfaces, where Cloud Run's startup probes connect (DEF-048).
#
#   scripts/container/verify-dev-stack.sh <production image> <dev tools image>
#
# - The `dev` tools image runs as a non-root UID, and holds the tools hosted `dev` runs,
#   faker and httpx2, but not the rest of the API's dev dependencies or tools.
# - The editor's stack, `roadmaps`: postgres (the stock image `dev` runs, by digest,
#   refusing every login from off loopback), then dev-oidc (`tools.dev_start`:
#   bootstrap, migrate and seed, then the hosted mock, /health 200), then app (the
#   unchanged production image with `dev`'s command, /ready 200), then ingress
#   (`tools.dev_ingress` on 8080), each with ROADMAPS_ENV=dev and a Cloud Run marker, as
#   hosted `dev` sets them. Each stack's PostgreSQL image and every command are its
#   service's infra/envs/dev/containers/<service>.json's (dev-containers.sh).
# - Through the ingress: /ready, and a sign-in start's redirect to the editor's
#   /__dev-oidc/authorize and its 200 with the hosted mock's headers
#   (dev_stack_checks.py).
# - A second ingress, in front of an echo of each request in place of the app and the
#   mock, passes on none of IAP's identity headers, and no cookie but the API's own to
#   the app and none to the mock, and forwards no other mock path or /_test/*, dot
#   segments included.
# - The public read's stack, `roadmaps-public`: postgres, then dev-seed
#   (`tools.dev_start --seed-only`:
#   bootstrap, migrate and seed, then `tools.dev_health`, never the mock, without the
#   admin URL, /health 200 alone), then app (`ROADMAPS_SERVE_MODE=public` as
#   `roadmaps_site_reader_login`, /ready 200), then ingress. Through it: /ready, the
#   public read of the seeded `dhcw` with public mode's headers and a trace's ID, and
#   another host refused. A public ingress in front of an echo passes on no cookie and
#   none of IAP's identity headers, keeps Host, and forwards no mock path, the sign-in
#   page's included, and no /_test/*, dot segments included.
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "usage: $0 <production image> <dev tools image>" >&2
  exit 2
fi
prod="$1"
tools="$2"
here="$(dirname "$0")"
checks="$here/dev_stack_checks.py"
# shellcheck source=scripts/container/dev-containers.sh
source "$here/dev-containers.sh"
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
  "import faker, httpx2, tools.bootstrap_database, tools.dev_health, tools.dev_ingress, tools.dev_start, tools.mock_oidc, tools.seed" \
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

# Reads service $2's command for its container $3, run from image $1, into the array
# `container_command`, failing when there is none.
read_command() {
  mapfile -t container_command < <(dev_command "$1" "$2" "$3")
  [ "${#container_command[@]}" -gt 0 ] || fail "no $3 command in $dev_containers/$2.json"
}

# Starts PostgreSQL as infra/envs/dev/service.tf starts it for service $2, as container
# $1, from the image it sets `postgres` to, and waits until it is ready.
start_postgres() {
  postgres="$(dev_postgres_image "$prod" "$2")"
  [ -n "$postgres" ] || fail "no postgres image in $dev_containers/$2.json"
  start "$1" --env POSTGRES_PASSWORD=dev-superuser --env POSTGRES_DB=roadmaps \
    --env POSTGRES_HOST_AUTH_METHOD=reject "$postgres" -c listen_addresses=0.0.0.0
  for _ in $(seq 60); do
    if docker exec "$1" pg_isready --quiet --host=127.0.0.1 --dbname=roadmaps; then
      return
    fi
    sleep 1
  done
  fail "PostgreSQL ($1) never became ready"
}

# Starts service $5's ingress as container $1, in the network namespace $2, with the
# settings that follow, then waits until check $3 passes through it, run in container $4.
start_ingress() {
  local name="$1" namespace="$2" check="$3" runner="$4" service="$5"
  shift 5
  read_command "$tools" "$service" ingress
  start "$name" --network "container:$namespace" "$@" --env PORT=8080 "$tools" \
    "${container_command[@]}"
  for _ in $(seq 30); do
    if checks_in "$runner" "$check" > /dev/null 2>&1; then
      break
    fi
    sleep 1
  done
  checks_in "$runner" "$check" || fail "the ingress ($name): $check"
}

echo "== hosted dev's editor stack"
start_postgres "$run-postgres" roadmaps
shared=(--network "container:$run-postgres")

# From another container, its password opens nothing.
address="$(docker inspect --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$run-postgres")"
[ -n "$address" ] || fail "PostgreSQL has no address off loopback"
if refused="$(docker run --rm --env PGPASSWORD=dev-superuser "$postgres" \
  psql --host="$address" --username=postgres --dbname=roadmaps --command='select 1' 2>&1)"; then
  fail "PostgreSQL took a login from off loopback"
fi
grep -qF "pg_hba.conf rejects connection" <<< "$refused" \
  || fail "PostgreSQL's refusal from off loopback: $refused"
echo "ok: PostgreSQL refuses a login from off loopback"

read_command "$tools" roadmaps dev-oidc
start "$run-dev-oidc" "${shared[@]}" "${dev_env[@]}" \
  --env ROADMAPS_ADMIN_DATABASE_URL=postgresql+psycopg://postgres:dev-superuser@127.0.0.1:5432/roadmaps \
  "$tools" "${container_command[@]}"
checks_in "$run-dev-oidc" health || fail "dev-oidc"
# Read whole before searching: `grep -q` leaving a pipe early fails it under pipefail.
dev_oidc_log="$(docker logs "$run-dev-oidc" 2>&1)"
grep -qF '"dev_start.ready"' <<< "$dev_oidc_log" || fail "dev-oidc never logged dev_start.ready"
echo "ok: dev_start bootstrapped, migrated and seeded, then exec'd the mock"

read_command "$prod" roadmaps app
start "$run-app" "${shared[@]}" "${app_env[@]}" "$prod" "${container_command[@]}"
checks_in "$run-dev-oidc" ready || fail "app"

start_ingress "$run-ingress" "$run-postgres" ingress "$run-dev-oidc" roadmaps "${app_env[@]}"

echo "== the ingress strips IAP's identity and every cookie but the API's own"
start "$run-echo" --entrypoint python "$tools" -c "$(cat "$checks")" echo
start_ingress "$run-echo-ingress" "$run-echo" stripping "$run-echo" roadmaps "${app_env[@]}"

# Hosted `dev`'s public read's settings, for the app and the ingress: public mode refuses
# every editor, session and sign-in setting.
public_env=(
  --env ROADMAPS_ENV=dev
  --env K_SERVICE=roadmaps-public
)
public_app_env=(
  "${public_env[@]}"
  --env ROADMAPS_SERVE_MODE=public
  --env ROADMAPS_DATABASE_URL=postgresql+psycopg://roadmaps_site_reader_login:roadmaps@127.0.0.1:5432/roadmaps
  --env ROADMAPS_ALLOWED_HOSTS=dev.example
)

echo "== hosted dev's public read stack"
start_postgres "$run-public-postgres" roadmaps-public
public_shared=(--network "container:$run-public-postgres")
read_command "$tools" roadmaps-public dev-seed
start "$run-dev-seed" "${public_shared[@]}" "${public_env[@]}" \
  --env ROADMAPS_ADMIN_DATABASE_URL=postgresql+psycopg://postgres:dev-superuser@127.0.0.1:5432/roadmaps \
  "$tools" "${container_command[@]}"
checks_in "$run-dev-seed" seed || fail "dev-seed"
dev_seed_log="$(docker logs "$run-dev-seed" 2>&1)"
grep -qF '"dev_start.ready"' <<< "$dev_seed_log" || fail "dev-seed never logged dev_start.ready"
echo "ok: dev_start --seed-only bootstrapped, migrated and seeded, then exec'd /health alone"

read_command "$prod" roadmaps-public app
start "$run-public-app" "${public_shared[@]}" "${public_app_env[@]}" "$prod" "${container_command[@]}"
checks_in "$run-dev-seed" ready || fail "the public read's app"
start_ingress "$run-public-ingress" "$run-public-postgres" public "$run-dev-seed" \
  roadmaps-public "${public_app_env[@]}"

echo "== the public read's ingress strips IAP's identity and every cookie"
start "$run-public-echo" --entrypoint python "$tools" -c "$(cat "$checks")" echo
start_ingress "$run-public-echo-ingress" "$run-public-echo" public-stripping \
  "$run-public-echo" roadmaps-public "${public_app_env[@]}"

echo "The dev stacks passed every check."
