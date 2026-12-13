# shellcheck shell=bash
# Sourced, never run, by screenshot-baseline.sh and screenshot-capture.sh: a scratch
# directory outside the checkout that cleanup removes only as far as the script made it,
# and the process and port helpers both serve a preview with. The caller sets ROOT (the
# checkout's top level) and defines die_usage, which prints its message and exits 2.

# The scratch directory, its physical path; empty until planned or made.
scratch_dir=""
# The topmost directory the script makes for it, removed whole on cleanup; empty when
# the directory already existed (empty), which cleanup empties instead.
scratch_made=""
# Whether the script has made the directory or begun to fill it: cleanup touches nothing
# before, so a refused directory is never touched.
scratch_populated=false

# Stops a process and its descendants, by PID, children first collected.
stop_tree() {
  local pid=$1 kid
  for kid in $(pgrep -P "$pid" 2>/dev/null || true); do
    stop_tree "$kid"
  done
  kill -TERM "$pid" 2>/dev/null || true
}

# Prints the physical path $1 names, creating nothing: its deepest existing directory
# resolved, then the rest as given. Fails on a . or .. in that rest, which mkdir -p would
# resolve through the directories it had just made.
planned_path() {
  local path=$1 rest=""
  [[ "$path" = /* ]] || path="$PWD/$path"
  while [ ! -d "$path" ]; do
    case "$(basename "$path")" in . | ..) return 1 ;; esac
    rest="/$(basename "$path")$rest"
    path=$(dirname "$path")
  done
  printf '%s%s\n' "$(cd "$path" && pwd -P)" "$rest"
}

# Whether the physical path $2 is $1 or below it.
path_within() {
  case "$2/" in
    "$1"/*) return 0 ;;
  esac
  return 1
}

# Inside the checkout, a scratch directory, a log or captures would show in its status,
# and a scratch directory could pick up its config.
outside_checkout() {
  case "$1/" in
    // | "$ROOT"/*) return 1 ;;
  esac
}

# Checks a --dir value, $1, before anything is made, and plans it: it must be outside the
# checkout and, if it exists, an empty directory. Sets scratch_dir, and scratch_made when
# the directory is still to be made. Exits through die_usage on a refusal.
plan_scratch() {
  local dir=$1 planned entries
  if [ -e "$dir" ] || [ -L "$dir" ]; then
    [ -d "$dir" ] && [ ! -L "$dir" ] || die_usage "--dir is not a directory: $dir"
    # Fails closed: a listing that errors (unreadable, or a name ls could misread) is
    # never taken for an empty directory.
    entries=$(ls -A -- "$dir" 2>/dev/null) || die_usage "--dir cannot be listed: $dir"
    [ -z "$entries" ] || die_usage "--dir is not empty: $dir"
    planned=$(cd "$dir" && pwd -P)
  else
    planned=$(planned_path "$dir") || die_usage "--dir has . or .. below a directory still to be made: $dir"
    # The topmost missing directory, which make_scratch creates with a plain mkdir.
    scratch_made=$planned
    while [ ! -d "$(dirname "$scratch_made")" ]; do
      scratch_made=$(dirname "$scratch_made")
    done
  fi
  outside_checkout "$planned" || die_usage "--dir must be outside the checkout: $planned"
  scratch_dir=$planned
}

# The directory cleanup would remove or empty: what a planned or made scratch directory
# puts at risk.
scratch_root() {
  printf '%s\n' "${scratch_made:-$scratch_dir}"
}

# Makes the planned scratch directory or, when none was planned, a new one under $TMPDIR
# named after $1. A planned topmost directory is made with a plain mkdir, which fails on
# one that appeared meanwhile, so cleanup never removes a directory it did not make.
make_scratch() {
  local prefix=$1
  if [ -n "$scratch_dir" ]; then
    if [ -n "$scratch_made" ]; then
      mkdir -- "$scratch_made"
      scratch_populated=true
      mkdir -p -- "$scratch_dir"
    fi
  else
    scratch_dir=$(mktemp -d "${TMPDIR:-/tmp}/$prefix-XXXXXX")
    scratch_dir=$(cd "$scratch_dir" && pwd -P)
    outside_checkout "$scratch_dir" || {
      rmdir -- "$scratch_dir"
      die_usage "TMPDIR must be outside the checkout, or pass --dir: $scratch_dir"
    }
    scratch_made=$scratch_dir
  fi
  scratch_populated=true
}

# On exit: keeps the scratch directory when $1 is true, saying so, else removes only what
# make_scratch made.
finish_scratch() {
  if [ "$1" = true ] && [ "$scratch_populated" = true ]; then
    echo "==> Kept the scratch directory: $scratch_dir"
  else
    remove_scratch
  fi
}

# Removes only what make_scratch made: the topmost directory it made, or the contents of
# a --dir that already existed. rm -rf never descends through a symlink, so a link into
# the checkout's node_modules loses only the link.
remove_scratch() {
  [ "$scratch_populated" = true ] || return 0
  if [ -n "$scratch_made" ]; then
    rm -rf -- "$scratch_made"
  else
    find "$scratch_dir" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +
  fi
}

# Whether something accepts connections on localhost's port $1 (bash's /dev/tcp, which
# tries each address localhost resolves to).
port_open() {
  { : <>"/dev/tcp/localhost/$1"; } 2>/dev/null
}

# Prints a port free on 127.0.0.1 now, or fails.
free_port() {
  local port
  port=$(node -e 'const s = require("node:net").createServer()
s.listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close() })')
  [[ "$port" =~ ^[0-9]+$ ]] || return 1
  printf '%s\n' "$port"
}

# Waits until something accepts connections on port $2 while process $1 runs, within
# 60 s. Returns 0 once it does; otherwise prints why on stderr, prefixed with $3, and
# returns the process's exit status (at least 1) when it exited first, or 1 on timeout.
wait_for_port() {
  local pid=$1 port=$2 name=$3 tries=0 status=0
  until port_open "$port"; do
    if ! kill -0 "$pid" 2>/dev/null; then
      wait "$pid" || status=$?
      echo "$name: the preview exited (status $status) before serving on port $port" >&2
      return "$((status == 0 ? 1 : status))"
    fi
    if [ "$tries" -ge 300 ]; then
      echo "$name: the preview accepted no connection on port $port within 60 s" >&2
      return 1
    fi
    tries=$((tries + 1))
    sleep 0.2
  done
}
