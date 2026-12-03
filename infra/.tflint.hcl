# TFLint for every stack and module under infra/ (STY-119 D23), run by infra/ci/verify.sh
# with the Google ruleset scripts/ci/pinned-tools.sh installs, at this version.
config {
  call_module_type = "local"
}

plugin "terraform" {
  enabled = true
  preset  = "recommended"
}

plugin "google" {
  enabled = true
  version = "0.41.0"
  source  = "github.com/terraform-linters/tflint-ruleset-google"
}
