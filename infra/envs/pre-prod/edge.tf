# The load balancer in front of both services, and their request logs. It waits for
# service_image, as they do: each backend is a service that must already exist.
module "edge" {
  source = "../../modules/edge"
  count  = var.service_image == null ? 0 : 1

  project_id          = var.project_id
  region              = local.region
  dns_zone            = "roadmaps" # infra/dns/ makes it.
  editor              = { host = var.editor_host, service = module.service["roadmaps"].name }
  public_read         = { host = var.public_host, service = module.service["roadmaps-public"].name }
  rate_limits         = var.rate_limits
  virtual_patches     = var.virtual_patches
  request_log_readers = var.request_log_readers

  temporary_iap_members = var.temporary_iap_members

  depends_on = [terraform_data.org_policies_enforced, google_project_iam_audit_config.iap]
}

# Temporary bridge from stage 4 (STY-291). The operator ensures the IAP service
# agent exists before applying. The project number comes from Google, never a second input.
locals {
  temporary_iap   = var.service_image != null && nonsensitive(var.temporary_iap_members != null)
  invoker_members = [for project in data.google_project.iap : "serviceAccount:service-${project.number}@gcp-sa-iap.iam.gserviceaccount.com"]
}

data "google_project" "iap" {
  count      = local.temporary_iap ? 1 : 0
  project_id = var.project_id
}

resource "google_project_service" "iap" {
  count = local.temporary_iap ? 1 : 0

  project            = var.project_id
  service            = "iap.googleapis.com"
  disable_on_destroy = false

  depends_on = [terraform_data.org_policies_enforced]
}
