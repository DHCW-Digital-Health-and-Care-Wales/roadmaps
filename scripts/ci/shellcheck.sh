#!/usr/bin/env bash
# Runs ShellCheck over every tracked shell script (`git ls-files '*.sh'`): `pnpm
# repo:shellcheck`, which ci.yml's Repository job, `pnpm verify:gate` and the pre-commit
# hook run. On Linux x86_64 (CI, and the shared development host) it is the release
# scripts/ci/pinned-tools.sh pins by version and checksum, so a developer's machine and
# CI agree; a different shellcheck can raise different findings. Elsewhere, where that
# build cannot run, a shellcheck on PATH is used, and its version said when it differs.
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=scripts/ci/pinned-tools.sh
source "$root/scripts/ci/pinned-tools.sh"

if [ "$(uname -sm)" = "Linux x86_64" ]; then
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT
  install_shellcheck "$work"
  binary="$work/shellcheck"
elif binary="$(command -v shellcheck)"; then
  found="$("$binary" --version | sed -n 's/^version: //p')"
  if [ "$found" != "$SHELLCHECK_VERSION" ]; then
    echo "shellcheck.sh: using shellcheck $found from PATH; CI runs $SHELLCHECK_VERSION, so findings may differ" >&2
  fi
else
  echo "shellcheck.sh: no pinned build for $(uname -sm); install shellcheck $SHELLCHECK_VERSION (e.g. brew install shellcheck), or commit with LEFTHOOK=0 and let CI check" >&2
  exit 1
fi

cd "$root"
git ls-files -z '*.sh' | xargs -0 "$binary" --external-sources
