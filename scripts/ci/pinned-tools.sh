#!/usr/bin/env bash
# The command-line tools CI downloads rather than installs, each pinned by version and
# SHA-256 and checked before it runs: Trivy (scripts/container/trivy-scan.sh, CHO-070 D3)
# and Terraform and TFLint with its Google ruleset (infra/ci/verify.sh, STY-119 D23).
# Source it, then call install_<tool> <directory>. Dependabot cannot bump these: a bump
# changes the version and checksum here, and Terraform's also changes infra-apply's step
# image (build/infra-step-images.test.ts holds the two to one version).

TRIVY_VERSION=0.76.2
TRIVY_SHA256=bc0fc726e017b8927a62b2d3531d7a84ee01769daf5c99ed866dced54089fdbf
TERRAFORM_VERSION=1.17.2
TERRAFORM_SHA256=e6f16b2f0b137ee5729caa8c4e79a3bae4ee261acd198a1fcfa8584a6296605b
TFLINT_VERSION=0.66.0
TFLINT_SHA256=22be11cadc25cd02401e94c0ccc91aa63467debb8485c2a755d98f4c0a9d1e2e
# infra/.tflint.hcl names the same version.
TFLINT_GOOGLE_VERSION=0.41.0
TFLINT_GOOGLE_SHA256=efb3910bbc9f0b90bebd76d475ca6cd2cf04a032f6cddc8fa7a334e5011da6d6

# _fetch <url> <sha256> <file>
_fetch() {
  curl -sSfL -o "$3" "$1"
  echo "$2  $3" | sha256sum --check --strict --quiet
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
