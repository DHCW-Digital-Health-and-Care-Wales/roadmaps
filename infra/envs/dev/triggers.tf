# The `dev` pipeline's triggers beside infra/bootstrap/'s infra-apply and policy-check
# (STY-119 D21, D27), named, run as and configured from ../../cloudbuild/pipeline.json. No
# trigger runs on a pull request, every push trigger fires on main alone, and none
# filters on paths, so each commit builds whole. Build logs never reach GitHub's checks
# (STY-119 D6).

resource "google_cloudbuild_trigger" "build" {
  for_each = {
    build-prod      = "Builds and proves the production image, published with VERIFIED provenance."
    build-dev-tools = "Builds and proves the dev tools image, published with VERIFIED provenance."
  }

  name            = each.key
  location        = var.region
  description     = each.value
  service_account = "projects/${var.project_id}/serviceAccounts/${local.service_accounts[local.pipeline.triggers[each.key].service_account]}"
  filename        = local.pipeline.triggers[each.key].config

  repository_event_config {
    repository = local.repository_id
    push {
      branch = "^main$"
    }
  }

  depends_on = [terraform_data.org_policies_enforced]
}

# Woken through bootstrap's relay of Cloud Build's own topic (DEF-047: Cloud Build refuses
# a trigger on `cloud-builds` itself) when an upstream build succeeds. The message is a
# wake-up alone: deploy-dev re-reads every build it relies on from the Cloud Build API.
resource "google_cloudbuild_trigger" "deploy_dev" {
  name            = "deploy-dev"
  location        = var.region
  description     = "Verifies the newest main commit's builds and images, then deploys them to dev."
  service_account = "projects/${var.project_id}/serviceAccounts/${local.service_accounts[local.pipeline.triggers.deploy-dev.service_account]}"

  pubsub_config {
    topic = "projects/${var.project_id}/topics/${local.pipeline.relay_topic}"
  }

  substitutions = {
    _UPSTREAM_TRIGGER = "$(body.message.data.substitutions.TRIGGER_NAME)"
    _UPSTREAM_STATUS  = "$(body.message.data.status)"
  }
  filter = "_UPSTREAM_STATUS == \"SUCCESS\" && _UPSTREAM_TRIGGER.matches(\"^(${join("|", [for name in keys(local.pipeline.triggers) : name if !contains(["deploy-dev", "policy-check-schedule"], name)])})$\")"

  source_to_build {
    repository = local.repository_id
    ref        = "refs/heads/main"
    repo_type  = "GITHUB"
  }

  git_file_source {
    path       = local.pipeline.triggers.deploy-dev.config
    repository = local.repository_id
    revision   = "refs/heads/main"
    repo_type  = "GITHUB"
  }

  depends_on = [terraform_data.org_policies_enforced]
}
