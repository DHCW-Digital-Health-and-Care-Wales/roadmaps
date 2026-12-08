#!/usr/bin/env bash
# Checks that product-roadmaps' deploy still works under the install it uses,
# `pnpm install --filter @roadmaps/public-site`: that installs the site's own
# dependencies but not those of the workspace packages it links, such as
# `@roadmaps/api-types`' `zod`, which only the API's sync needs (STY-158). In a copy of
# HEAD installed that way, it runs the deploy's two steps:
#
# - `pnpm site:sync` with a source the sync refuses, so every module the sheet's sync
#   loads must resolve before the refusal, with no read of the sheet or any network;
# - `pnpm site:build` from the example data.
#
# CI's site-api job runs it; locally, commit first, since only HEAD is copied.
set -euo pipefail

refusal='ROADMAPS_SOURCE must be "sheets" (the default) or "api"'

copy="$(mktemp -d)"
trap 'rm -rf "$copy"' EXIT
git archive HEAD | tar -x -C "$copy"
cd "$copy"

pnpm install --frozen-lockfile --prefer-offline --filter @roadmaps/public-site >/dev/null

if output="$(ROADMAPS_SOURCE=refused pnpm site:sync 2>&1)"; then
  echo "The sync accepted ROADMAPS_SOURCE=refused." >&2
  exit 1
fi
if ! grep -qF "$refusal" <<<"$output"; then
  printf '%s\n' "$output" >&2
  echo "The sync failed before reading its source under the deploy's install." >&2
  exit 1
fi

if ! output="$(ROADMAPS_DATA=e2e/fixtures/roadmaps.json pnpm site:build 2>&1)"; then
  printf '%s\n' "$output" >&2
  echo "The build failed under the deploy's install." >&2
  exit 1
fi
echo "The sync starts and the site builds under the deploy's install."
