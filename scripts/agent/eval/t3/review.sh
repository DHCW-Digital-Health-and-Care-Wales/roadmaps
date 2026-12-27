#!/usr/bin/env bash
# Executes the reviewed upstream revision. Run on a disposable machine without secrets.
set -euo pipefail
if [[ $# != 1 || ! $1 =~ ^[0-9a-f]{40}$ ]]; then
  echo "Usage: bash scripts/agent/eval/t3/review.sh <full commit SHA>" >&2
  exit 2
fi

here=$(cd "$(dirname "$0")" && pwd)
cd "$here/../../../.."
work=$(mktemp -d /tmp/roadmaps-t3.XXXXXXXX)
trap 'rm -rf "$work/source" "$work/home" "$work/git"' EXIT
mkdir "$work"/{source,home,candidate}
clean=(env -i "PATH=$PATH" "HOME=$work/home" GIT_TERMINAL_PROMPT=0)
(
  cd "$work"
  "${clean[@]}" git init -q git
  "${clean[@]}" git -C git fetch --no-tags --depth=1 https://github.com/pingdotgg/t3code.git "$1"
  [[ $("${clean[@]}" git -C git rev-parse FETCH_HEAD) == "$1" ]]
  "${clean[@]}" git -C git archive "$1" | tar -xC source
  cd source
  "${clean[@]}" pnpm --filter '@t3tools/evals...' --filter 't3...' install --ignore-scripts --frozen-lockfile --prod
  cp "$here"/{generate.mjs,supported.json} evals/
  "${clean[@]}" node evals/generate.mjs "$1" "$work/candidate"
)
for file in pin probes tools; do
  node_modules/.bin/prettier --stdin-filepath "$here/baseline/$file.json" \
    < "$work/candidate/$file.json" > "$work/$file.json"
  mv "$work/$file.json" "$work/candidate/"
done
echo "Candidate: $work/candidate"
# diff exits 1 for a change, 2 for an error. Leave the baseline alone.
diff -ru "$here/baseline" "$work/candidate"
