#!/usr/bin/env bash
# Checks every lockfile the repository holds against the OSV database, for
# .github/workflows/dependency-audit.yml and for whoever answers what it finds
# (docs/operations/dependency-updates.md).
#
#   scripts/ci/osv-scan.sh [--advisories <file>]
#
# OSV-Scanner is pinned by version and checksum, in scripts/ci/pinned-tools.sh. Findings
# fail the scan, but for those osv-scanner.toml lets pass until their date. With
# --advisories they are written to <file> instead, one public ID a line, and only a scan
# that could not run fails. The ID is the CVE when there is one, which is also what Trivy
# reports, else OSV's own.
set -euo pipefail

advisories=
if [ "$#" -eq 2 ] && [ "$1" = --advisories ]; then
  advisories="$2"
elif [ "$#" -ne 0 ]; then
  echo "usage: $0 [--advisories <file>]" >&2
  exit 2
fi

root="$(cd "$(dirname "$0")/../.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# shellcheck source=scripts/ci/pinned-tools.sh
source "$root/scripts/ci/pinned-tools.sh"
install_osv_scanner "$work"

# --recursive finds each lockfile, those an app adds included; --config applies the
# root's osv-scanner.toml to each, which OSV-Scanner otherwise reads only beside the
# lockfile. It exits 1 on findings, and above 1 when it could not scan.
status=0
(cd "$root" && "$work/osv-scanner" scan source --recursive --config osv-scanner.toml \
  --format json --output-file "$work/report.json" .) || status=$?
if [ "$status" -gt 1 ]; then
  echo "FAILED: OSV-Scanner could not scan (exit $status)" >&2
  exit "$status"
fi

jq -r --arg root "$root/" '
  .results[] | .source.path as $lockfile | .packages[] | .package as $package | .groups[]
  | (.aliases // [] | map(select(startswith("CVE-")))[0]) // .ids[0]
  | "\(.) \($package.name)@\($package.version) in \($lockfile | ltrimstr($root))"
' "$work/report.json" > "$work/findings"

if [ "$status" -eq 0 ] && [ ! -s "$work/findings" ]; then
  [ -z "$advisories" ] || : > "$advisories"
  echo "No lockfile has a known vulnerability."
  exit 0
fi
if [ "$status" -eq 0 ] || [ ! -s "$work/findings" ]; then
  echo "FAILED: OSV-Scanner's exit status ($status) and its report disagree" >&2
  exit 1
fi

echo "Known vulnerabilities:"
cat "$work/findings"
[ -n "$advisories" ] || exit 1
cut -d ' ' -f 1 "$work/findings" | sort -u > "$advisories"
