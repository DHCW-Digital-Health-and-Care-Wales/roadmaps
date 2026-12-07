#!/usr/bin/env bash
# Lints the workflows with actionlint, pinned by version and checksum
# (scripts/ci/pinned-tools.sh): ci.yml's Repository job runs it, and so does
# `pnpm verify:gate`. actionlint runs shellcheck on each run: block when shellcheck is
# installed, as it is on GitHub's runners. Arguments pass to actionlint.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# shellcheck source=scripts/ci/pinned-tools.sh
source "$root/scripts/ci/pinned-tools.sh"
install_actionlint "$work"
cd "$root"
"$work/actionlint" "$@"
