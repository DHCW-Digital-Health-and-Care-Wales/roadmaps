#!/bin/bash
# Claude Code's SessionStart hook: runs the harness-neutral session preflight
# (scripts/agent/preflight.sh) in the session's checkout, bootstrapping only a remote
# (web) session, since a local checkout is set up by its owner.
set -euo pipefail

# Work in the session's current checkout: CLAUDE_PROJECT_DIR stays at the launch
# directory after the session enters a worktree, while the hook input's `cwd` follows it.
hook_cwd=""
if [ ! -t 0 ]; then
  hook_cwd=$(node -e 'let s = ""
process.stdin.on("data", (d) => (s += d)).on("end", () => {
  try { process.stdout.write(JSON.parse(s).cwd ?? "") } catch {}
})' 2>/dev/null) || hook_cwd=""
fi
cd "$(git -C "${hook_cwd:-$CLAUDE_PROJECT_DIR}" rev-parse --show-toplevel 2>/dev/null ||
  echo "$CLAUDE_PROJECT_DIR")"

# The preflight's arguments, expanded as ${args[@]+…} below so that an empty list
# survives set -u in macOS's bash 3.2.
args=()
if [ "${CLAUDE_CODE_REMOTE:-}" = "true" ]; then
  args=(--bootstrap)
fi

# A checkout on a branch from before the preflight script (the stale case its behind
# note is for) is oriented by the launch directory's copy, pointed at it.
if [ -x scripts/agent/preflight.sh ]; then
  exec ./scripts/agent/preflight.sh ${args[@]+"${args[@]}"}
fi
if [ -x "${CLAUDE_PROJECT_DIR:-}/scripts/agent/preflight.sh" ]; then
  exec "$CLAUDE_PROJECT_DIR/scripts/agent/preflight.sh" --root "$PWD" ${args[@]+"${args[@]}"}
fi
echo "==> Note: neither this checkout nor the launch directory has scripts/agent/preflight.sh; skipped the session preflight."
exit 0
