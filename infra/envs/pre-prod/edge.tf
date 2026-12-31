# The load balancer in front of both services. Request logs, `iap.googleapis.com` and
# IAP's `DATA_WRITE` audit configuration live permanently in `infra/bootstrap-env/`
# (STY-267 D8, STY-312 S2, D2). It waits for service_image, as they do: each backend is
# a service that must already exist.
module "edge" {
  source = "../../modules/edge"
  count  = var.service_image == null ? 0 : 1

  project_id      = var.project_id
  region          = local.region
  dns_zone        = "roadmaps" # infra/dns/ makes it.
  editor          = { host = var.editor_host, service = module.service["roadmaps"].name }
  public_read     = { host = var.public_host, service = module.service["roadmaps-public"].name }
  rate_limits     = var.rate_limits
  virtual_patches = var.virtual_patches

  temporary_iap_members = var.temporary_iap_members

  depends_on = [terraform_data.org_policies_enforced]
}

# Temporary bridge from stage 4 (STY-291). `infra/bootstrap-env/` permanently enables
# `iap.googleapis.com` and logs `DATA_WRITE` (STY-312 D2); the operator ensures the IAP
# service agent exists before applying. The project number comes from Google, never a
# second input.
locals {
  temporary_iap   = var.service_image != null && nonsensitive(var.temporary_iap_members != null)
  invoker_members = [for project in data.google_project.iap : "serviceAccount:service-${project.number}@gcp-sa-iap.iam.gserviceaccount.com"]
}

data "google_project" "iap" {
  count      = local.temporary_iap ? 1 : 0
  project_id = var.project_id
}
