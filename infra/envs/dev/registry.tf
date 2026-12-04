# The production image's repository: written by dev-prod-builder alone, read by
# dev-app-deployer for provenance (STY-119 S3, D21).
module "prod_images" {
  source = "../../modules/artifact-registry"

  project_id    = var.project_id
  region        = var.region
  repository_id = "roadmaps"
  description   = "The production image, built on main with VERIFIED provenance (build-prod)."
  writers       = ["serviceAccount:${local.service_accounts["dev-prod-builder"]}"]
  readers       = ["serviceAccount:${local.service_accounts["dev-app-deployer"]}"]

  depends_on = [terraform_data.org_policies_enforced]
}

# The `dev` tools image's own repository, never promoted, and readable by no other
# project: written by dev-tools-builder alone (STY-119 D21).
module "dev_tools_images" {
  source = "../../modules/artifact-registry"

  project_id    = var.project_id
  region        = var.region
  repository_id = "roadmaps-dev-tools"
  description   = "The dev tools image, for dev alone (build-dev-tools)."
  writers       = ["serviceAccount:${local.service_accounts["dev-tools-builder"]}"]
  readers       = ["serviceAccount:${local.service_accounts["dev-app-deployer"]}"]

  depends_on = [terraform_data.org_policies_enforced]
}

# Docker Hub through Artifact Registry, for the stock PostgreSQL sidecar and the initial
# placeholder, each pulled by digest (STY-119 D19).
resource "google_artifact_registry_repository" "docker_hub" {
  location      = var.region
  repository_id = "docker-hub"
  description   = "Docker Hub, for images dev pulls by digest."
  format        = "DOCKER"
  mode          = "REMOTE_REPOSITORY"

  remote_repository_config {
    docker_repository {
      public_repository = "DOCKER_HUB"
    }
  }

  depends_on = [terraform_data.org_policies_enforced]
}

# Cloud Run checks that whoever updates a service can read every image in it, so
# dev-app-deployer reads this repository for the PostgreSQL sidecar it keeps (DEF-050).
# Only the account that updates the service needs this. Cloud Run's service agent pulls
# the images.
resource "google_artifact_registry_repository_iam_member" "docker_hub_reader" {
  location   = google_artifact_registry_repository.docker_hub.location
  repository = google_artifact_registry_repository.docker_hub.name
  role       = "roles/artifactregistry.reader"
  member     = "serviceAccount:${local.service_accounts["dev-app-deployer"]}"
}
