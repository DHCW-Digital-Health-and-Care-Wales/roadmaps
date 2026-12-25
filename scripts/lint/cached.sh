#!/usr/bin/env bash
# Runs a package's ESLint or Prettier script, checking again only what changed since its
# last passing run: cached.sh <eslint | prettier> <argument>...
#
# CI always checks every file. Locally a result is reused while its file and everything
# hashed into `key` below are unchanged. That leaves one gap for CI to catch: a lint rule
# that reads other files, such as their types or what a component renders, can newly fail
# in a file that did not change. The reverse, an error that outlives its fix in another
# file, cannot happen, since only a passing run is kept.
set -euo pipefail
shopt -s nullglob

tool="$1"
shift
[ -z "${CI:-}" ] || exec "$tool" "$@"

root="$(cd "$(dirname "$0")/../.." && pwd)"
# What decides a result besides the file: installed versions, the configurations, the
# rules they import (*-lint.ts), the components shadcn/no-restyle reads, and the
# stylesheets it and Prettier's Tailwind sorting read.
key="$(
  cd "$root"
  cat node_modules/.pnpm/lock.yaml .prettierrc.json eslint.*.ts tsconfig*.json \
    {apps,packages}/*/{,tests/*/}{eslint.config.ts,tsconfig*.json,components.json} \
    apps/*/{build,scripts}/*-lint.ts apps/editor/src/components/ui/*.tsx \
    apps/editor/src/styles/globals.css packages/design-tokens/tokens.css \
    | git hash-object --stdin
)"

# Each run works on its own copy, so parallel runs never share one.
cache="node_modules/.cache/$tool"
mkdir -p "$cache"
work="$(mktemp -d "$cache/.run.XXXXXX")"
trap 'rm -rf "$work"' EXIT
cp "$cache/$key" "$work/results" 2> /dev/null || true

"$tool" --cache --cache-strategy content --cache-location "$work/results" "$@"

if [ -f "$work/results" ]; then
  # Under a new key, clear the older results; naming $key gives rm an operand when none exist.
  [ -f "$cache/$key" ] || rm -f "$cache"/* "$cache/$key"
  mv "$work/results" "$cache/$key"
fi
