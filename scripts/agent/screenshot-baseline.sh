#!/usr/bin/env bash
# Serves one app's UI as it was at a base revision, for the "before" screenshots of a
# visible change (implement-story's references/screenshots.md, "Before and after"),
# without touching the checkout: it extracts the revision into a scratch directory,
# installs its dependencies there, builds the app there and serves its preview in the
# foreground on a free port, printing its URL once it accepts connections, until stopped
# (Ctrl-C, or SIGTERM to its PID). On exit it stops the preview and removes the scratch
# directory, unless --keep.
#
# The copy installs its own node_modules from the base revision's lockfile, hard-linked
# from pnpm's store (offline first, so it takes seconds), with scripts off: pnpm refuses
# to run a workspace whose root node_modules is a symlink, and would otherwise verify and
# reinstall through a link into the checkout's. The editor's build reads the checkout's
# ignored apps/editor/.env*.local, copied in, so both builds share one config; the
# public site builds from its E2E fixture data.
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage: scripts/agent/screenshot-baseline.sh <base-rev> <editor|public-site>
         [--port <n>] [--dir <scratch-dir>] [--keep]

Builds and serves <editor|public-site> as it was at <base-rev> from a scratch copy
with its own dependencies, leaving the checkout untouched. Prints
"==> Scratch copy: <dir>" once built and "==> Baseline <short-sha> (<app>) at <url>"
once the preview accepts connections, then serves in the foreground until stopped
(Ctrl-C or SIGTERM).

  --port <n>    serve on this port (default: a free port)
  --dir <dir>   extract into this directory, outside the checkout, which must not
                exist or be empty (default: a new mktemp directory under $TMPDIR)
  --keep        keep the scratch directory on exit (default: remove it)
  -h, --help    print this help

Exits 2 on a bad argument or revision, or when the port already accepts
connections once built, otherwise with the install's, the build's or the
preview's status (1 when the preview accepts no connection within 60 s; 130 or
143 when stopped by a signal).
USAGE
}

die_usage() {
  echo "screenshot-baseline: $1" >&2
  usage >&2
  exit 2
}

rev=""
app=""
port=""
dir=""
keep=false
while [ $# -gt 0 ]; do
  case "$1" in
    -h | --help)
      usage
      exit 0
      ;;
    --port)
      [ $# -ge 2 ] || die_usage "--port needs a value"
      port=$2
      shift 2
      ;;
    --dir)
      [ $# -ge 2 ] || die_usage "--dir needs a value"
      dir=$2
      shift 2
      ;;
    --keep)
      keep=true
      shift
      ;;
    -*) die_usage "unknown option: $1" ;;
    *)
      if [ -z "$rev" ]; then
        rev=$1
      elif [ -z "$app" ]; then
        app=$1
      else
        die_usage "unexpected argument: $1"
      fi
      shift
      ;;
  esac
done

[ -n "$rev" ] && [ -n "$app" ] || die_usage "needs a base revision and an app"
case "$app" in
  editor | public-site) ;;
  *) die_usage "unknown app: $app (editor or public-site)" ;;
esac
if [ -n "$port" ]; then
  [[ "$port" =~ ^[0-9]{1,5}$ ]] && [ "$port" -ge 1 ] && [ "$port" -le 65535 ] ||
    die_usage "--port must be a port number: $port"
fi

ROOT=$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)
sha=$(git -C "$ROOT" rev-parse --verify --quiet --end-of-options "$rev^{commit}") || {
  echo "screenshot-baseline: not a revision of this repository: $rev" >&2
  exit 2
}
short=$(git -C "$ROOT" rev-parse --short "$sha")

# shellcheck source=scripts/agent/lib/scratch.sh
source "$ROOT/scripts/agent/lib/scratch.sh"

child=""

# Stops the preview and removes only what the script made (lib/scratch.sh).
cleanup() {
  local status=$?
  trap - EXIT INT TERM
  if [ -n "$child" ]; then
    stop_tree "$child"
    wait "$child" 2>/dev/null || true
  fi
  if [ "$keep" = true ] && [ "$scratch_populated" = true ]; then
    echo "==> Kept the scratch copy: $scratch_dir"
  else
    remove_scratch
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

[ -z "$dir" ] || plan_scratch "$dir"
make_scratch "baseline-$short"
dir=$scratch_dir

# Runs a command in the copy as a background child, so a signal's trap stops it at once.
run_in_copy() {
  local status=0
  (cd "$dir" && exec "$@") &
  child=$!
  wait "$child" || status=$?
  child=""
  return "$status"
}

# Serves the preview, "$@", in the copy as a background child; prints "$url" once it
# accepts connections on $port, within 60 s, then waits for it to exit. A preview that
# exits first ends the script with its status. A port that already accepts connections
# is refused first (exit 2): the URL would name another server.
serve_in_copy() {
  local status=0 tries=0
  if port_open "$port"; then
    echo "screenshot-baseline: port $port already accepts connections; pass a free --port, or none" >&2
    exit 2
  fi
  (cd "$dir" && exec "$@") &
  child=$!
  until port_open "$port"; do
    if ! kill -0 "$child" 2>/dev/null; then
      wait "$child" || status=$?
      child=""
      echo "screenshot-baseline: the preview exited (status $status) before serving on port $port" >&2
      return "$status"
    fi
    if [ "$tries" -ge 300 ]; then
      echo "screenshot-baseline: the preview accepted no connection on port $port within 60 s" >&2
      return 1
    fi
    tries=$((tries + 1))
    sleep 0.2
  done
  echo "==> Baseline $short ($app) at $url"
  wait "$child" || status=$?
  child=""
  return "$status"
}

# Installs the copy's own dependencies, quietly, its log kept only on failure; offline
# from pnpm's store first, then online for packages the store lacks.
install_dependencies() {
  local log
  log=$(mktemp "${TMPDIR:-/tmp}/baseline-install.XXXXXX")
  if run_in_copy pnpm install --frozen-lockfile --offline --ignore-scripts >"$log" 2>&1 ||
    run_in_copy pnpm install --frozen-lockfile --ignore-scripts >>"$log" 2>&1; then
    rm -f "$log"
    echo "==> Installed $short's dependencies in the scratch copy."
  else
    echo "screenshot-baseline: pnpm install failed in the scratch copy (log: $log)" >&2
    return 1
  fi
}

git -C "$ROOT" archive "$sha" | tar -x -C "$dir"
app_dir="apps/$app"
[ -d "$dir/$app_dir" ] || {
  echo "screenshot-baseline: $short has no $app_dir" >&2
  exit 1
}

if [ "$app" = editor ]; then
  shopt -s nullglob
  for env_file in "$ROOT"/apps/editor/.env*.local; do
    cp -p "$env_file" "$dir/apps/editor/"
  done
  shopt -u nullglob
fi

# Picks a free port, unless --port named one, just before serving, so the install and
# build leave nothing time to take it.
pick_port() {
  [ -z "$port" ] || return 0
  port=$(free_port) || {
    echo "screenshot-baseline: could not pick a free port" >&2
    exit 1
  }
}

install_dependencies

if [ "$app" = editor ]; then
  run_in_copy pnpm editor:build
  pick_port
  url="http://localhost:$port/"
  echo "==> Scratch copy: $dir"
  serve_in_copy pnpm editor:preview --port "$port" --strictPort
else
  run_in_copy env ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:build
  pick_port
  url="http://localhost:$port/product-roadmaps/"
  echo "==> Scratch copy: $dir"
  serve_in_copy env ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:preview --port "$port" --strictPort
fi
