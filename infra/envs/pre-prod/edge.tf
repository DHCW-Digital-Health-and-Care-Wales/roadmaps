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

  depends_on = [terraform_data.org_policies_enforced]
}
