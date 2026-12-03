#!/usr/bin/env bash
# Scans images with Trivy, the one scan every gate runs (CHO-070 S4): CI's container-verify
# job on a pull request or manual run that can change an image, and the dependency
# audit's image job on each push to main and weekly (.github/workflows/dependency-audit.yml).
#
#   scripts/container/trivy-scan.sh <image>...
#
# Trivy is pinned by version and checksum. HIGH and CRITICAL findings with a fix fail
# the scan, but for those .trivyignore.yaml lets pass until their date; Trivy's default
# scanners run, its vulnerabilities and secrets. Its database comes fresh from Aqua's
# official mirrors, in Trivy's own default order, named here so a later Trivy cannot
# change them: never from a cache or a skipped update, so a scan is never staler than
# the database (CHO-070 D3). Every image is scanned, and the scan fails if any failed.
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "usage: $0 <image>..." >&2
  exit 2
fi

TRIVY_VERSION=0.76.2
TRIVY_SHA256=bc0fc726e017b8927a62b2d3531d7a84ee01769daf5c99ed866dced54089fdbf
DB_REPOSITORIES=mirror.gcr.io/aquasec/trivy-db:2,ghcr.io/aquasecurity/trivy-db:2
JAVA_DB_REPOSITORIES=mirror.gcr.io/aquasec/trivy-java-db:1,ghcr.io/aquasecurity/trivy-java-db:1

root="$(cd "$(dirname "$0")/../.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

archive="trivy_${TRIVY_VERSION}_Linux-64bit.tar.gz"
curl -sSfL -o "$work/$archive" \
  "https://github.com/aquasecurity/trivy/releases/download/v${TRIVY_VERSION}/${archive}"
echo "${TRIVY_SHA256}  $work/$archive" | sha256sum --check --strict
tar -xzf "$work/$archive" -C "$work" trivy

failed=()
for image in "$@"; do
  echo "== Trivy: $image"
  if ! "$work/trivy" image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 \
    --ignorefile "$root/.trivyignore.yaml" \
    --db-repository "$DB_REPOSITORIES" --java-db-repository "$JAVA_DB_REPOSITORIES" \
    --no-progress --skip-version-check "$image"; then
    failed+=("$image")
  fi
done

if [ "${#failed[@]}" -gt 0 ]; then
  echo "FAILED: Trivy found HIGH or CRITICAL findings with a fix in, or could not scan, ${failed[*]}" >&2
  exit 1
fi
echo "Every image passed Trivy."
