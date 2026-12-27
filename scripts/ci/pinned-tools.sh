#!/usr/bin/env bash
# The command-line tools CI downloads rather than installs, each pinned by version and
# SHA-256 and checked before it runs: Trivy (scripts/container/trivy-scan.sh, CHO-070 D3),
# Terraform and TFLint with its Google ruleset (infra/ci/verify.sh, STY-119 D23),
# actionlint (ci.yml's Repository job), ShellCheck (scripts/ci/shellcheck.sh) and
# OSV-Scanner (scripts/ci/osv-scan.sh).
# Source it, then call install_<tool> <directory>. Dependabot cannot bump these: a bump
# changes the version and checksum here, but for Terraform's, which `pnpm repo:sync-pins`
# takes from infra-apply's step image (build/infra-step-images.test.ts holds the two to
# one version).
#
# Each download is kept in ROADMAPS_TOOL_CACHE (by default
# ${XDG_CACHE_HOME:-~/.cache}/roadmaps/pinned-tools) under its checksum, so a later run,
# in this checkout or another, downloads nothing. Only a copy in <directory> is used, and
# only once it passes its checksum: a cached file that fails it is downloaded afresh, and
# a cache that cannot be written is skipped. A download that fails, or fails its checksum,
# leaves no file behind, so even a caller that tests an install (`if install_<tool> …`,
# where `set -e` stops nothing) has nothing unchecked to run.

TRIVY_VERSION=0.76.2
TRIVY_SHA256=bc0fc726e017b8927a62b2d3531d7a84ee01769daf5c99ed866dced54089fdbf
TERRAFORM_VERSION=1.17.3
TERRAFORM_SHA256=c020da3e2b9e6ab1484119034bfe4233aa2b1669fc10e2455edded020ccd0510
TFLINT_VERSION=0.66.0
TFLINT_SHA256=22be11cadc25cd02401e94c0ccc91aa63467debb8485c2a755d98f4c0a9d1e2e
# infra/.tflint.hcl names the same version.
TFLINT_GOOGLE_VERSION=0.41.0
TFLINT_GOOGLE_SHA256=efb3910bbc9f0b90bebd76d475ca6cd2cf04a032f6cddc8fa7a334e5011da6d6
SHELLCHECK_VERSION=0.11.0
SHELLCHECK_SHA256=8c3be12b05d5c177a04c29e3c78ce89ac86f1595681cab149b65b97c4e227198
ACTIONLINT_VERSION=1.7.12
ACTIONLINT_SHA256=8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8
OSV_SCANNER_VERSION=2.7.1
OSV_SCANNER_SHA256=fb7dab19a8bd9bbe5c3189f09d4b7ee1820c9553a23bac202648a56efd2f6ee8

# _matches <sha256> <file>: whether <file> exists and has that checksum, silently.
_matches() {
  [ -f "$2" ] && echo "$1  $2" | sha256sum --check --strict --status 2> /dev/null
}

# _fetch <url> <sha256> <file>: <file> holds <url>'s download once it passes <sha256>,
# taken from the cache when a copy there passes, else downloaded and then cached.
_fetch() {
  local cache="${ROADMAPS_TOOL_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/roadmaps/pinned-tools}"
  local cached="$cache/$2/${1##*/}"
  if [ -f "$cached" ] && cp "$cached" "$3" && _matches "$2" "$3"; then
    return 0
  fi
  if ! curl -sSfL -o "$3" "$1" || ! echo "$2  $3" | sha256sum --check --strict --quiet; then
    rm -f "$3"
    return 1
  fi
  _cache "$3" "$cached" || echo "pinned-tools: not cached, $cached cannot be written" >&2
}

# _cache <file> <cached>: an atomic copy, so a concurrent run reads a whole file or none.
_cache() {
  local partial
  mkdir -p "$(dirname "$2")" 2> /dev/null || return
  partial="$(mktemp "$2.XXXXXX" 2> /dev/null)" || return
  if cp "$1" "$partial" && mv -f "$partial" "$2"; then
    return 0
  fi
  rm -f "$partial"
  return 1
}

# _unzip <archive> <member> <directory>, with Python's zipfile, which every runner has.
_unzip() {
  python3 -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extract(sys.argv[2], sys.argv[3])' "$1" "$2" "$3"
  chmod +x "$3/$2"
}

install_trivy() {
  local archive="trivy_${TRIVY_VERSION}_Linux-64bit.tar.gz"
  _fetch "https://github.com/aquasecurity/trivy/releases/download/v${TRIVY_VERSION}/${archive}" \
    "$TRIVY_SHA256" "$1/$archive"
  tar -xzf "$1/$archive" -C "$1" trivy
}

install_terraform() {
  local archive="terraform_${TERRAFORM_VERSION}_linux_amd64.zip"
  _fetch "https://releases.hashicorp.com/terraform/${TERRAFORM_VERSION}/${archive}" \
    "$TERRAFORM_SHA256" "$1/$archive"
  _unzip "$1/$archive" terraform "$1"
}

# Installs TFLint and, into TFLINT_PLUGIN_DIR's layout under <directory>/plugins, its
# Google ruleset, so `tflint --init` downloads nothing.
install_tflint() {
  _fetch "https://github.com/terraform-linters/tflint/releases/download/v${TFLINT_VERSION}/tflint_linux_amd64.zip" \
    "$TFLINT_SHA256" "$1/tflint.zip"
  _unzip "$1/tflint.zip" tflint "$1"
  local plugin="$1/plugins/github.com/terraform-linters/tflint-ruleset-google/${TFLINT_GOOGLE_VERSION}"
  mkdir -p "$plugin"
  _fetch "https://github.com/terraform-linters/tflint-ruleset-google/releases/download/v${TFLINT_GOOGLE_VERSION}/tflint-ruleset-google_linux_amd64.zip" \
    "$TFLINT_GOOGLE_SHA256" "$1/tflint-ruleset-google.zip"
  _unzip "$1/tflint-ruleset-google.zip" tflint-ruleset-google "$plugin"
}

install_actionlint() {
  local archive="actionlint_${ACTIONLINT_VERSION}_linux_amd64.tar.gz"
  _fetch "https://github.com/rhysd/actionlint/releases/download/v${ACTIONLINT_VERSION}/${archive}" \
    "$ACTIONLINT_SHA256" "$1/$archive"
  tar -xzf "$1/$archive" -C "$1" actionlint
}

install_shellcheck() {
  local archive="shellcheck-v${SHELLCHECK_VERSION}.linux.x86_64.tar.xz"
  _fetch "https://github.com/koalaman/shellcheck/releases/download/v${SHELLCHECK_VERSION}/${archive}" \
    "$SHELLCHECK_SHA256" "$1/$archive"
  tar -xJf "$1/$archive" -C "$1" --strip-components=1 "shellcheck-v${SHELLCHECK_VERSION}/shellcheck"
}

install_osv_scanner() {
  _fetch "https://github.com/google/osv-scanner/releases/download/v${OSV_SCANNER_VERSION}/osv-scanner_linux_amd64" \
    "$OSV_SCANNER_SHA256" "$1/osv-scanner"
  chmod +x "$1/osv-scanner"
}
