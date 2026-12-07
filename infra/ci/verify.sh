#!/usr/bin/env bash
# Every check of infra/ that needs no Google credentials (STY-119 D13, D23, D31; STY-125
# S2): terraform fmt, validate and test (mocked providers) in each stack and module,
# TFLint with its Google ruleset, Trivy's configuration scan, and the unit tests of the
# pipeline's scripts. CI's Infrastructure job runs it, and so can anyone, from anywhere:
#
#   infra/ci/verify.sh
#
# The public-repository identifier check and the step images' lockstep check run with the
# repository's own tests (build/public-identifiers.test.ts,
# build/infra-step-images.test.ts). Each tool is pinned by version and checksum
# (scripts/ci/pinned-tools.sh); providers by each directory's committed lock file. It
# writes nothing into the checkout: each directory's Terraform data and Trivy's cache
# live in a temporary directory of the run's own, so runs in parallel checkouts never
# meet.
set -euo pipefail

infra="$(cd "$(dirname "$0")/.." && pwd)"
root="$(dirname "$infra")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# shellcheck source=scripts/ci/pinned-tools.sh
source "$root/scripts/ci/pinned-tools.sh"
install_terraform "$work"
install_tflint "$work"
install_trivy "$work"
export PATH="$work:$PATH" TFLINT_PLUGIN_DIR="$work/plugins" TF_IN_AUTOMATION=1

echo "== terraform fmt"
terraform fmt -check -recursive -diff "$infra"

# Every stack and module: each directory with a versions.tf.
find "$infra" -name versions.tf ! -path '*/.terraform/*' | sed 's|/versions\.tf$||' | sort \
  | while IFS= read -r dir; do
    relpath="${dir#"$infra"/}"
    echo "== terraform validate and test: $relpath"
    export TF_DATA_DIR="$work/tf-data/$relpath"
    terraform -chdir="$dir" init -backend=false -input=false -lockfile=readonly > /dev/null
    terraform -chdir="$dir" validate
    terraform -chdir="$dir" test
  done

echo "== tflint"
tflint --chdir="$infra" --config="$infra/.tflint.hcl" --init
tflint --chdir="$infra" --config="$infra/.tflint.hcl" --recursive

# Every severity fails it; a finding accepted by decision (no customer-managed keys,
# STY-119 D16) is suppressed inline where it is raised, with its reason.
echo "== trivy config"
trivy config --exit-code 1 --skip-version-check --quiet --cache-dir "$work/trivy-cache" "$infra"

echo "== the pipeline scripts' unit tests"
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover --start-directory "$infra/tests" \
  --top-level-directory "$infra/tests"
