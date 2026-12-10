#!/usr/bin/env bash
# Give a git worktree ports of its own, so several sessions (T3 Code threads,
# parallel agents) can run each app's dev server and E2E suite (`pnpm editor:dev`,
# `pnpm site:test:e2e`, `pnpm api:dev`, …) side by side on one host.
#
# Each worktree claims a numbered slot, and the slot fixes a block of host
# ports, written to .env.worktree at the repository's root, one file for every
# app. Each app's vite.config.ts and playwright.config.ts (and the public site's
# Lighthouse script) read that file through scripts/worktree/dev-ports.ts, and the
# API's commands through apps/api/scripts/api.sh, which also names the slot's
# database container's Compose project from it. Without it a main checkout keeps
# the canonical ports (the editor 5173 dev and 4173 preview and E2E, the public
# site 5174 and 4174, the API 8000, the local mock OIDC provider 8001 and its
# database 15432); in a linked worktree dev-ports.ts stops, naming setup.
#
#   setup      claim a slot, write .env.worktree, install dependencies (pnpm's,
#              and the API's with uv), create apps/editor/.env.local (idempotent:
#              t3.json runs it on create)
#   claim      claim (or confirm) a slot and write .env.worktree without installing
#              dependencies; a no-op in a main checkout without .env.worktree
#              (`--quiet` skips printing info)
#   teardown   stop whatever listens on the slot's ports, remove the slot's
#              database container and its volume, release the slot
#   reap       reclaim slots and databases of deleted worktrees, reclaim slots and
#              databases of live worktrees idle for RE_WORKTREE_SLOT_IDLE_DAYS
#              (default 3 days) without deleting the worktree, and stop idle
#              database containers (keeping volume and slot) of active worktrees
#              idle for RE_WORKTREE_DB_IDLE_HOURS (default 6 hours); t3.json runs
#              it on settle
#   info       print this worktree's ports and refresh its slot's activity time
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="$ROOT/.env.worktree"
REGISTRY="${RE_WORKTREE_REGISTRY:-${XDG_STATE_HOME:-$HOME/.local/state}/roadmaps/worktree-slots}"
LOCK="$REGISTRY/.lock"
# Below Linux's ephemeral range (32768+), so an outbound connection's source
# port never squats on a slot's block, and above the 20000–20999 block that
# other repositories on this host claim with the same scheme.
PORT_BASE=21000
MAX_SLOT=99
# A slot's ports, in offset order from its base: the one place the layout is
# written down.
PORT_VARS=(DEV_PORT PREVIEW_PORT SITE_DEV_PORT SITE_PREVIEW_PORT API_PORT DB_PORT OIDC_PORT EDITOR_API_PREVIEW_PORT EDITOR_FULL_STACK_PORT)
# Each slot owns a block of 10 from PORT_BASE + 10 * slot: an 11th port would be the
# next slot's first.
if [ "${#PORT_VARS[@]}" -gt 10 ]; then
  echo "worktree: ${#PORT_VARS[@]} ports overrun a slot's block of 10; widen the block in worktree.sh and dev-ports.ts together" >&2
  exit 1
fi

# The Compose project of a slot's database container (apps/api/compose.yaml).
db_project() {
  echo "roadmaps-slot-$1"
}

# Removes a slot's database container and its volume, so the slot's next worktree
# starts with an empty database, and the containers apps/api/scripts/api.sh's image
# commands run outside Compose under the project's name (which would otherwise hold
# EDITOR_FULL_STACK_PORT). By project name alone, with no Compose file, so it
# works for a worktree already deleted. Fails, naming the fix, when Docker is installed
# but cannot remove them (its daemon stopped, say): the caller then keeps the slot, so
# no worktree inherits the data. A host without Docker has no database to remove.
remove_database() {
  command -v docker >/dev/null 2>&1 || return 0
  # `docker rm` may fail for a container that is not there, so only Compose's answer counts.
  ( cd / && { docker rm --force "$1-image-smoke" "$1-image-e2e" "$1-image-e2e-oidc" >/dev/null 2>&1 || true; } \
    && docker compose --project-name "$1" down --volumes --remove-orphans >/dev/null 2>&1 ) && return 0
  echo "worktree: could not remove Compose project $1; start Docker and rerun, or run docker compose --project-name $1 down --volumes" >&2
  return 1
}

# Stops and removes a slot's database container while keeping its data volume,
# .env.worktree and slot, so the next api:dev or api:test restarts it with its data.
stop_database() {
  command -v docker >/dev/null 2>&1 || return 0
  ( cd / && docker compose --project-name "$1" down >/dev/null 2>&1 ) && return 0
  echo "worktree: could not stop Compose project $1" >&2
  return 1
}

# Validates an ASCII non-negative integer before arithmetic expansion.
require_non_negative_int() {
  local LC_ALL=C
  if [[ ! "$2" =~ ^[0-9]+$ ]]; then
    echo "worktree: $1 must be a non-negative integer, got '$2'" >&2
    exit 1
  fi
}

db_idle_seconds() {
  if [ -n "${RE_WORKTREE_DB_IDLE_SECONDS:-}" ]; then
    require_non_negative_int RE_WORKTREE_DB_IDLE_SECONDS "$RE_WORKTREE_DB_IDLE_SECONDS"
    printf '%s\n' "$RE_WORKTREE_DB_IDLE_SECONDS"
  else
    local hours="${RE_WORKTREE_DB_IDLE_HOURS:-6}"
    require_non_negative_int RE_WORKTREE_DB_IDLE_HOURS "$hours"
    printf '%s\n' $((hours * 3600))
  fi
}

slot_idle_seconds() {
  if [ -n "${RE_WORKTREE_SLOT_IDLE_SECONDS:-}" ]; then
    require_non_negative_int RE_WORKTREE_SLOT_IDLE_SECONDS "$RE_WORKTREE_SLOT_IDLE_SECONDS"
    printf '%s\n' "$RE_WORKTREE_SLOT_IDLE_SECONDS"
  else
    local days="${RE_WORKTREE_SLOT_IDLE_DAYS:-3}"
    require_non_negative_int RE_WORKTREE_SLOT_IDLE_DAYS "$days"
    printf '%s\n' $((days * 86400))
  fi
}

# Stored under a dot-prefixed directory so older worktrees' `[0-9]*` registry globs
# ignore it.
db_used_file() {
  printf '%s\n' "$REGISTRY/.db-used/$1"
}

touch_slot() {
  [ -f "$REGISTRY/$1" ] && touch "$REGISTRY/$1" 2>/dev/null || true
}

file_mtime() {
  [ -e "$1" ] || return 1
  local ts LC_ALL=C
  ts="$(stat -c %Y "$1" 2>/dev/null || stat -f %m "$1" 2>/dev/null)" || return 1
  [[ "$ts" =~ ^[0-9]+$ ]] || return 1
  printf '%s\n' "$ts"
}

canonical_dir() {
  ( cd -- "$1" 2>/dev/null && pwd -P )
}

same_dir() {
  local a b
  a="$(canonical_dir "$1")" || return 1
  b="$(canonical_dir "$2")" || return 1
  [ "$a" = "$b" ]
}

parse_iso_epoch() {
  local raw="$1" ts="" trimmed LC_ALL=C
  [ -n "$raw" ] || return 1
  trimmed="${raw%%.*}"
  trimmed="${trimmed%Z}"
  ts="$(date -u -d "$raw" +%s 2>/dev/null || date -j -u -f "%Y-%m-%dT%H:%M:%S" "$trimmed" +%s 2>/dev/null || true)"
  [[ "$ts" =~ ^[0-9]+$ ]] || return 1
  printf '%s\n' "$ts"
}

# Newest mtime across the slot file, its .db-used stamp, .env.worktree, and a linked
# worktree's git HEAD and index.
slot_last_activity() {
  local slot="$1" path="$2" newest=0 ts gitdir_line gitdir sub
  for candidate in "$REGISTRY/$slot" "$(db_used_file "$slot")" "$path/.env.worktree"; do
    if ts="$(file_mtime "$candidate")"; then
      [ "$ts" -gt "$newest" ] && newest="$ts"
    fi
  done
  if [ -f "$path/.git" ]; then
    gitdir_line="$(sed -n '1s/^gitdir:[[:space:]]*//p' "$path/.git" 2>/dev/null || true)"
    if [ -n "$gitdir_line" ]; then
      case "$gitdir_line" in
        /*) gitdir="$gitdir_line" ;;
        *) gitdir="$path/$gitdir_line" ;;
      esac
      for sub in HEAD index; do
        if ts="$(file_mtime "$gitdir/$sub")"; then
          [ "$ts" -gt "$newest" ] && newest="$ts"
        fi
      done
    fi
  fi
  [ "$newest" -gt 0 ] || return 1
  printf '%s\n' "$newest"
}

# Lazily snapshots running Compose `db` containers once per reap_stale_slots run.
# Returns 0 if Docker is absent or `docker ps` succeeded; returns 1 if Docker failed.
ensure_running_dbs() {
  if [ "$RUNNING_DBS_LOADED" = true ]; then
    [ "$RUNNING_DBS_OK" = true ]
    return
  fi
  RUNNING_DBS_LOADED=true
  if ! command -v docker >/dev/null 2>&1; then
    RUNNING_DBS=""
    RUNNING_DBS_OK=true
    return 0
  fi
  if RUNNING_DBS="$(docker ps --filter "label=com.docker.compose.service=db" \
    --format '{{.Label "com.docker.compose.project"}} {{.ID}}' 2>/dev/null)"; then
    RUNNING_DBS_OK=true
    return 0
  fi
  RUNNING_DBS=""
  RUNNING_DBS_OK=false
  return 1
}

running_db_container() {
  local project="$1" p cid
  while IFS=' ' read -r p cid; do
    if [ "$p" = "$project" ] && [ -n "$cid" ]; then
      printf '%s\n' "$cid"
      return 0
    fi
  done <<<"$RUNNING_DBS"
  return 1
}

container_started_epoch() {
  local started
  started="$(docker inspect --format '{{.State.StartedAt}}' "$1" 2>/dev/null)" || return 1
  parse_iso_epoch "$started"
}

# Succeeds (exit 0) only when PostgreSQL reports zero active client backends; fails safe
# on any error or non-numeric output so an uninspectable database is never stopped.
db_is_idle() {
  local count LC_ALL=C
  count="$(docker exec -e PGCONNECT_TIMEOUT=3 "$1" \
    psql --username=roadmaps --dbname=postgres --tuples-only --no-align \
    --command="SELECT count(*) FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND backend_type = 'client backend'" \
    2>/dev/null)" || return 1
  count="${count//[[:space:]]/}"
  [ "$count" = "0" ]
}

port_in_use() {
  (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null || (exec 3<>"/dev/tcp/::1/$1") 2>/dev/null
}

# A symlink lock rather than flock(1), which macOS lacks: `ln -s` creates it
# atomically with its owner's pid as the target, so a waiter breaks only a lock
# whose process has died, never a slow one.
lock() {
  local tries=0 owner
  mkdir -p "$REGISTRY"
  until ln -s "$$" "$LOCK" 2>/dev/null; do
    owner="$(readlink "$LOCK" 2>/dev/null || true)"
    if [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null && break_dead_lock "$owner"; then
      continue
    fi
    tries=$((tries + 1))
    # Wait budget is RE_WORKTREE_LOCK_TRIES * RE_WORKTREE_LOCK_POLL (60s by default).
    [ "$tries" -lt "${RE_WORKTREE_LOCK_TRIES:-600}" ] || {
      echo "worktree: registry lock held by pid ${owner:-?}; remove $LOCK and each $LOCK.break* if no worktree command is running" >&2
      exit 1
    }
    sleep "${RE_WORKTREE_LOCK_POLL:-0.1}"
  done
  # Released however the script ends: Ctrl-C, a terminal or T3 stopping it, or an error.
  trap unlock EXIT
  trap 'unlock; exit 130' INT
  trap 'unlock; exit 143' TERM
}

# Removes the lock if the dead owner still holds it. Under a second lock, so a
# waiter that saw the dead owner never removes the lock another waiter has
# taken since: it re-reads the owner first. Fails while another waiter holds
# the second lock, so the caller waits its turn. A second lock whose holder died
# mid-break is removed the same way, under a third named after that holder, which
# only one waiter can take: the dead holder's second lock is gone before any
# other waiter re-reads it, so none removes the second lock a live waiter has
# taken since. A third lock left by a crash runs the wait out to the error.
break_dead_lock() {
  local breaker
  if ! ln -s "$$" "$LOCK.break" 2>/dev/null; then
    breaker="$(readlink "$LOCK.break" 2>/dev/null || true)"
    if [ -n "$breaker" ] && ! kill -0 "$breaker" 2>/dev/null \
      && ln -s "$$" "$LOCK.break.$breaker" 2>/dev/null; then
      [ "$(readlink "$LOCK.break" 2>/dev/null || true)" = "$breaker" ] && rm -f "$LOCK.break"
      rm -f "$LOCK.break.$breaker"
    fi
    return 1
  fi
  [ "$(readlink "$LOCK" 2>/dev/null || true)" = "$1" ] && rm -f "$LOCK"
  rm -f "$LOCK.break"
}

unlock() {
  rm -f "$LOCK"
  trap - EXIT INT TERM
}

# Each slot file holds its worktree's path. Under the lock, this reaps:
#   1. Deleted worktrees (path gone and unlisted by git): remove DB + volume and free slot.
#   2. Live worktrees idle for slot_idle_seconds (default 3 days, never this checkout,
#      never with listening ports or active DB clients): remove DB + volume, remove
#      .env.worktree if it names this slot, and free the slot, keeping the worktree intact.
#   3. Live worktrees whose running DB has been idle for db_idle_seconds (default 6 hours,
#      no listening app ports and zero active DB clients): stop only the DB container,
#      keeping its volume, .env.worktree and slot.
reap_stale_slots() {
  local file slot path listed now db_ttl slot_ttl project cid
  local activity db_stamp started_ts slot_db_port_num
  local RUNNING_DBS="" RUNNING_DBS_LOADED=false RUNNING_DBS_OK=false
  local LC_ALL=C

  db_ttl="$(db_idle_seconds)"
  slot_ttl="$(slot_idle_seconds)"
  now="$(date +%s)"
  listed="$(git -C "$ROOT" worktree list --porcelain 2>/dev/null || true)"

  for file in "$REGISTRY"/[0-9]*; do
    [ -e "$file" ] || continue
    slot="$(basename "$file")"
    [[ "$slot" =~ ^[1-9][0-9]?$ ]] || continue
    path="$(sed -n 1p "$file")"
    project="$(db_project "$slot")"

    if [ ! -d "$path" ]; then
      grep -qxF "worktree $path" <<<"$listed" && continue
      # Kept until its database is gone, so the slot's next worktree starts empty.
      remove_database "$project" || continue
      rm -f "$file" "$(db_used_file "$slot")"
      echo "worktree: reclaimed slot $slot from deleted $path"
      continue
    fi

    activity="$(slot_last_activity "$slot" "$path")" || continue
    if ! db_stamp="$(file_mtime "$(db_used_file "$slot")")"; then
      db_stamp="$(file_mtime "$file")" || continue
    fi

    # Fast path: fresh live worktrees need no port probes or Docker calls.
    if [ $((now - activity)) -lt "$slot_ttl" ] && [ $((now - db_stamp)) -lt "$db_ttl" ]; then
      continue
    fi

    ensure_running_dbs || continue
    cid=""
    cid="$(running_db_container "$project")" || cid=""

    started_ts=""
    if [ -n "$cid" ]; then
      started_ts="$(container_started_epoch "$cid")" || started_ts=""
      if [ -n "$started_ts" ]; then
        [ "$started_ts" -gt "$activity" ] && activity="$started_ts"
        [ "$started_ts" -gt "$db_stamp" ] && db_stamp="$started_ts"
      fi
    fi

    # Tier 2: reclaim idle slot of another live worktree without deleting the worktree.
    if [ $((now - activity)) -ge "$slot_ttl" ] && ! same_dir "$path" "$ROOT"; then
      if slot_app_ports_free "$slot"; then
        if [ -n "$cid" ]; then
          db_is_idle "$cid" || continue
        else
          slot_db_port_num="$(slot_db_port "$slot")" && port_in_use "$slot_db_port_num" && continue
        fi
        remove_database "$project" || continue
        if [ -f "$path/.env.worktree" ] && grep -qx "WORKTREE_SLOT=$slot" "$path/.env.worktree" 2>/dev/null; then
          rm -f "$path/.env.worktree"
        fi
        rm -f "$file" "$(db_used_file "$slot")"
        echo "worktree: reclaimed idle slot $slot from $path"
        continue
      fi
    fi

    # Tier 1: stop an idle running DB container while keeping its volume, .env.worktree and slot.
    if [ -n "$cid" ] && [ $((now - db_stamp)) -ge "$db_ttl" ]; then
      slot_app_ports_free "$slot" || continue
      db_is_idle "$cid" || continue
      stop_database "$project" || continue
      echo "worktree: stopped idle database for slot $slot ($path)"
    fi
  done
}

slot_ports_free() {
  local base=$((PORT_BASE + $1 * 10)) offset
  for offset in "${!PORT_VARS[@]}"; do
    port_in_use $((base + offset)) && return 1
  done
  return 0
}

slot_app_ports_free() {
  local base=$((PORT_BASE + $1 * 10)) offset
  for offset in "${!PORT_VARS[@]}"; do
    [ "${PORT_VARS[$offset]}" = DB_PORT ] && continue
    port_in_use $((base + offset)) && return 1
  done
  return 0
}

slot_db_port() {
  local base=$((PORT_BASE + $1 * 10)) offset
  for offset in "${!PORT_VARS[@]}"; do
    if [ "${PORT_VARS[$offset]}" = DB_PORT ]; then
      printf '%s\n' $((base + offset))
      return 0
    fi
  done
  return 1
}

# Prints the slot the registry holds for this worktree, if any. Read without the lock:
# only this worktree claims or releases it while its path exists.
own_slot() {
  local file
  for file in "$REGISTRY"/[0-9]*; do
    [ -e "$file" ] || continue
    [[ "$(basename "$file")" =~ ^[1-9][0-9]?$ ]] || continue
    if [ "$(sed -n 1p "$file")" = "$ROOT" ]; then
      basename "$file"
      return
    fi
  done
}

# Sets SLOT to this worktree's slot, claiming the first free one if it has none.
claim_slot() {
  reap_stale_slots
  local slot
  SLOT="$(own_slot)"
  [ -n "$SLOT" ] && return
  for slot in $(seq 1 "$MAX_SLOT"); do
    [ -e "$REGISTRY/$slot" ] && continue
    slot_ports_free "$slot" || continue
    printf '%s\n' "$ROOT" > "$REGISTRY/$slot"
    SLOT="$slot"
    return
  done
  echo "worktree: all $MAX_SLOT slots are taken — tear down an old worktree" >&2
  exit 1
}

release_slot() {
  local file slot LC_ALL=C
  for file in "$REGISTRY"/[0-9]*; do
    [ -e "$file" ] || continue
    slot="$(basename "$file")"
    [[ "$slot" =~ ^[1-9][0-9]?$ ]] || continue
    if [ "$(sed -n 1p "$file")" = "$ROOT" ]; then
      rm -f "$file" "$(db_used_file "$slot")"
    fi
  done
  return 0
}

# Claims (or confirms) the slot and rewrites .env.worktree from it, so the
# file names the slot the registry holds for this path.
ensure_env() {
  lock
  claim_slot
  touch_slot "$SLOT"
  unlock

  local base=$((PORT_BASE + SLOT * 10)) offset
  # Plain KEY=VALUE lines: the dev-ports resolver (dev-ports.ts) parses them, and
  # a shell can `source` them. Written aside and renamed, so a
  # concurrent reader (a starting Vite or Playwright) never reads a
  # half-written file.
  {
    echo "# Generated by scripts/worktree/worktree.sh — slot $SLOT. Do not commit."
    echo "WORKTREE_SLOT=$SLOT"
    for offset in "${!PORT_VARS[@]}"; do
      echo "${PORT_VARS[$offset]}=$((base + offset))"
    done
    echo "API_DB_PROJECT=$(db_project "$SLOT")"
  } > "$ENV_FILE.tmp.$$"
  mv -f "$ENV_FILE.tmp.$$" "$ENV_FILE"
  # shellcheck disable=SC1090
  . "$ENV_FILE"
}

require_env() {
  [ -f "$ENV_FILE" ] || { echo "worktree: no .env.worktree — run pnpm worktree:setup" >&2; exit 1; }
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  local var
  for var in "${PORT_VARS[@]}"; do
    [ -n "${!var:-}" ] || { echo "worktree: .env.worktree has no $var — rerun pnpm worktree:setup" >&2; exit 1; }
  done
  # A slot out of range, or a Compose project not the slot's, is a file edited or
  # written by something else; apps/api/scripts/api.sh starts and stops that project.
  if ! [[ "${WORKTREE_SLOT:-}" =~ ^[1-9][0-9]?$ ]] || [ "$WORKTREE_SLOT" -gt "$MAX_SLOT" ]; then
    echo "worktree: .env.worktree has no valid WORKTREE_SLOT — rerun pnpm worktree:setup" >&2
    exit 1
  fi
  if [ "${API_DB_PROJECT:-}" != "$(db_project "$WORKTREE_SLOT")" ]; then
    echo "worktree: .env.worktree has no valid API_DB_PROJECT — rerun pnpm worktree:setup" >&2
    exit 1
  fi
}

# Stops the listener on a port by its PID, never by a name pattern: worktrees
# share one host.
stop_port() {
  local pid
  if command -v lsof >/dev/null 2>&1; then
    # One pid a line; lsof fails when nothing listens.
    { lsof -ti "tcp:$1" -sTCP:LISTEN 2>/dev/null || true; } | while read -r pid; do
      kill "$pid" 2>/dev/null || true
    done
  elif command -v fuser >/dev/null 2>&1; then
    fuser -k "$1/tcp" >/dev/null 2>&1 || true
  fi
}

claim() {
  local quiet=false
  if [ "${1:-}" = "--quiet" ]; then
    quiet=true
  elif [ $# -gt 0 ]; then
    echo "usage: $0 claim [--quiet]" >&2
    exit 2
  fi
  # A main checkout (.git is a directory) with no .env.worktree keeps canonical ports.
  if [ -d "$ROOT/.git" ] && [ ! -f "$ENV_FILE" ]; then
    return 0
  fi
  ensure_env
  [ "$quiet" = true ] || info
}

setup() {
  command -v uv >/dev/null 2>&1 || {
    echo "worktree: uv is required for apps/api; install it (https://docs.astral.sh/uv/getting-started/installation/) and rerun pnpm worktree:setup" >&2
    exit 1
  }
  ensure_env

  echo "==> dependencies"
  ( cd "$ROOT" && pnpm install --frozen-lockfile )
  # Fetches the API's pinned Python too (apps/api/.python-version).
  ( cd "$ROOT/apps/api" && uv sync --locked )

  # `pnpm editor:dev` needs the editor's .env.local: vite dev does not read
  # .env.production.
  if [ ! -f "$ROOT/apps/editor/.env.local" ]; then
    cp "$ROOT/apps/editor/.env.example" "$ROOT/apps/editor/.env.local"
    echo "==> created apps/editor/.env.local from apps/editor/.env.example"
  fi

  info
}

# Removes what the registry's slot for this worktree owns, never what .env.worktree
# names: a copied or stale file names another worktree's database and ports.
teardown() {
  local slot removed=true offset
  slot="$(own_slot)"
  if [ -n "$slot" ]; then
    # The database and the image commands' containers first, so stopping their ports'
    # listeners below finds none; if Docker cannot remove them, a port they publish is
    # Docker's own listener, left alone: on rootless Docker it is the process every
    # worktree's containers run under. Docker publishes DB_PORT for the database
    # (apps/api/compose.yaml), OIDC_PORT and EDITOR_FULL_STACK_PORT for the image
    # commands (apps/api/scripts/api.sh).
    remove_database "$(db_project "$slot")" || removed=false
    for offset in "${!PORT_VARS[@]}"; do
      [ "$removed" = false ] && [[ "${PORT_VARS[$offset]}" =~ ^(DB_PORT|OIDC_PORT|EDITOR_FULL_STACK_PORT)$ ]] && continue
      stop_port $((PORT_BASE + slot * 10 + offset))
    done
    # The slot stays claimed until its database is gone.
    [ "$removed" = true ] || exit 1
  elif [ -f "$ENV_FILE" ]; then
    echo "worktree: no registry slot holds $ROOT, so no database or listener was removed; find what .env.worktree named with docker compose ls" >&2
  fi
  lock
  release_slot
  unlock
  rm -f "$ENV_FILE"
  [ -n "$slot" ] && echo "worktree: released this worktree's slot"
  return 0
}

reap() {
  lock
  reap_stale_slots
  unlock
}

info() {
  require_env
  if [ "$(own_slot)" = "$WORKTREE_SLOT" ]; then
    touch_slot "$WORKTREE_SLOT"
  fi
  cat <<EOF
Worktree slot $WORKTREE_SLOT
  pnpm editor:dev                       http://localhost:$DEV_PORT
  pnpm editor:preview, editor:test:e2e  http://localhost:$PREVIEW_PORT
  pnpm site:dev                         http://localhost:$SITE_DEV_PORT/product-roadmaps/
  pnpm site:preview, site:test:e2e,     http://localhost:$SITE_PREVIEW_PORT/product-roadmaps/
    site:lighthouse
  pnpm api:dev                          http://127.0.0.1:$API_PORT
  pnpm api:db:up, api:test (database)   127.0.0.1:$DB_PORT
  pnpm api:dev (local mock OIDC)        http://127.0.0.1:$OIDC_PORT
  pnpm editor:test:e2e:api              http://localhost:$EDITOR_API_PREVIEW_PORT
  pnpm editor:test:e2e:full-stack       http://localhost:$EDITOR_FULL_STACK_PORT
    (with the API on API_PORT and OIDC_PORT, so not beside pnpm api:dev)
EOF
}

case "${1:-}" in
  setup) setup ;;
  claim) shift; claim "$@" ;;
  teardown) teardown ;;
  reap) reap ;;
  info) info ;;
  *) echo "usage: $0 {setup|claim [--quiet]|teardown|reap|info}" >&2; exit 2 ;;
esac
