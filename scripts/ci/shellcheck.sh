#!/usr/bin/env bash
# Runs ShellCheck over every tracked shell script (`git ls-files '*.sh'`). The pinned
# release is used, downloaded once and checked against its SHA-256, so a developer's
# machine and CI lint with one version and agree; a different system shellcheck would
# raise different findings. Bumping it changes the version and checksum below together.
# The cache is shared with scripts/ci/pinned-tools.sh's users.
set -euo pipefail

SHELLCHECK_VERSION=0.11.0
SHELLCHECK_SHA256=8c3be12b05d5c177a04c29e3c78ce89ac86f1595681cab149b65b97c4e227198

root="$(git rev-parse --show-toplevel)"
cache="${XDG_CACHE_HOME:-$HOME/.cache}/roadmaps/pinned-tools/shellcheck-${SHELLCHECK_VERSION}"
binary="$cache/shellcheck"

if [ ! -x "$binary" ]; then
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT
  archive="shellcheck-v${SHELLCHECK_VERSION}.linux.x86_64.tar.xz"
  curl -sSfL -o "$work/$archive" \
    "https://github.com/koalaman/shellcheck/releases/download/v${SHELLCHECK_VERSION}/${archive}"
  echo "${SHELLCHECK_SHA256}  $work/$archive" | sha256sum --check --strict --quiet
  tar -xJf "$work/$archive" -C "$work" "shellcheck-v${SHELLCHECK_VERSION}/shellcheck"
  mkdir -p "$cache"
  # Moved into place whole, so a run cut short never leaves a half-written binary.
  mv "$work/shellcheck-v${SHELLCHECK_VERSION}/shellcheck" "$binary.tmp"
  mv "$binary.tmp" "$binary"
fi

cd "$root"
git ls-files -z '*.sh' | xargs -0 "$binary" --external-sources
