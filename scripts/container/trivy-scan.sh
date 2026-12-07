#!/usr/bin/env bash
# Scans images with Trivy, the one scan every gate runs (CHO-070 S4): CI's container-verify
# job on a pull request or manual run that can change an image, and the dependency
# audit's image job on each push to main and weekly (.github/workflows/dependency-audit.yml).
#
#   scripts/container/trivy-scan.sh <image>...
#
# Trivy is pinned by version and checksum, in scripts/ci/pinned-tools.sh. HIGH and
# CRITICAL findings with a fix fail the scan, but for those .trivyignore.yaml lets pass
# until their date; Trivy's default scanners run, its vulnerabilities and secrets. Its
# database comes fresh from Aqua's official mirrors, in Trivy's own default order, named
# here so a later Trivy cannot change them: never from a cache or a skipped update, so a
# scan is never staler than the database (CHO-070 D3). It lands in a cache of the run's
# own, so scans in parallel checkouts never share one. Every image is scanned, and the
# scan fails if any failed.
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "usage: $0 <image>..." >&2
  exit 2
fi

DB_REPOSITORIES=mirror.gcr.io/aquasec/trivy-db:2,ghcr.io/aquasecurity/trivy-db:2
JAVA_DB_REPOSITORIES=mirror.gcr.io/aquasec/trivy-java-db:1,ghcr.io/aquasecurity/trivy-java-db:1

root="$(cd "$(dirname "$0")/../.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# shellcheck source=scripts/ci/pinned-tools.sh
source "$root/scripts/ci/pinned-tools.sh"
install_trivy "$work"

failed=()
for image in "$@"; do
  echo "== Trivy: $image"
  if ! "$work/trivy" image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 \
    --ignorefile "$root/.trivyignore.yaml" \
    --db-repository "$DB_REPOSITORIES" --java-db-repository "$JAVA_DB_REPOSITORIES" \
    --cache-dir "$work/trivy-cache" --no-progress --skip-version-check "$image"; then
    failed+=("$image")
  fi
done

if [ "${#failed[@]}" -gt 0 ]; then
  echo "FAILED: Trivy found HIGH or CRITICAL findings with a fix in, or could not scan, ${failed[*]}" >&2
  exit 1
fi
echo "Every image passed Trivy."
