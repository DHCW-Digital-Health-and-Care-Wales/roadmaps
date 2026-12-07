#!/usr/bin/env bash
# Runs ShellCheck over every tracked shell script (`git ls-files '*.sh'`). On Linux x86_64
# (CI, and the shared development host) the pinned release is used, downloaded once and
# checked against its SHA-256, so a developer's machine and CI lint with one version and
# agree; a different shellcheck can raise different findings. Elsewhere, where the pinned
# build cannot run, a shellcheck on PATH is used, and its version said when it differs.
# Bumping the pin changes the version and checksum below together. Kept apart from
# scripts/ci/pinned-tools.sh, whose tools CI installs into a run's own directory: this one
# is cached per machine and falls back to PATH, for the pre-commit hook.
set -euo pipefail

SHELLCHECK_VERSION=0.11.0
SHELLCHECK_SHA256=8c3be12b05d5c177a04c29e3c78ce89ac86f1595681cab149b65b97c4e227198

root="$(git rev-parse --show-toplevel)"

if [ "$(uname -sm)" = "Linux x86_64" ]; then
  cache="${XDG_CACHE_HOME:-$HOME/.cache}/roadmaps/pinned-tools/shellcheck-${SHELLCHECK_VERSION}"
  binary="$cache/shellcheck"
  if [ ! -x "$binary" ]; then
    mkdir -p "$cache"
    # Downloaded and unpacked beside the binary under a name of its own, so two first
    # runs at once (two worktrees' hooks) never write one file, and the rename into
    # place is atomic: no run ever finds a half-written binary.
    work="$(mktemp -d "$cache/download.XXXXXX")"
    trap 'rm -rf "$work"' EXIT
    archive="shellcheck-v${SHELLCHECK_VERSION}.linux.x86_64.tar.xz"
    curl -sSfL -o "$work/$archive" \
      "https://github.com/koalaman/shellcheck/releases/download/v${SHELLCHECK_VERSION}/${archive}"
    echo "${SHELLCHECK_SHA256}  $work/$archive" | sha256sum --check --strict --quiet
    tar -xJf "$work/$archive" -C "$work" "shellcheck-v${SHELLCHECK_VERSION}/shellcheck"
    mv -f "$work/shellcheck-v${SHELLCHECK_VERSION}/shellcheck" "$binary"
  fi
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
