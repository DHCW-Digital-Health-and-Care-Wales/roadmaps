# This project's own copies of production images, each promoted by digest once its
# provenance verifies, so no project pulls from `dev` (ADR-021 STY-120 amendments).
# Nothing holds a standing grant to write here: an operator's is time-bound, until
# STY-265 (`pre-prod`) and STY-121 (`prod`) add a promotion identity. `pre-prod-infra-apply`
# reads the repository because updating a Cloud Run service or job reads every image in
# its template (`infra/AGENTS.md`); `prod` keeps `readers = []` until STY-121.
module "images" {
  source = "../modules/artifact-registry"

  project_id    = var.project_id
  region        = var.region
  repository_id = "roadmaps"
  description   = "Production images promoted to ${var.environment} by digest, with verified provenance."
  writers       = []
  readers       = var.environment == "pre-prod" ? [local.sa_member["infra-apply"]] : []

  depends_on = [
    google_project_service.this,
    google_service_account.this,
  ]
}
