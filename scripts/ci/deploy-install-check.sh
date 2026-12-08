#!/usr/bin/env bash
# Checks that the public site's sync starts under the install product-roadmaps' deploy
# uses (`pnpm install --filter @roadmaps/public-site`), which leaves out the
# dependencies of every other workspace package, the site's own included only when it
# declares them. It installs that way in a copy of HEAD and runs `pnpm site:sync` with
# a source the sync refuses: the refusal shows every module the Sheets sync loads
# resolved, with no read of the sheet or any network (STY-158). CI's site-api job runs
# it; locally, commit first, since only HEAD is copied.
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
echo "The sync starts under the deploy's install."
