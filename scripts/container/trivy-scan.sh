#!/usr/bin/env bash
# Scans images with Trivy, the one scan every gate runs (CHO-070 S4): CI's container-verify
# job on a pull request or manual run that can change an image, and the dependency
# audit's image job (.github/workflows/dependency-audit.yml).
#
#   scripts/container/trivy-scan.sh [--advisories <file>] <image>...
#
# Trivy is pinned by version and checksum, in scripts/ci/pinned-tools.sh. HIGH and
# CRITICAL findings with a fix fail the scan, but for those .trivyignore.yaml lets pass
# until their date; Trivy's default scanners run, its vulnerabilities and secrets. With
# --advisories, the audit's option, vulnerabilities are written to <file> instead, one
# public ID a line, and only a secret or a scan that could not run fails. Its
# database comes fresh from Aqua's official mirrors, in Trivy's own default order, named
# here so a later Trivy cannot change them: never from a cache or a skipped update, so a
# scan is never staler than the database (CHO-070 D3). It lands in a cache of the run's
# own, so scans in parallel checkouts never share one. Every image is scanned, and the
# scan fails if any failed.
set -euo pipefail

advisories=
if [ "${1:-}" = --advisories ] && [ "$#" -ge 2 ]; then
  advisories="$2"
  shift 2
fi
if [ "$#" -eq 0 ]; then
  echo "usage: $0 [--advisories <file>] <image>..." >&2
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

scan() {
  "$work/trivy" image --severity HIGH,CRITICAL --ignore-unfixed \
    --ignorefile "$root/.trivyignore.yaml" \
    --db-repository "$DB_REPOSITORIES" --java-db-repository "$JAVA_DB_REPOSITORIES" \
    --cache-dir "$work/trivy-cache" --no-progress --skip-version-check "$@"
}

# list_advisories <image>: prints what a scan found and adds its vulnerabilities' IDs to
# the list. It fails on a secret, which has no advisory to report, and when Trivy says it
# found something the report does not show.
list_advisories() {
  local report="$work/report.json" ids status=0
  scan --exit-code 3 --format json --output "$report" "$1" || status=$?
  [ "$status" -eq 0 ] || [ "$status" -eq 3 ] || return
  "$work/trivy" convert --format table "$report" || return
  ids="$(jq -r '.Results[]?.Vulnerabilities[]?.VulnerabilityID' "$report")" || return
  [ "$status" -eq 0 ] || [ -n "$ids" ] || return
  jq -e '[.Results[]?.Secrets[]?] == []' "$report" > /dev/null || return
  printf '%s\n' "$ids" >> "$work/advisories"
}

failed=()
: > "$work/advisories"
for image in "$@"; do
  echo "== Trivy: $image"
  if [ -n "$advisories" ]; then
    list_advisories "$image" || failed+=("$image")
  else
    scan --exit-code 1 "$image" || failed+=("$image")
  fi
done

if [ "${#failed[@]}" -gt 0 ]; then
  if [ -n "$advisories" ]; then
    echo "FAILED: Trivy found a secret in, or could not scan, ${failed[*]}" >&2
  else
    echo "FAILED: Trivy found HIGH or CRITICAL findings with a fix in, or could not scan, ${failed[*]}" >&2
  fi
  exit 1
fi
if [ -n "$advisories" ]; then
  sed '/^$/d' "$work/advisories" | sort -u > "$advisories"
  echo "Trivy scanned every image."
else
  echo "Every image passed Trivy."
fi
