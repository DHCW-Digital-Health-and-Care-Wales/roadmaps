#!/usr/bin/env bash
# Serves one app's UI as it was at a base revision, for the "before" screenshots of a
# visible change (implement-story's references/screenshots.md, "Before and after"),
# without touching the checkout: it extracts the revision into a scratch directory,
# installs its dependencies there, builds the app there and serves its preview in the
# foreground on a free port, until stopped (Ctrl-C, or SIGTERM to its PID). On exit it
# stops the preview and removes the scratch directory, unless --keep.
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
"==> Baseline <short-sha> (<app>) at <url>" and "==> Scratch copy: <dir>" before
serving, then serves in the foreground until stopped (Ctrl-C or SIGTERM).

  --port <n>    serve on this port (default: a free port)
  --dir <dir>   extract into this directory, outside the checkout, which must not
                exist or be empty (default: a new mktemp directory under $TMPDIR)
  --keep        keep the scratch directory on exit (default: remove it)
  -h, --help    print this help

Exits 2 on a bad argument or revision, otherwise with the install's, the build's
or the preview's status (130 or 143 when stopped by a signal).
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

# The scratch directory is removed on exit only once this script has made it or begun
# to fill it, so a directory refused below is never touched; one that already existed
# (empty) is emptied, not removed.
populated=false
dir_existed=false
child=""

# Stops a process and its descendants, by PID, children first collected.
stop_tree() {
  local pid=$1 kid
  for kid in $(pgrep -P "$pid" 2>/dev/null || true); do
    stop_tree "$kid"
  done
  kill -TERM "$pid" 2>/dev/null || true
}

# Removes only what the script made. rm -rf never descends through a symlink, and only
# unlinks the files the install hard-linked from pnpm's store.
cleanup() {
  local status=$?
  trap - EXIT INT TERM
  if [ -n "$child" ]; then
    stop_tree "$child"
    wait "$child" 2>/dev/null || true
  fi
  if [ "$populated" = true ]; then
    if [ "$keep" = true ]; then
      echo "==> Kept the scratch copy: $dir"
    elif [ "$dir_existed" = true ]; then
      find "$dir" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +
    else
      rm -rf -- "$dir"
    fi
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [ -n "$dir" ]; then
  if [ -e "$dir" ] || [ -L "$dir" ]; then
    [ -d "$dir" ] && [ ! -L "$dir" ] || die_usage "--dir is not a directory: $dir"
    [ -z "$(ls -A "$dir")" ] || die_usage "--dir is not empty: $dir"
    dir_existed=true
  else
    mkdir -p "$dir"
  fi
  dir=$(cd "$dir" && pwd -P)
else
  dir=$(mktemp -d "${TMPDIR:-/tmp}/baseline-$short-XXXXXX")
fi
# Inside the checkout, the copy would show in its status and could pick up its config.
case "$dir/" in
  // | "$ROOT"/*)
    [ "$dir_existed" = true ] || rmdir -- "$dir"
    die_usage "--dir must be outside the checkout: $dir"
    ;;
esac
populated=true

# Runs a command in the copy as a background child, so a signal's trap stops it at once.
run_in_copy() {
  local status=0
  (cd "$dir" && exec "$@") &
  child=$!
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

if [ -z "$port" ]; then
  port=$(node -e 'const s = require("node:net").createServer()
s.listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close() })')
  [[ "$port" =~ ^[0-9]+$ ]] || {
    echo "screenshot-baseline: could not pick a free port" >&2
    exit 1
  }
fi

install_dependencies

if [ "$app" = editor ]; then
  run_in_copy pnpm editor:build
  url="http://localhost:$port/"
  echo "==> Baseline $short ($app) at $url"
  echo "==> Scratch copy: $dir"
  run_in_copy pnpm editor:preview --port "$port" --strictPort
else
  run_in_copy env ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:build
  url="http://localhost:$port/product-roadmaps/"
  echo "==> Baseline $short ($app) at $url"
  echo "==> Scratch copy: $dir"
  run_in_copy env ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:preview --port "$port" --strictPort
fi
