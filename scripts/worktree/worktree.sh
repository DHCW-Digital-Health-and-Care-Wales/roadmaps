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
#   --root <dir>  operate on that checkout instead of the one holding this script
#   setup         check the machine's tools, claim or confirm a slot (always reaping
#                 first), write .env.worktree, install dependencies (pnpm's, and the
#                 API's with uv), create apps/editor/.env.local (idempotent: t3.json
#                 runs it on create)
#   claim         confirm an existing slot (refreshing its activity without reaping)
#                 or claim a fresh slot (reaping first), and write .env.worktree if
#                 missing or out of step, without installing dependencies; a no-op in
#                 a main checkout without .env.worktree (`--quiet` skips printing info)
#   teardown      stop whatever listens on the slot's ports, remove the slot's
#                 database container and its volume, release the slot
#   reap          run three cleanups: (1) reclaim deleted worktrees' slots and
#                 databases, (2) reclaim slots and databases (deleting local database
#                 data) of other live worktrees idle for RE_WORKTREE_SLOT_IDLE_DAYS
#                 (default 3 days; or RE_WORKTREE_SLOT_IDLE_SECONDS) without deleting
#                 the worktree, and (3) stop idle database containers (keeping volume,
#                 .env.worktree and slot) of active worktrees idle for
#                 RE_WORKTREE_DB_IDLE_HOURS (default 6 hours; or
#                 RE_WORKTREE_DB_IDLE_SECONDS); t3.json runs it on settle
#   info          print this worktree's ports and refresh its slot's activity time
set -euo pipefail

if [ "${1:-}" = "--root" ]; then
  if [ $# -lt 2 ] || [ -z "$2" ]; then
    echo "worktree: --root needs a directory" >&2
    exit 2
  fi
  ROOT="$(cd -- "$2" 2>/dev/null && pwd -P)" || {
    echo "worktree: --root is not a directory: $2" >&2
    exit 2
  }
  shift 2
else
  ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
fi
ENV_FILE="$ROOT/.env.worktree"
MACHINE_SETUP=docs/operations/machine-setup.md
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

# Whether $1 is a slot this script claims, 1 to MAX_SLOT, in ASCII digits.
is_slot() {
  local LC_ALL=C
  [[ "$1" =~ ^[1-9][0-9]?$ ]] && [ "$1" -le "$MAX_SLOT" ]
}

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

# Validates an ASCII non-negative integer bounded to 6 digits (no leading zeros, max
# 999999) so multiplication by 3600 or 86400 can never wrap signed 64-bit arithmetic
# and fail open into reclaiming active slots.
require_bounded_int() {
  local LC_ALL=C
  if [[ ! "$2" =~ ^(0|[1-9][0-9]{0,5})$ ]]; then
    echo "worktree: $1 must be an integer from 0 to 999999, got '$2'" >&2
    exit 1
  fi
}

db_idle_seconds() {
  if [ -n "${RE_WORKTREE_DB_IDLE_SECONDS:-}" ]; then
    require_bounded_int RE_WORKTREE_DB_IDLE_SECONDS "$RE_WORKTREE_DB_IDLE_SECONDS"
    printf '%s\n' "$RE_WORKTREE_DB_IDLE_SECONDS"
  else
    local hours="${RE_WORKTREE_DB_IDLE_HOURS:-6}"
    require_bounded_int RE_WORKTREE_DB_IDLE_HOURS "$hours"
    printf '%s\n' $((hours * 3600))
  fi
}

slot_idle_seconds() {
  if [ -n "${RE_WORKTREE_SLOT_IDLE_SECONDS:-}" ]; then
    require_bounded_int RE_WORKTREE_SLOT_IDLE_SECONDS "$RE_WORKTREE_SLOT_IDLE_SECONDS"
    printf '%s\n' "$RE_WORKTREE_SLOT_IDLE_SECONDS"
  else
    local days="${RE_WORKTREE_SLOT_IDLE_DAYS:-3}"
    require_bounded_int RE_WORKTREE_SLOT_IDLE_DAYS "$days"
    printf '%s\n' $((days * 86400))
  fi
}

# Stored under a non-digit directory name so older worktrees' `[0-9]*` registry globs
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

later_of() {
  local a="$1" b="$2"
  if [ -n "$b" ] && [ "$b" -gt "$a" ]; then
    printf '%s\n' "$b"
  else
    printf '%s\n' "$a"
  fi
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

# Resolves a checkout's gitdir for both linked worktrees (`.git` file) and main
# checkouts (`.git` directory).
checkout_gitdir() {
  local path="$1" gitdir_line
  if [ -f "$path/.git" ]; then
    gitdir_line="$(sed -n '1s/^gitdir:[[:space:]]*//p' "$path/.git" 2>/dev/null || true)"
    [ -n "$gitdir_line" ] || return 1
    case "$gitdir_line" in
      /*) printf '%s\n' "$gitdir_line" ;;
      *) printf '%s\n' "$path/$gitdir_line" ;;
    esac
    return 0
  fi
  if [ -d "$path/.git" ]; then
    printf '%s\n' "$path/.git"
    return 0
  fi
  return 1
}

# Parses the Unix epoch timestamp from the last entry of a Git reflog (`logs/HEAD`).
# Standard Git reflog lines end their header (before the optional `\t<message>`) with
# `> <epoch> <±HHMM>`. Reading the entry rather than the file's mtime keeps
# `git gc --auto` (`reflog expire`), which rewrites every worktree's `logs/HEAD`, from
# making idle worktrees look active.
reflog_last_epoch() {
  [ -s "$1" ] || return 1
  local line prefix re='>[[:space:]](0|[1-9][0-9]{0,11})[[:space:]][+-][0-9]{4}$' LC_ALL=C
  line="$(tail -n 1 "$1" 2>/dev/null || true)"
  prefix="${line%%$'\t'*}"
  if [[ "$prefix" =~ $re ]]; then
    printf '%s\n' "${BASH_REMATCH[1]}"
    return 0
  fi
  return 1
}

# Newest timestamp across the slot file, its .db-used stamp, .env.worktree, the
# checkout's git HEAD mtime, and the last entry's timestamp in `logs/HEAD` (not `index`,
# which host-wide `git status` sweeps refresh, and not `logs/HEAD` mtime, which
# `git gc --auto` refreshes across every worktree when expiring reflogs).
slot_last_activity() {
  local slot="$1" path="$2" newest=0 ts gitdir candidate
  for candidate in "$REGISTRY/$slot" "$(db_used_file "$slot")" "$path/.env.worktree"; do
    if ts="$(file_mtime "$candidate")"; then
      [ "$ts" -gt "$newest" ] && newest="$ts"
    fi
  done
  if gitdir="$(checkout_gitdir "$path")"; then
    if ts="$(file_mtime "$gitdir/HEAD")"; then
      [ "$ts" -gt "$newest" ] && newest="$ts"
    fi
    if ts="$(reflog_last_epoch "$gitdir/logs/HEAD")"; then
      [ "$ts" -gt "$newest" ] && newest="$ts"
    fi
  fi
  [ "$newest" -gt 0 ] || return 1
  printf '%s\n' "$newest"
}

slot_db_stamp() {
  local slot="$1"
  file_mtime "$(db_used_file "$slot")" || file_mtime "$REGISTRY/$slot"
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

# Prints the host port of variable $2 for slot $1.
slot_port() {
  local base=$((PORT_BASE + $1 * 10)) offset
  for offset in "${!PORT_VARS[@]}"; do
    if [ "${PORT_VARS[$offset]}" = "$2" ]; then
      printf '%s\n' $((base + offset))
      return 0
    fi
  done
  return 1
}

slot_app_ports_free() {
  local base=$((PORT_BASE + $1 * 10)) offset
  for offset in "${!PORT_VARS[@]}"; do
    [ "${PORT_VARS[$offset]}" = DB_PORT ] && continue
    port_in_use $((base + offset)) && return 1
  done
  return 0
}

slot_ports_free() {
  local port
  slot_app_ports_free "$1" || return 1
  port="$(slot_port "$1" DB_PORT)" || return 1
  ! port_in_use "$port"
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

# Reclaims a deleted worktree's slot and database. A path git still lists (moved by hand,
# or on an unmounted disk) keeps its slot; a `git worktree move` unlists the old path, so
# a moved worktree reruns setup to claim a slot under its new path.
reap_deleted_slot() {
  local slot="$1" path="$2" listed="$3" project
  grep -qxF "worktree $path" <<<"$listed" && return 0
  project="$(db_project "$slot")"
  # Kept until its database is gone, so the slot's next worktree starts empty.
  remove_database "$project" || return 0
  rm -f "$REGISTRY/$slot" "$(db_used_file "$slot")"
  echo "worktree: reclaimed slot $slot from deleted $path"
}

# Reclaims the slot and database (deleting local data) of another live worktree idle for
# at least slot_ttl, without deleting the worktree directory. Returns 0 if reclaimed.
reclaim_idle_slot() {
  local slot="$1" path="$2" cid="$3" started_ts="$4" slot_ttl="$5"
  local project port now activity
  same_dir "$path" "$ROOT" && return 1
  slot_app_ports_free "$slot" || return 1
  if [ -n "$cid" ]; then
    db_is_idle "$cid" || return 1
  else
    port="$(slot_port "$slot" DB_PORT)" && port_in_use "$port" && return 1
  fi
  # Re-read activity immediately before removal so a concurrent resume or api.sh db_up
  # that stamped while Docker probes ran is not wiped out.
  now="$(date +%s)"
  activity="$(slot_last_activity "$slot" "$path")" || return 1
  activity="$(later_of "$activity" "$started_ts")"
  [ $((now - activity)) -ge "$slot_ttl" ] || return 1

  project="$(db_project "$slot")"
  remove_database "$project" || return 1
  if [ -f "$path/.env.worktree" ] && grep -qx "WORKTREE_SLOT=$slot" "$path/.env.worktree" 2>/dev/null; then
    rm -f "$path/.env.worktree"
  fi
  rm -f "$REGISTRY/$slot" "$(db_used_file "$slot")"
  echo "worktree: reclaimed idle slot $slot from $path"
}

# Stops only the database container of an active worktree whose database has been idle
# for at least db_ttl, keeping its volume, .env.worktree and slot.
stop_idle_database() {
  local slot="$1" path="$2" cid="$3" started_ts="$4" db_ttl="$5"
  local now db_stamp
  slot_app_ports_free "$slot" || return 0
  db_is_idle "$cid" || return 0
  # Re-read the stamp right before stopping so an api.sh db_up that just began wins.
  now="$(date +%s)"
  db_stamp="$(slot_db_stamp "$slot")" || return 0
  db_stamp="$(later_of "$db_stamp" "$started_ts")"
  [ $((now - db_stamp)) -ge "$db_ttl" ] || return 0

  stop_database "$(db_project "$slot")" || return 0
  echo "worktree: stopped idle database for slot $slot ($path)"
}

# Under the lock, runs the three cleanups: deleted worktrees, idle live worktree slots
# (default 3+ days), and idle running databases on active slots (default 6+ hours).
reap_stale_slots() {
  local file slot path listed now db_ttl slot_ttl project cid
  local activity db_stamp started_ts
  local RUNNING_DBS="" RUNNING_DBS_LOADED=false RUNNING_DBS_OK=false

  db_ttl="$(db_idle_seconds)"
  slot_ttl="$(slot_idle_seconds)"
  now="$(date +%s)"
  listed="$(git -C "$ROOT" worktree list --porcelain 2>/dev/null || true)"

  for file in "$REGISTRY"/[0-9]*; do
    [ -e "$file" ] || continue
    slot="$(basename "$file")"
    is_slot "$slot" || continue
    path="$(sed -n 1p "$file")"

    if [ ! -d "$path" ]; then
      reap_deleted_slot "$slot" "$path" "$listed"
      continue
    fi

    activity="$(slot_last_activity "$slot" "$path")" || continue
    db_stamp="$(slot_db_stamp "$slot")" || continue

    # Fast path: fresh live worktrees need no port probes or Docker calls.
    if [ $((now - activity)) -lt "$slot_ttl" ] && [ $((now - db_stamp)) -lt "$db_ttl" ]; then
      continue
    fi

    ensure_running_dbs || continue
    project="$(db_project "$slot")"
    cid="$(running_db_container "$project")" || cid=""

    started_ts=""
    if [ -n "$cid" ]; then
      started_ts="$(container_started_epoch "$cid")" || started_ts=""
      activity="$(later_of "$activity" "$started_ts")"
      db_stamp="$(later_of "$db_stamp" "$started_ts")"
    fi

    if [ $((now - activity)) -ge "$slot_ttl" ]; then
      reclaim_idle_slot "$slot" "$path" "$cid" "$started_ts" "$slot_ttl" && continue
    fi

    if [ -n "$cid" ] && [ $((now - db_stamp)) -ge "$db_ttl" ]; then
      stop_idle_database "$slot" "$path" "$cid" "$started_ts" "$db_ttl"
    fi
  done
}

# Prints the slot the registry holds for this worktree, if any. Callers that rely on the
# slot staying owned (claim, teardown, info's timestamp refresh) must hold `lock`, since
# another worktree's reap can reclaim an idle slot. Compares paths canonically so older
# logical-path registry entries still match through symlinks.
own_slot() {
  local file slot owner
  for file in "$REGISTRY"/[0-9]*; do
    [ -e "$file" ] || continue
    slot="$(basename "$file")"
    is_slot "$slot" || continue
    owner="$(sed -n 1p "$file")"
    if [ "$owner" = "$ROOT" ] || same_dir "$owner" "$ROOT"; then
      printf '%s\n' "$slot"
      return
    fi
  done
}

# Sets SLOT to this worktree's slot. Reaps stale/idle slots only when this worktree needs
# to claim a new slot (or when called with `--reap`, as `setup` does), so `claim` in an
# already-slotted worktree finishes immediately without Docker calls.
claim_slot() {
  local force_reap="${1:-}" slot
  [ "$force_reap" = "--reap" ] && reap_stale_slots
  SLOT="$(own_slot)"
  [ -n "$SLOT" ] && return
  [ "$force_reap" = "--reap" ] || reap_stale_slots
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
  local file slot owner
  for file in "$REGISTRY"/[0-9]*; do
    [ -e "$file" ] || continue
    slot="$(basename "$file")"
    is_slot "$slot" || continue
    owner="$(sed -n 1p "$file")"
    if [ "$owner" = "$ROOT" ] || same_dir "$owner" "$ROOT"; then
      rm -f "$file" "$(db_used_file "$slot")"
    fi
  done
  return 0
}

# Reads KEY=VALUE from $ENV_FILE without sourcing it, so an untrusted branch's tracked
# .env.worktree can never execute shell code.
env_file_value() {
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1
}

# Reads and validates $ENV_FILE into shell variables without sourcing it.
read_env_file() {
  [ -f "$ENV_FILE" ] || return 1
  WORKTREE_SLOT="$(env_file_value WORKTREE_SLOT)"
  API_DB_PROJECT="$(env_file_value API_DB_PROJECT)"
  is_slot "${WORKTREE_SLOT:-}" || return 1
  [ "${API_DB_PROJECT:-}" = "$(db_project "$WORKTREE_SLOT")" ] || return 1
  local var val LC_ALL=C
  for var in "${PORT_VARS[@]}"; do
    val="$(env_file_value "$var")"
    [[ "$val" =~ ^[1-9][0-9]{0,4}$ ]] && [ "$val" -le 65535 ] || return 1
    printf -v "$var" '%s' "$val"
  done
  return 0
}

# Claims (or confirms) the slot and ensures .env.worktree matches it. When called by
# `claim` (without `--rewrite`), keeps an already-valid .env.worktree for the same slot
# untouched so a branch adding a port variable to PORT_VARS is not clobbered by launch
# preflight.
ensure_env() {
  local force_reap="" rewrite=true
  while [ $# -gt 0 ]; do
    case "$1" in
      --reap) force_reap="--reap" ;;
      --preserve-valid) rewrite=false ;;
    esac
    shift
  done

  lock
  claim_slot "$force_reap"
  touch_slot "$SLOT"
  unlock

  if [ "$rewrite" = false ] && read_env_file && [ "$WORKTREE_SLOT" = "$SLOT" ]; then
    return 0
  fi

  local base=$((PORT_BASE + SLOT * 10)) offset
  # Plain KEY=VALUE lines: the dev-ports resolver (dev-ports.ts) parses them, and
  # a shell can read them without executing code. Written aside and renamed, so a
  # concurrent reader (a starting Vite or Playwright) never reads a half-written file.
  {
    echo "# Generated by scripts/worktree/worktree.sh — slot $SLOT. Do not commit."
    echo "WORKTREE_SLOT=$SLOT"
    for offset in "${!PORT_VARS[@]}"; do
      echo "${PORT_VARS[$offset]}=$((base + offset))"
    done
    echo "API_DB_PROJECT=$(db_project "$SLOT")"
  } > "$ENV_FILE.tmp.$$"
  mv -f "$ENV_FILE.tmp.$$" "$ENV_FILE"
  require_env
}

require_env() {
  [ -f "$ENV_FILE" ] || { echo "worktree: no .env.worktree — run pnpm worktree:setup" >&2; exit 1; }
  WORKTREE_SLOT="$(env_file_value WORKTREE_SLOT)"
  API_DB_PROJECT="$(env_file_value API_DB_PROJECT)"
  local var val LC_ALL=C
  for var in "${PORT_VARS[@]}"; do
    val="$(env_file_value "$var")"
    [ -n "$val" ] || { echo "worktree: .env.worktree has no $var — rerun pnpm worktree:setup" >&2; exit 1; }
    printf -v "$var" '%s' "$val"
  done
  # A slot out of range, or a Compose project not the slot's, is a file edited or
  # written by something else; apps/api/scripts/api.sh starts and stops that project.
  if ! is_slot "${WORKTREE_SLOT:-}"; then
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
    echo "usage: $0 [--root <dir>] claim [--quiet]" >&2
    exit 2
  fi
  # A main checkout (.git is a directory) with no .env.worktree keeps canonical ports.
  if [ -d "$ROOT/.git" ] && [ ! -f "$ENV_FILE" ]; then
    return 0
  fi
  ensure_env --preserve-valid
  [ "$quiet" = true ] || print_ports
}

# Reports every missing or outdated tool at once, before setup claims a slot or installs
# anything. pnpm neither needs Node.js itself nor refuses one older than the workspace's.
# Before 10, it doesn't switch to the version pinned, and calls the lockfile broken.
check_tools() {
  local missing=() needed found
  needed="$(cat "$ROOT/.nvmrc")"
  found="$(node --version 2>/dev/null || true)"
  found="${found#v}"
  [ "${found%%.*}" -ge "$needed" ] 2>/dev/null ||
    missing+=("Node.js $needed or later is needed; found ${found:-none}")

  needed="$(sed -n 's/^ *"packageManager": "pnpm@\([^"+]*\).*/\1/p' "$ROOT/package.json")"
  found="$(cd "$ROOT" && pnpm --version 2>/dev/null || true)"
  [ "$found" = "$needed" ] || missing+=("pnpm $needed is needed; found ${found:-none}")

  # Any uv command in the project refuses a version outside its required-version.
  (cd "$ROOT/apps/api" && uv version --short) >/dev/null 2>&1 || {
    needed="$(sed -n 's/^required-version = "\(.*\)"/\1/p' "$ROOT/apps/api/pyproject.toml")"
    found="$(uv --version 2>/dev/null || echo none)"
    missing+=("uv $needed is needed; found ${found#uv }")
  }

  docker compose version >/dev/null 2>&1 ||
    echo "worktree: Docker with Compose is not installed; the API and its tests need it ($MACHINE_SETUP)" >&2
  [ "${#missing[@]}" -eq 0 ] && return
  printf 'worktree: %s\n' "${missing[@]}" "see $MACHINE_SETUP, then rerun setup" >&2
  exit 1
}

setup() {
  check_tools
  ensure_env --reap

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

  print_ports
}

# Removes what the registry's slot for this worktree owns, never what .env.worktree
# names: a copied or stale file names another worktree's database and ports. Holds the
# lock across the read and removal so another worktree's reap cannot reassign the slot in
# between.
teardown() {
  local slot removed=true offset
  lock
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

print_ports() {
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

info() {
  require_env
  lock
  if [ "$(own_slot)" = "$WORKTREE_SLOT" ]; then
    touch_slot "$WORKTREE_SLOT"
  fi
  unlock
  print_ports
}

case "${1:-}" in
  setup) setup ;;
  claim) shift; claim "$@" ;;
  teardown) teardown ;;
  reap) reap ;;
  info) info ;;
  # Exit 2 on unknown subcommand is also relied on by t3.json's Start scripts to tolerate
  # older worktree branches whose worktree.sh predates `claim`.
  *) echo "usage: $0 [--root <dir>] {setup|claim [--quiet]|teardown|reap|info}" >&2; exit 2 ;;
esac
