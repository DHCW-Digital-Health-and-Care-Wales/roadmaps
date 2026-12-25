#!/usr/bin/env bash
# Runs a package's ESLint or Prettier script, checking again only what changed since its
# last run: cached.sh <eslint | prettier> <argument>...
#
# CI always checks every file. Locally a result is reused while its file and everything
# hashed into `key` below are unchanged. That leaves one gap for CI to catch: a lint rule
# that reads types can newly fail in a file whose imports changed. The reverse, an error
# that outlives its fix in another file, cannot happen, since ESLint's cache is kept only
# when it passes. Prettier never caches a file it would change.
set -euo pipefail
shopt -s nullglob

tool="$1"
shift
[ -z "${CI:-}" ] || exec "$tool" "$@"

root="$(cd "$(dirname "$0")/../.." && pwd)"
# What decides a result besides the file: versions, the configurations and the rules they
# import, and the stylesheet Prettier sorts Tailwind classes by.
key="$(
  cd "$root"
  cat pnpm-lock.yaml .prettierrc.json eslint.*.ts tsconfig*.json \
    {apps,packages}/*/{eslint.config.ts,tsconfig*.json} apps/*/{build,scripts}/*.ts \
    apps/editor/src/styles/*.css packages/design-tokens/*.{css,json} \
    | sha256sum | cut -d' ' -f1
)"

cache="node_modules/.cache/$tool"
mkdir -p node_modules/.cache
next="$(mktemp -d "$cache.XXXXXX")"
trap 'rm -rf "$next"' EXIT
if [ "$(cat "$cache/key" 2> /dev/null)" = "$key" ]; then
  cp "$cache/results" "$next/results" || true # a parallel run may have just replaced it
fi

status=0
"$tool" --cache --cache-strategy content --cache-location "$next/results" "$@" || status=$?
if [ "$status" -eq 0 ] || [ "$tool" = prettier ]; then
  echo "$key" > "$next/key"
  rm -rf "$cache"
  mv "$next" "$cache"
fi
exit "$status"
