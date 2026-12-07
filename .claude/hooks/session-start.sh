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

# A checkout on a branch from before the preflight script has none to run.
if [ ! -x scripts/agent/preflight.sh ]; then
  echo "==> Note: this checkout has no scripts/agent/preflight.sh; skipped the session preflight."
  exit 0
fi
if [ "${CLAUDE_CODE_REMOTE:-}" = "true" ]; then
  exec ./scripts/agent/preflight.sh --bootstrap
fi
exec ./scripts/agent/preflight.sh
