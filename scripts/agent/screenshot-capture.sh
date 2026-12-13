#!/usr/bin/env bash
# Runs a throwaway Playwright capture spec, for the screenshots of a visible change
# (implement-story's references/screenshots.md), against the current checkout's build or
# a URL already served, without touching the checkout: it wires a scratch directory to
# the app's node_modules and E2E fixtures, builds the app into that directory and serves
# it on a free port (or uses --url), then runs the spec under a bounded Playwright with
# its output in a log file. On exit it stops what it started, by PID, and removes the
# scratch directory, unless --keep; the log and the captures stay.
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage: scripts/agent/screenshot-capture.sh <editor-api|editor-sheets|public-site>
         <before|after> <spec.ts> [--record <id>] [--url <url>] [--port <n>]
         [--dir <scratch-dir>] [--timeout <seconds>] [--keep]

Runs <spec.ts>, a throwaway Playwright spec outside the checkout, against the target's
production build of the current checkout, served on a free port, or against --url.
The spec runs from a scratch directory, reads PHASE (before or after) and SHOTS
(where it saves its captures) from process.env, and imports, beside @playwright/test:

  editor-api     test from ./e2e/api/fixtures/test (FakeApi: api.signIn(); hash routes
                 ./#/dhcw/, ./#/sign-in), helpers from ./e2e/fixtures/
  editor-sheets  test and connect(page) from ./e2e/fixtures/test (FakeGis, FakeSheets)
                 at ./, and its helpers
  public-site    @playwright/test alone: the build serves the E2E fixture data;
                 baseURL already ends in /product-roadmaps/, so pass relative paths
                 without a leading / (e.g. "en/", "cy/", "en/producta/")

For dark or Welsh editor captures, call useTheme(page, "dark") and
useLanguage(page, "cy") from ./e2e/fixtures/look before navigating.

Playwright runs one worker with baseURL naming the server, a 60 s test timeout
(test.setTimeout raises it), actionTimeout 5000, reducedMotion "reduce",
colorScheme "light", locale en-GB, timezone Europe/London and service workers
blocked, under `timeout -s INT`, its output in a log file under $TMPDIR kept after
exit. What the editor's route generator writes into the checkout during the build and
the preview's start (apps/editor/src/routeTree.gen.ts, a route file) is put back;
run editor-api and editor-sheets one at a time against the same checkout so their
builds and restores do not race (public-site can run alongside either).

  --record <id>    save to <checkout>/.artifacts/screenshots/<id>; <id> is a backlog
                   ID (STY|DEF|CHO|EPC-NNN) or XXX-NNN for non-backlog work (e.g.
                   XXX-001); without --record, set SHOTS (e.g.
                   SHOTS=.artifacts/screenshots/<name>)
  --url <url>      run against this URL, already served (e.g. the one
                   screenshot-baseline.sh prints): nothing is built or started
  --port <n>       serve on this port, which must be free (default: a free port)
  --dir <dir>      wire the scratch runtime here, outside the checkout; it must not
                   exist or be empty (default: a new mktemp directory under $TMPDIR)
  --timeout <s>    interrupt Playwright after this many seconds (default: 300)
  --keep           keep the scratch directory on exit (default: remove it)
  -h, --help       print this help

Exits 2 on a refusal, before building: a bad argument, a missing or unknown phase,
a missing spec, no --record or SHOTS, a SHOTS inside the checkout outside .artifacts/,
a SHOTS or TMPDIR in what cleanup removes or a TMPDIR inside the checkout, a --dir
inside the checkout or not empty, --url with --port, or a --port that already
accepts connections. Otherwise exits with the build's, the preview's
or Playwright's status (124 when Playwright was interrupted at --timeout; 1 when
the preview accepts no connection within 60 s; 130 or 143 when stopped by a signal).
USAGE
}

die_usage() {
  echo "screenshot-capture: $1" >&2
  echo "Run scripts/agent/screenshot-capture.sh --help for its usage." >&2
  exit 2
}

target=""
phase=""
spec=""
record=""
url=""
port=""
dir=""
run_timeout=300
keep=false
while [ $# -gt 0 ]; do
  case "$1" in
    -h | --help)
      usage
      exit 0
      ;;
    --record | --url | --port | --dir | --timeout)
      [ $# -ge 2 ] || die_usage "$1 needs a value"
      case "$1" in
        --record) record=$2 ;;
        --url) url=$2 ;;
        --port) port=$2 ;;
        --dir) dir=$2 ;;
        --timeout) run_timeout=$2 ;;
      esac
      shift 2
      ;;
    --keep)
      keep=true
      shift
      ;;
    -*) die_usage "unknown option: $1" ;;
    *)
      if [ -z "$target" ]; then
        target=$1
      elif [ -z "$phase" ]; then
        phase=$1
      elif [ -z "$spec" ]; then
        spec=$1
      else
        die_usage "unexpected argument: $1"
      fi
      shift
      ;;
  esac
done

[ -n "$target" ] || die_usage "needs a target, a phase and a spec"
case "$target" in
  editor-api | editor-sheets) app=editor ;;
  public-site) app=public-site ;;
  *) die_usage "unknown target: $target (editor-api, editor-sheets or public-site)" ;;
esac
# No default: a defaulted phase would overwrite the before captures with the current UI.
case "$phase" in
  before | after) ;;
  "") die_usage "needs a phase: before or after" ;;
  *) die_usage "unknown phase: $phase (before or after)" ;;
esac
[ -n "$spec" ] || die_usage "needs a spec file"
[ -f "$spec" ] && [ -r "$spec" ] || die_usage "no readable spec file: $spec"
[[ "$run_timeout" =~ ^[1-9][0-9]{0,4}$ ]] || die_usage "--timeout must be a number of seconds: $run_timeout"
if [ -n "$url" ]; then
  [[ "$url" =~ ^https?://[^[:space:]]+$ ]] || die_usage "--url must be an http(s) URL: $url"
  [ -z "$port" ] || die_usage "--port serves the checkout's build; --url names a server already running"
fi
if [ -n "$port" ]; then
  [[ "$port" =~ ^[0-9]{1,5}$ ]] && [ "$port" -ge 1 ] && [ "$port" -le 65535 ] ||
    die_usage "--port must be a port number: $port"
fi

ROOT=$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)
ROOT=$(cd "$ROOT" && pwd -P)
# shellcheck source=scripts/agent/lib/scratch.sh
source "$ROOT/scripts/agent/lib/scratch.sh"
app_dir="$ROOT/apps/$app"
[ -x "$app_dir/node_modules/.bin/playwright" ] ||
  die_usage "apps/$app has no installed dependencies: run pnpm install first"

if [ -n "$record" ]; then
  [[ "$record" =~ ^(STY|DEF|CHO|EPC|XXX)-[0-9]{3}$ ]] ||
    die_usage "--record must be a record ID (STY|DEF|CHO|EPC-NNN, or XXX-NNN for non-backlog work): $record"
  SHOTS="$ROOT/.artifacts/screenshots/$record"
fi
[ -n "${SHOTS:-}" ] || die_usage "needs --record <id>, or SHOTS set to where the captures go"
shots=$(planned_path "$SHOTS") || die_usage "SHOTS has . or .. below a directory still to be made: $SHOTS"
if ! outside_checkout "$shots"; then
  path_within "$ROOT/.artifacts" "$shots" ||
    die_usage "SHOTS inside the checkout must be under .artifacts/, which Git ignores: $shots"
fi

# The log, and the scratch directory unless --dir, go under $TMPDIR.
tmp=$(cd "${TMPDIR:-/tmp}" 2>/dev/null && pwd -P) || die_usage "TMPDIR is not a directory: ${TMPDIR:-/tmp}"
outside_checkout "$tmp" || die_usage "TMPDIR must be outside the checkout: $tmp"
[ -z "$dir" ] || plan_scratch "$dir"
# Captures saved where cleanup removes would be lost with the scratch directory.
if [ -n "$scratch_dir" ] && path_within "$(scratch_root)" "$shots"; then
  die_usage "SHOTS must be outside what cleanup removes ($(scratch_root)): $shots"
fi
# So would the log.
if [ -n "$scratch_dir" ] && path_within "$(scratch_root)" "$tmp"; then
  die_usage "TMPDIR, where the log goes, must be outside what cleanup removes ($(scratch_root)): $tmp"
fi
if [ -n "$port" ] && port_open "$port"; then
  die_usage "port $port already accepts connections; pass a free --port, or none"
fi

server=""
child=""
# The editor's route generator, which its build and its preview both run, writes into the
# checkout: the route tree when it is stale, and a route file whose declared path is. A
# copy of both as found, kept in the scratch directory, is put back after the build and
# once the preview is up, and then disarmed, so a later change is never undone; on an
# earlier exit, cleanup puts it back.
editor_src="$ROOT/apps/editor/src"
generated_copy=""
tree_was_absent=false

# Copies the editor's routes and route tree, as found, into the scratch directory.
keep_generated() {
  generated_copy="$scratch_dir/generated"
  mkdir -- "$generated_copy"
  cp -pR -- "$editor_src/routes" "$generated_copy/routes"
  if [ -f "$editor_src/routeTree.gen.ts" ]; then
    cp -p -- "$editor_src/routeTree.gen.ts" "$generated_copy/routeTree.gen.ts"
  else
    tree_was_absent=true
  fi
}

# Puts back each copied file the generator changed, and removes a route tree it made,
# while the copy is armed. A file it cannot put back is named, not left to stop cleanup.
put_back_generated() {
  local copy file
  [ -n "$generated_copy" ] || return 0
  while IFS= read -r -d '' copy; do
    file="$editor_src/${copy#"$generated_copy"/}"
    cmp -s -- "$copy" "$file" || cp -p -- "$copy" "$file" ||
      echo "screenshot-capture: could not put back $file" >&2
  done < <(find "$generated_copy" -type f -print0)
  [ "$tree_was_absent" = false ] || rm -f -- "$editor_src/routeTree.gen.ts"
}

# Stops what the script started, by PID, and removes only what it made (lib/scratch.sh).
# shellcheck disable=SC2329 # run by the EXIT trap, which the script's final exit reaches
cleanup() {
  local status=$? pid
  trap - EXIT INT TERM
  for pid in "$child" "$server"; do
    [ -n "$pid" ] || continue
    stop_tree "$pid"
    wait "$pid" 2>/dev/null || true
  done
  put_back_generated
  finish_scratch "$keep"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

make_scratch "screenshot-capture-$target"
# Outside the scratch directory, so it outlives cleanup.
log=$(mktemp "$tmp/screenshot-capture-$target-$phase-XXXXXX.log")
mkdir -p -- "$shots"

# The scratch runtime: ESM, the app's node_modules, the editor's E2E fixtures as ./e2e,
# and the spec beside them, so its imports name no absolute path.
printf '{"type":"module"}\n' >"$scratch_dir/package.json"
ln -s "$app_dir/node_modules" "$scratch_dir/node_modules"
[ "$app" != editor ] || ln -s "$app_dir/tests/e2e" "$scratch_dir/e2e"
cp -- "$spec" "$scratch_dir/capture.spec.ts"
cat >"$scratch_dir/playwright.config.mjs" <<'CONFIG'
// Written by scripts/agent/screenshot-capture.sh, which sets CAPTURE_BASE_URL.
export default {
  testDir: ".",
  testMatch: "capture.spec.ts",
  testIgnore: ["e2e/**", "node_modules/**"],
  outputDir: "out",
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: "list",
  use: {
    baseURL: process.env.CAPTURE_BASE_URL,
    actionTimeout: 5_000,
    reducedMotion: "reduce",
    locale: "en-GB",
    timezoneId: "Europe/London",
    colorScheme: "light",
    // Service workers bypass request routing, and so the fakes.
    serviceWorkers: "block",
  },
}
CONFIG

# Runs "$@" in the app's directory as a background child, so a signal's trap stops it at
# once, its output appended to the log; fails, saying so, with its status.
run_logged() {
  local what=$1 status=0
  shift
  echo "==> $what" >>"$log"
  (cd "$app_dir" && exec "$@") >>"$log" 2>&1 &
  child=$!
  wait "$child" || status=$?
  child=""
  if [ "$status" -ne 0 ]; then
    echo "screenshot-capture: $what failed (status $status); log: $log" >&2
  fi
  return "$status"
}

vite="$app_dir/node_modules/.bin/vite"
case "$target" in
  editor-api) target_env=(env VITE_DATA_SOURCE=api VITE_BASE_PATH=/) ;;
  editor-sheets) target_env=(env VITE_DATA_SOURCE=sheets VITE_BASE_PATH=/) ;;
  public-site) target_env=(env ROADMAPS_DATA=e2e/fixtures/roadmaps.json) ;;
esac

# Builds into the scratch directory, never the checkout's dist/. `--bypass-lock`: Vite's
# command lock keys by project root, so a build or preview here would otherwise collide
# with the checkout's own E2E servers.
build() {
  echo "==> Building $target into $scratch_dir/dist (log: $log)"
  [ "$app" != editor ] || keep_generated
  run_logged "the $target build" "${target_env[@]}" "$vite" build --bypass-lock \
    --outDir "$scratch_dir/dist" --emptyOutDir
  put_back_generated
  [ "$app" = public-site ] || return 0
  # The site's prerender reads ../dist/ and ../dist-ssr/ beside its own file, so a copy
  # of it runs from the scratch directory (CHO-103).
  run_logged "the public site's SSR build" "${target_env[@]}" "$vite" build --bypass-lock \
    --ssr src/entry-server.tsx --outDir "$scratch_dir/dist-ssr" --emptyOutDir
  mkdir -- "$scratch_dir/scripts"
  cp -- "$app_dir/scripts/prerender.ts" "$scratch_dir/scripts/prerender.ts"
  run_logged "the public site's prerender" node "$scratch_dir/scripts/prerender.ts"
}

# Serves the build on a free port (or --port) as a background child and waits, within
# 60 s, until it accepts connections. A port that already accepts connections is refused
# (exit 2), never reused: the URL would name another server.
serve() {
  if [ -z "$port" ]; then
    port=$(free_port) || {
      echo "screenshot-capture: could not pick a free port" >&2
      exit 1
    }
  fi
  if port_open "$port"; then
    echo "screenshot-capture: port $port already accepts connections; pass a free --port, or none" >&2
    exit 2
  fi
  echo "==> the $target preview on port $port" >>"$log"
  (cd "$app_dir" && exec "${target_env[@]}" "$vite" preview --bypass-lock \
    --outDir "$scratch_dir/dist" --port "$port" --strictPort) >>"$log" 2>&1 &
  server=$!
  wait_for_port "$server" "$port" screenshot-capture || {
    local status=$?
    kill -0 "$server" 2>/dev/null || server=""
    echo "screenshot-capture: the preview's log: $log" >&2
    exit "$status"
  }
  # The preview has run the generator by the time it listens.
  put_back_generated
  generated_copy=""
  url="http://localhost:$port/"
  [ "$app" = editor ] || url="${url}product-roadmaps/"
}

if [ -z "$url" ]; then
  build
  serve
fi

# Records each regular file already in $shots with its nanosecond mtime, ctime and size,
# so a passing run reports only the *-$phase.png captures created or updated by this run.
snapshot_shots() {
  node -e '
    const fs = require("node:fs"), path = require("node:path")
    const [dir, out] = process.argv.slice(1), state = {}
    for (const name of fs.readdirSync(dir)) {
      const st = fs.lstatSync(path.join(dir, name), { bigint: true })
      if (st.isFile()) state[name] = [String(st.mtimeNs), String(st.ctimeNs), String(st.size)]
    }
    fs.writeFileSync(out, JSON.stringify(state))
  ' "$shots" "$1"
}

# Prints Playwright's summary (when present in the log) and the *-$phase.png files created
# or updated during this run; warns on stderr when none were written.
report_captures() {
  node -e '
    const fs = require("node:fs"), path = require("node:path")
    const [dir, beforeFile, phase, logFile, marker] = process.argv.slice(1)
    const before = JSON.parse(fs.readFileSync(beforeFile, "utf8"))
    const suffix = "-" + phase + ".png"
    const written = []
    for (const name of fs.readdirSync(dir).sort()) {
      if (!name.endsWith(suffix)) continue
      const st = fs.lstatSync(path.join(dir, name), { bigint: true })
      if (!st.isFile()) continue
      const prev = before[name]
      const cur = [String(st.mtimeNs), String(st.ctimeNs), String(st.size)]
      if (!prev || prev[0] !== cur[0] || prev[1] !== cur[1] || prev[2] !== cur[2]) {
        written.push(name)
      }
    }
    const logLines = fs.readFileSync(logFile, "utf8").split(/\r?\n/)
    const start = logLines.lastIndexOf(marker)
    const pwParts = []
    if (start !== -1) {
      const ansi = new RegExp(String.fromCharCode(27) + "\\[[0-9;]*m", "g")
      for (const raw of logLines.slice(start + 1)) {
        const line = raw.replace(ansi, "").trim()
        if (/^\d+ (?:passed|skipped|flaky|did not run)(?: \([^)]+\))?$/.test(line)) {
          pwParts.push(line)
        }
      }
    }
    const detail = pwParts.length ? pwParts.join(", ") + "; log: " + logFile : "log: " + logFile
    console.log("==> Captures in " + dir + ": " + written.length + " *" + suffix + " written (" + detail + ")")
    for (const name of written) console.log("  " + name)
    if (written.length === 0) {
      console.error(
        "screenshot-capture: warning: no *" + suffix + " files were created or updated in " + dir + " (check PHASE and SHOTS in the spec)",
      )
    }
  ' "$shots" "$1" "$phase" "$log" "$2"
}

shots_before="$scratch_dir/shots-before.json"
snapshot_shots "$shots_before"

pw_marker="==> Playwright, $phase, against $url"
echo "==> Running the $phase capture against $url (log: $log)"
echo "$pw_marker" >>"$log"
status=0
(cd "$scratch_dir" && exec env PHASE="$phase" SHOTS="$shots" CAPTURE_BASE_URL="$url" \
  timeout -s INT "$run_timeout" node_modules/.bin/playwright test \
  --config playwright.config.mjs) >>"$log" 2>&1 &
child=$!
wait "$child" || status=$?
child=""
case "$status" in
  0) report_captures "$shots_before" "$pw_marker" ;;
  124) echo "screenshot-capture: Playwright did not finish within ${run_timeout} s and was interrupted; the log names the test and locator it waited on: $log" >&2 ;;
  *) echo "screenshot-capture: Playwright failed (status $status); log: $log" >&2 ;;
esac
exit "$status"
