locals {
  # This repository, public, and its 2nd-gen link, whose ID infra/bootstrap/ creates
  # from these fixed names (STY-119 D26).
  github_repository = "https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps.git"
  repository_id     = "projects/${var.project_id}/locations/${var.region}/connections/github/repositories/roadmaps"

  # The pipeline's trigger names, accounts and configs, which deploy-dev reads too.
  pipeline = jsondecode(file("${path.module}/../../cloudbuild/pipeline.json"))

  # The user-managed service accounts infra/bootstrap/ creates.
  service_accounts = {
    for name in ["dev-prod-builder", "dev-tools-builder", "dev-app-deployer", "dev-runtime"] :
    name => "${name}@${var.project_id}.iam.gserviceaccount.com"
  }
  iap_service_agent = "serviceAccount:service-${var.project_number}@gcp-sa-iap.iam.gserviceaccount.com"

  # `dev`'s services by mode, `editor` and `public` (STY-159), and each one's own host:
  # the editor's origin is the mock's too (STY-124's contract).
  services      = local.pipeline.services
  hosts         = { for mode, name in local.services : mode => "${name}-${var.project_number}.${var.region}.run.app" }
  editor_origin = "https://${local.hosts.editor}"

  # The images Cloud Run pulls through the Docker Hub remote repository (STY-119 D19),
  # and what deploy-dev deploys, from each service's containers/<service>.json, its
  # source of truth.
  containers = { for mode, name in local.services : mode => jsondecode(file("${path.module}/containers/${name}.json")) }
  docker_hub = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.docker_hub.repository_id}/library"

  org_policies           = jsondecode(file("${path.module}/../../org-policies.json")).dev
  org_policy_constraints = concat(local.org_policies.enforced, [local.org_policies.locations.constraint])
}
