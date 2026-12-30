#!/usr/bin/env bash
# Proves the production image's container boundary (STY-118 S1-S5; TM-05, TM-20, TM-39 in
# docs/analysis/identity-threat-model.md) with Docker alone: no database, no browser, no
# network but the container's own loopback, so GitHub Actions' container-verify job and
# STY-125's Cloud Build build-prod step run the same proof.
#
#   scripts/container/verify-image.sh <image>
#
# - S3: the image runs as a non-root UID that can write nothing of the API's or the
#   editor's, and has no pip, faker, tools.seed or tools.mock_oidc.
# - S4: editor mode (ROADMAPS_SERVE_MODE unset, then `editor`) with any Cloud Run marker
#   and ROADMAPS_ENV other than `dev` refuses to start with the mock provider's URL, or
#   without a Google setting, naming each setting, never its value; with `dev`, it
#   refuses any Google setting on Cloud Run and the mock off it (STY-124 S1).
#   scripts/container/verify-dev-stack.sh proves hosted `dev` starting.
# - STY-254 S2: on Cloud Run the default command refuses a database URL that is not a
#   remote one verifying its server's certificate, with no password and no other query.
# - The default command serves editor mode on 0.0.0.0:$PORT with the editor's files and
#   their header tiers; hosted `dev`'s app command
#   (infra/envs/dev/containers/roadmaps.json) serves on 0.0.0.0:8000 alone (DEF-048);
#   public mode answers 404 on every editor and session path, and mounts the public
#   read, which fails closed with no database (S1, S2; STY-161; http_checks.py).
# - S5: a request uvicorn cannot parse leaves only JSON lines, with no message and no
#   value from the request.
# - STY-165 S5: the temporary Sheets import's console script answers --help with no
#   network, so the image is ready to run it as a one-off Cloud Run Job.
# - STY-104 S4, STY-263 S4, STY-259 S5: each platform operator command answers --help
#   with no network and, by the exact command its Cloud Run Job fixes, takes the image's
#   own environment beside Cloud Run's; create-tenant then stops at the configuration
#   nothing mounts, naming the file and no argument's value.
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "usage: $0 <image>" >&2
  exit 2
fi
image="$1"
checks="$(dirname "$0")/http_checks.py"
# shellcheck source=scripts/container/dev-containers.sh
source "$(dirname "$0")/dev-containers.sh"
planted="PLANTED-VALUE-7f3a"
containers=()

cleanup() {
  for container in "${containers[@]}"; do
    docker rm --force "$container" > /dev/null 2>&1 || true
  done
}
trap cleanup EXIT

fail() {
  echo "FAILED: $*" >&2
  exit 1
}

# A Cloud SQL URL as Cloud Run takes one (STY-254 S2), at an address reserved for
# documentation, where nothing answers.
database="postgresql+psycopg://roadmaps-editor%40example.iam@192.0.2.1/roadmaps"
verified="sslmode=verify-ca&sslrootcert=/run/cloud-sql/server-ca.pem"
database_url="$database?$verified"

# The editor's settings on its own host, with a Google client whose secret no log line
# may hold; no database answers. `editor_env` adds production's ROADMAPS_ENV.
base_env=(
  --env "ROADMAPS_DATABASE_URL=$database_url"
  --env ROADMAPS_ALLOWED_HOSTS=editor.example
  --env ROADMAPS_EDITOR_ORIGIN=https://editor.example
  --env ROADMAPS_GOOGLE_CLIENT_ID=verify-client-id
  --env "ROADMAPS_GOOGLE_CLIENT_SECRET=$planted"
  --env ROADMAPS_GOOGLE_ALLOWED_HD=wales.nhs.uk
)
editor_env=("${base_env[@]}" --env ROADMAPS_ENV=production)

echo "== S3: non-root, no dev dependency or local tool"
uid="$(docker run --rm "$image" id -u)"
[ "$uid" != 0 ] || fail "the image runs as root"
echo "ok: runs as UID $uid"
for module in faker tools.seed tools.mock_oidc; do
  if output="$(docker run --rm "$image" python -c "import $module" 2>&1)"; then
    fail "import $module succeeded"
  fi
  grep -q "^ModuleNotFoundError: " <<< "$output" || fail "import $module: $output"
  echo "ok: import $module fails with ModuleNotFoundError"
done
# Nothing the API's user can write where the API and the editor live, and no installer.
writable="$(docker run --rm "$image" find /opt/roadmaps /srv/roadmaps -writable)"
[ -z "$writable" ] || fail "writable by the API's user: $writable"
echo "ok: nothing under /opt/roadmaps or /srv/roadmaps is writable by the API's user"
if docker run --rm "$image" python -c "import pip" > /dev/null 2>&1; then
  fail "the image has pip"
fi
echo "ok: the image has no pip"

echo "== STY-165 S5: the Sheets import's entrypoint"
# Its help alone: no sheet is read and no database is reached, with no network at all.
import_help="$(docker run --rm --network none "$image" roadmaps-import-sheets --help)" \
  || fail "roadmaps-import-sheets --help failed"
grep -qF -- "--skip-quarantined" <<< "$import_help" \
  || fail "roadmaps-import-sheets --help: $import_help"
echo "ok: roadmaps-import-sheets --help runs with no network"

# Expects output $2 to log `settings.invalid` naming $1 and to hold no planted value; $3
# says how the command was run.
names_refusal() {
  local named="$1" output="$2" run="$3"
  if grep -qF "$planted" <<< "$output"; then
    fail "a log line holds a value ($run)"
  fi
  grep -F '"settings.invalid"' <<< "$output" | grep -qF "\"$named\"" \
    || fail "no settings.invalid naming $named ($run): $output"
  echo "ok: refused, naming $named ($run)"
}

echo "== STY-104 S4, STY-263 S4, STY-259 S5: the platform operator commands"
platform_commands=(
  create-tenant invite-admin revoke-invitation
  lookup-person disable-person enable-person remove-identity
)
venv=/opt/roadmaps/venv/bin
# Runs a platform command by the exact argv its job fixes, with Cloud Run's variables and
# no network. Docker sets HOSTNAME, which Cloud Run does not document, so `env` takes it
# out.
run_job() {
  local command="$1"
  shift
  docker run --rm --network none \
    --env "CLOUD_RUN_JOB=roadmaps-$command" \
    --env "CLOUD_RUN_EXECUTION=roadmaps-$command-x7k2p" \
    --env CLOUD_RUN_TASK_INDEX=0 \
    --env CLOUD_RUN_TASK_ATTEMPT=0 \
    --env CLOUD_RUN_TASK_COUNT=1 \
    "$image" env -u HOSTNAME "$venv/python" -I "$venv/roadmaps-$command" "$@" 2>&1
}
for command in "${platform_commands[@]}"; do
  command_help="$(docker run --rm --network none "$image" "roadmaps-$command" --help)" \
    || fail "roadmaps-$command --help failed"
  grep -qF "usage: roadmaps-$command" <<< "$command_help" \
    || fail "roadmaps-$command --help: $command_help"
  echo "ok: roadmaps-$command --help runs with no network"
  # The environment is checked first, so refusing the stray argument is past it.
  status=0
  output="$(run_job "$command" "$planted")" || status=$?
  { [ "$status" = 2 ] && grep -qF '"platform.invalid_arguments"' <<< "$output"; } \
    || fail "roadmaps-$command as its job runs it ended with exit status $status: $output"
  if grep -qF "$planted" <<< "$output"; then
    fail "roadmaps-$command repeats an argument"
  fi
  echo "ok: roadmaps-$command takes the image's environment and Cloud Run's, isolated"
done
# Through the import of its own code, to the file nothing mounts here.
status=0
output="$(run_job create-tenant --tenant-slug verify --name-en "$planted" \
  --email "$planted@dhcw.example" --provider google)" || status=$?
[ "$status" = 1 ] || fail "roadmaps-create-tenant ended with exit status $status: $output"
names_refusal /run/roadmaps/platform.json "$output" "roadmaps-create-tenant with no file mounted"

echo "== STY-267 S2: the unread operator-output clean-up command"
status=0
output="$(docker run --rm --network none \
  --env CLOUD_RUN_JOB=roadmaps-purge-operator-outputs \
  "$image" "$venv/python" -I "$venv/roadmaps-purge-operator-outputs" "$planted" 2>&1)" \
  || status=$?
{ [ "$status" = 2 ] && grep -qF '"purge.invalid_args"' <<< "$output"; } \
  || fail "roadmaps-purge-operator-outputs with an arg ended with exit status $status: $output"
if grep -qF "$planted" <<< "$output"; then
  fail "roadmaps-purge-operator-outputs repeats an argument"
fi
status=0
output="$(docker run --rm --network none \
  --env CLOUD_RUN_JOB=roadmaps-purge-operator-outputs \
  --env "ROADMAPS_DATABASE_URL=$planted" \
  "$image" "$venv/python" -I "$venv/roadmaps-purge-operator-outputs" 2>&1)" \
  || status=$?
[ "$status" = 1 ] || fail "roadmaps-purge-operator-outputs with ROADMAPS_* ended with $status: $output"
names_refusal ROADMAPS_DATABASE_URL "$output" "roadmaps-purge-operator-outputs with ROADMAPS_*"
status=0
output="$(docker run --rm --network none \
  --env CLOUD_RUN_JOB=roadmaps-purge-operator-outputs \
  "$image" "$venv/python" "$venv/roadmaps-purge-operator-outputs" 2>&1)" \
  || status=$?
[ "$status" = 1 ] || fail "roadmaps-purge-operator-outputs without -I ended with $status: $output"
names_refusal "python -I" "$output" "roadmaps-purge-operator-outputs without -I"
status=0
output="$(docker run --rm --network none \
  --env CLOUD_RUN_JOB=roadmaps-purge-operator-outputs \
  "$image" "$venv/python" -I "$venv/roadmaps-purge-operator-outputs" 2>&1)" \
  || status=$?
{ [ "$status" = 1 ] && grep -qF '"purge.failed"' <<< "$output" \
  && grep -qF '"platform_operator_output"' <<< "$output"; } \
  || fail "roadmaps-purge-operator-outputs with no network ended with $status: $output"
echo "ok: roadmaps-purge-operator-outputs fails closed in isolated mode with no network"

# Starts the image's default command with the editor's settings and those given, and
# expects it to stop with exit status 1, having logged `settings.invalid` naming $1 and
# no planted value.
refuses() {
  local named="$1"
  shift
  local output status=0
  # Named and remembered, so a run that does start is removed whatever the timeout kills.
  local name="verify-image-$$-${#containers[@]}"
  containers+=("$name")
  output="$(timeout 60 docker run --rm --name "$name" "${base_env[@]}" "$@" "$image" 2>&1)" \
    || status=$?
  [ "$status" = 1 ] || fail "started with exit status $status ($*)"
  names_refusal "$named" "$output" "$*"
}

echo "== S4: Cloud Run refuses the mock provider and a missing Google setting"
mock_loopback="ROADMAPS_LOCAL_MOCK_OIDC_URL=http://127.0.0.1:9"
for marker in K_SERVICE CLOUD_RUN_JOB CLOUD_RUN_WORKER_POOL; do
  refuses ROADMAPS_LOCAL_MOCK_OIDC_URL --env "$marker=roadmaps" --env "$mock_loopback"
done
# Each ROADMAPS_ENV but `dev` (STY-124), unset included, which takes production's rules.
for environment in production local test unset; do
  settings=(--env K_SERVICE=roadmaps)
  [ "$environment" = unset ] || settings+=(--env "ROADMAPS_ENV=$environment")
  refuses ROADMAPS_LOCAL_MOCK_OIDC_URL "${settings[@]}" --env "$mock_loopback"
  refuses ROADMAPS_GOOGLE_CLIENT_ID "${settings[@]}" --env ROADMAPS_GOOGLE_CLIENT_ID=
done
# Editor mode named, not only by default; a non-loopback HTTPS mock; each Google setting.
on_cloud_run=(--env K_SERVICE=roadmaps --env ROADMAPS_ENV=production)
refuses ROADMAPS_LOCAL_MOCK_OIDC_URL "${on_cloud_run[@]}" --env ROADMAPS_SERVE_MODE=editor \
  --env "$mock_loopback"
refuses ROADMAPS_LOCAL_MOCK_OIDC_URL "${on_cloud_run[@]}" \
  --env "ROADMAPS_LOCAL_MOCK_OIDC_URL=https://mock.example"
refuses ROADMAPS_GOOGLE_CLIENT_SECRET "${on_cloud_run[@]}" --env ROADMAPS_GOOGLE_CLIENT_SECRET=
refuses ROADMAPS_GOOGLE_ALLOWED_HD "${on_cloud_run[@]}" --env ROADMAPS_GOOGLE_ALLOWED_HD=
# `dev` (STY-124 S1): on Cloud Run, the mock is its only provider; off it, `dev` is
# production, so the mock is refused there.
refuses ROADMAPS_GOOGLE_CLIENT_ID --env K_SERVICE=roadmaps --env ROADMAPS_ENV=dev \
  --env "$mock_loopback"
refuses ROADMAPS_LOCAL_MOCK_OIDC_URL --env ROADMAPS_ENV=dev --env "$mock_loopback"

echo "== STY-254 S2: Cloud Run refuses a database URL it cannot send a token to"
for refused in \
  "postgresql+psycopg://roadmaps@127.0.0.1/roadmaps?$verified" \
  "postgresql+psycopg://roadmaps:$planted@192.0.2.1/roadmaps?$verified" \
  "$database_url&hostaddr=127.0.0.1" \
  "$database?sslmode=verify-ca" \
  "$database"; do
  refuses ROADMAPS_DATABASE_URL "${on_cloud_run[@]}" --env "ROADMAPS_DATABASE_URL=$refused"
done

# Starts a container in the background with no network but its own loopback, so none asks
# a build machine's metadata server for a token. It is remembered for clean-up, and
# `started` set to its ID: called in this shell, never in a `$(...)` subshell, which would
# forget it.
start() {
  started="$(docker run --detach --network none "$@")"
  containers+=("$started")
}

echo "== S1, S5: the default command in editor mode"
start "${editor_env[@]}" --env K_SERVICE=roadmaps-editor "$image"
editor="$started"
docker exec --interactive "$editor" python - editor < "$checks" || fail "editor mode"
docker stop "$editor" > /dev/null
logs="$(docker logs "$editor" 2>&1)"
if grep -qF "$planted" <<< "$logs"; then
  fail "a log line holds a value from a request"
fi
# Every line is one JSON object; uvicorn's warning for the request it could not parse
# has no message.
docker run --rm --interactive "$image" python -c '
import json, sys
lines = [json.loads(line) for line in sys.stdin if line.strip()]
uvicorn = [line for line in lines if line["logger"].startswith("uvicorn")]
assert uvicorn, "no uvicorn warning for the malformed request"
assert not [line for line in uvicorn if "message" in line], "a uvicorn line holds a message"
' <<< "$logs" || fail "the server's log lines"
echo "ok: the server's log lines are JSON, with no message from uvicorn"

echo "== hosted dev's app command"
mapfile -t app_command < <(dev_command "$image" roadmaps app)
[ "${#app_command[@]}" -gt 0 ] || fail "no app command in $dev_containers/roadmaps.json"
start "${editor_env[@]}" --env K_SERVICE=roadmaps-editor "$image" "${app_command[@]}"
sidecar="$started"
docker exec --interactive "$sidecar" python - sidecar < "$checks" || fail "hosted dev's app command"

echo "== S2: public mode"
start --env ROADMAPS_SERVE_MODE=public --env K_SERVICE=roadmaps-public \
  --env "ROADMAPS_DATABASE_URL=$database_url" \
  --env ROADMAPS_ALLOWED_HOSTS=public.example "$image"
public="$started"
docker exec --interactive "$public" python - public < "$checks" || fail "public mode"

echo "The image passed every check."
