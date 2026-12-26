#!/usr/bin/env bash
# Session preflight for any harness (Claude Code's SessionStart hook, Codex, Gemini, a
# human terminal): orients a session in this checkout before it starts work.
#
#   (always)      note when HEAD lacks commits of the remote default branch, and in a
#                 linked worktree confirm or claim a port slot (via this launch checkout's
#                 worktree.sh, never the session checkout's) and print its ports
#   --root <dir>  work on that checkout instead (default: the one holding this script),
#                 for a session whose checkout predates this script
#   --bootstrap   also prepare a fresh remote or cloud session: install the locked
#                 dependencies (pnpm's, and the API's with uv) and create
#                 apps/editor/.env.local from its example; a local checkout is set up
#                 by its owner (pnpm worktree:setup), so leave it off there
#
# It works from any directory, on the checkout that holds it unless --root names another.
# It always exits 0, so a harness that reads a hook's output only on success (Claude
# Code) still shows it: failures are reported as `==> Warning: …` lines. A bad argument
# exits 2.
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage: scripts/agent/preflight.sh [--root <dir>] [--bootstrap]

Orients a session in this checkout: notes when HEAD is behind the remote default
branch, and in a linked worktree confirms or claims a port slot (using this launch
checkout's worktree.sh) and prints its ports.

  --root <dir>  work on the checkout whose top level is <dir> (default: the one
                holding this script), such as one whose branch predates it
  --bootstrap   also install the locked dependencies (pnpm install --frozen-lockfile,
                and uv sync --locked in apps/api) and create apps/editor/.env.local
                from apps/editor/.env.example when missing; for remote or cloud
                sessions, not a local checkout
  -h, --help    print this help

Always exits 0, reporting failures as "==> Warning: ..." lines; a bad argument
exits 2.
USAGE
}

die_usage() {
  echo "preflight: $1" >&2
  usage >&2
  exit 2
}

bootstrap=false
root_arg=""
while [ $# -gt 0 ]; do
  case "$1" in
    --bootstrap) bootstrap=true ;;
    --root)
      [ $# -ge 2 ] && [ -n "$2" ] || die_usage "--root needs a directory"
      root_arg=$2
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *) die_usage "unknown argument: $1" ;;
  esac
  shift
done

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
launch_worktree_sh="$script_dir/../worktree/worktree.sh"

if [ -n "$root_arg" ]; then
  # Only a checkout's top level: the paths below are relative to it.
  root=$(cd "$root_arg" 2>/dev/null && pwd -P) &&
    top=$(git -C "$root" rev-parse --show-toplevel 2>/dev/null) &&
    [ "$(cd "$top" && pwd -P)" = "$root" ] ||
    die_usage "--root is not a git checkout's top level: $root_arg"
else
  root=$(git -C "$script_dir" rev-parse --show-toplevel 2>/dev/null) || {
    echo "==> Warning: $script_dir is not inside a git checkout; skipped the preflight."
    exit 0
  }
fi
cd "$root"

# Note when this checkout lacks commits of the remote default branch. A planning session
# once ran on a worktree cut from a deleted, squash-merged branch and wrote its records in
# an outdated layout, unnoticed until its PR. Review by 2027-02-10: remove it if sessions
# no longer start on stale branches.
note_if_behind_default_branch() {
  local remote=origin default behind timeout_cmd
  default=$(git symbolic-ref --quiet --short "refs/remotes/$remote/HEAD" 2>/dev/null) || return 0
  # A shallow boundary hides HEAD's ancestors, so the count below would be wrong.
  [ "$(git rev-parse --is-shallow-repository 2>/dev/null)" = false ] || return 0

  # Best effort and never interactive: fetch only under `timeout` (at most 15 s, which
  # also bounds credential helpers); Homebrew's coreutils names it `gtimeout`. Without
  # either (stock macOS), compare against the refs last fetched. The user's own SSH
  # command is kept, with batch mode added.
  timeout_cmd=$(command -v timeout || command -v gtimeout) || timeout_cmd=""
  if [ -n "$timeout_cmd" ]; then
    local ssh_cmd
    ssh_cmd=${GIT_SSH_COMMAND:-$(git config core.sshCommand 2>/dev/null || echo ssh)}
    GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND="$ssh_cmd -o BatchMode=yes -o ConnectTimeout=10" \
      "$timeout_cmd" 15 git fetch --quiet "$remote" </dev/null 2>/dev/null || true
  fi

  behind=$(git rev-list --count "HEAD..$default" 2>/dev/null) || return 0
  [ "$behind" -gt 0 ] || return 0
  echo "==> Note: HEAD is $behind commit(s) behind $default. If this branch's PR has already merged, start new work on a branch from $default. Otherwise rebase onto its base before publishing, even if its PR is open (docs/operations/pull-requests-slim.md)."
}
note_if_behind_default_branch

# A parallel worktree serves on its own ports (scripts/worktree/worktree.sh). Always run
# the launch checkout's copy against `$root` so an untrusted branch's worktree.sh never
# runs at session start. `claim` serialises under the registry lock: it confirms and
# refreshes an existing slot without reaping, claims a fresh one if an idle slot was
# reclaimed, and is a no-op in a main checkout without .env.worktree.
if [ -x "$launch_worktree_sh" ] && { [ -f .git ] || [ -f .env.worktree ]; }; then
  claim_out=""
  if claim_out="$("$launch_worktree_sh" --root "$root" claim 2>&1)"; then
    if [ -n "$claim_out" ]; then
      echo "==> This worktree has its own ports, not 5173 and 4173:"
      printf '%s\n' "$claim_out"
    fi
  else
    echo "==> Warning: could not claim a worktree port slot:"
    printf '%s\n' "$claim_out"
  fi
fi

[ "$bootstrap" = true ] || exit 0

# scripts/worktree/worktree.sh setup makes the same installs and .env.local for a local
# worktree: keep the two in step.

# Runs a quiet install, its progress lines kept in a log out of the session's context;
# a failure is reported, not fatal, so the rest of the preflight still runs.
install_quietly() {
  local name=$1 dir=$2 log
  shift 2
  log=$(mktemp "${TMPDIR:-/tmp}/$name-install.XXXXXX")
  if (cd "$dir" && "$@") >"$log" 2>&1; then
    rm -f "$log"
    echo "==> Installed $name dependencies."
  else
    echo "==> Warning: $* failed in ${dir/#./the root} (log: $log). Fix it before running any check."
  fi
}

install_quietly pnpm . pnpm install --frozen-lockfile

if command -v uv >/dev/null 2>&1; then
  install_quietly uv apps/api uv sync --locked
else
  echo "==> Warning: uv is not installed, so the API's dependencies are not; API checks (pnpm typecheck, pnpm api:*) need it (docs/operations/machine-setup.md)."
fi

# `pnpm editor:dev` needs the editor's .env.local: vite dev does not read .env.production.
if [ ! -f apps/editor/.env.local ]; then
  if cp apps/editor/.env.example apps/editor/.env.local 2>/dev/null; then
    echo "==> Created apps/editor/.env.local from apps/editor/.env.example."
  else
    echo "==> Warning: could not create apps/editor/.env.local from apps/editor/.env.example."
  fi
fi
exit 0
