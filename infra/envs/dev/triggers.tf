# The `dev` pipeline's triggers beside infra/bootstrap/'s infra-apply and policy-check
# (STY-119 D21, D27). No trigger runs on a pull request, every push trigger fires on
# main alone, and none filters on paths, so each commit builds whole. Build logs never
# reach GitHub's checks (STY-119 D6).

resource "google_cloudbuild_trigger" "build_prod" {
  name            = "build-prod"
  location        = var.region
  description     = "Builds and proves the production image, published with VERIFIED provenance."
  service_account = "projects/${var.project_id}/serviceAccounts/${local.service_accounts["dev-prod-builder"]}"
  filename        = "infra/cloudbuild/build-prod.yaml"

  repository_event_config {
    repository = local.repository_id
    push {
      branch = "^main$"
    }
  }

  depends_on = [terraform_data.org_policies_enforced]
}

resource "google_cloudbuild_trigger" "build_dev_tools" {
  name            = "build-dev-tools"
  location        = var.region
  description     = "Builds and proves the dev tools image, published with VERIFIED provenance."
  service_account = "projects/${var.project_id}/serviceAccounts/${local.service_accounts["dev-tools-builder"]}"
  filename        = "infra/cloudbuild/build-dev-tools.yaml"

  repository_event_config {
    repository = local.repository_id
    push {
      branch = "^main$"
    }
  }

  depends_on = [terraform_data.org_policies_enforced]
}

# Woken by Cloud Build's own topic when an upstream build succeeds. The message is a
# wake-up alone: deploy-dev re-reads every build it relies on from the Cloud Build API.
resource "google_cloudbuild_trigger" "deploy_dev" {
  name            = "deploy-dev"
  location        = var.region
  description     = "Verifies the newest main commit's builds and images, then deploys them to dev."
  service_account = "projects/${var.project_id}/serviceAccounts/${local.service_accounts["dev-app-deployer"]}"

  pubsub_config {
    topic = "projects/${var.project_id}/topics/cloud-builds"
  }

  substitutions = {
    _UPSTREAM_TRIGGER = "$(body.message.data.substitutions.TRIGGER_NAME)"
    _UPSTREAM_STATUS  = "$(body.message.data.status)"
  }
  filter = "_UPSTREAM_STATUS == \"SUCCESS\" && _UPSTREAM_TRIGGER.matches(\"^(infra-apply|policy-check|build-prod|build-dev-tools)$\")"

  source_to_build {
    repository = local.repository_id
    ref        = "refs/heads/main"
    repo_type  = "GITHUB"
  }

  git_file_source {
    path       = "infra/cloudbuild/deploy-dev.yaml"
    repository = local.repository_id
    revision   = "refs/heads/main"
    repo_type  = "GITHUB"
  }

  depends_on = [terraform_data.org_policies_enforced]
}
