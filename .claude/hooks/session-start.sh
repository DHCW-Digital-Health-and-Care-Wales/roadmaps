#!/bin/bash
# Claude Code's SessionStart hook: runs the harness-neutral session preflight
# (scripts/agent/preflight.sh) on the session's checkout, bootstrapping only a remote
# (web) session, since a local checkout is set up by its owner.
#
# The preflight it runs is always the launch checkout's ($CLAUDE_PROJECT_DIR), which
# the session was started in, and only for a session checkout of the same repository;
# any other repository is skipped. Neither the session checkout's preflight nor its
# worktree.sh is ever run: the preflight runs the launch checkout's worktree.sh against
# the session root (`claim` in a linked worktree, which confirms an existing slot or
# reaps and claims a fresh one, and writes .env.worktree), plus installs with --bootstrap.
set -euo pipefail

launch=${CLAUDE_PROJECT_DIR:-}

# Work in the session's current checkout: CLAUDE_PROJECT_DIR stays at the launch
# directory after the session enters a worktree, while the hook input's `cwd` follows it.
hook_cwd=""
if [ ! -t 0 ]; then
  hook_cwd=$(node -e 'let s = ""
process.stdin.on("data", (d) => (s += d)).on("end", () => {
  try { process.stdout.write(JSON.parse(s).cwd ?? "") } catch {}
})' 2>/dev/null) || hook_cwd=""
fi
cd "$(git -C "${hook_cwd:-${launch:-.}}" rev-parse --show-toplevel 2>/dev/null ||
  echo "${launch:-.}")"

# The physical path of the repository's shared git directory, the same for each of its
# worktrees; fails outside a checkout.
repository_of() {
  local dir
  dir=$(git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) &&
    (cd "$dir" && pwd -P)
}

session_repo=$(repository_of "$PWD") || session_repo=""
launch_repo=""
[ -z "$launch" ] || launch_repo=$(repository_of "$launch") || launch_repo=""

if [ -n "$session_repo" ] && [ "$session_repo" = "$launch_repo" ] &&
  [ -x "$launch/scripts/agent/preflight.sh" ]; then
  # Expanded as ${args[@]+…} so that an empty list survives set -u in macOS's bash 3.2.
  args=()
  if [ "${CLAUDE_CODE_REMOTE:-}" = "true" ]; then
    args=(--bootstrap)
  fi
  exec "$launch/scripts/agent/preflight.sh" --root "$PWD" ${args[@]+"${args[@]}"}
fi
echo "==> Note: skipped the session preflight: the session's checkout is not in the launch directory's repository, or the launch directory has no scripts/agent/preflight.sh."
exit 0
