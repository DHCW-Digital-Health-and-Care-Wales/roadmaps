# Who reaches `dev`: IAP alone invokes it, and IAP admits only the NHS Wales accounts the
# private variables file lists, plus dev-app-deployer for its post-deploy check
# (STY-119 D8, D12, D28). Each grant is authoritative for its role, so a grant made by
# hand is removed on the next apply; policy-check finds one made between applies.

resource "google_cloud_run_v2_service_iam_binding" "invoker" {
  location = var.region
  name     = google_cloud_run_v2_service.dev.name
  role     = "roles/run.invoker"
  members  = [local.iap_service_agent]
}

resource "google_iap_web_cloud_run_service_iam_binding" "accessor" {
  location               = var.region
  cloud_run_service_name = google_cloud_run_v2_service.dev.name
  role                   = "roles/iap.httpsResourceAccessor"
  members                = concat(var.iap_members, ["serviceAccount:${local.service_accounts["dev-app-deployer"]}"])
}

# deploy-dev updates this service's images and nothing else's (STY-119 S3).
resource "google_cloud_run_v2_service_iam_binding" "developer" {
  location = var.region
  name     = google_cloud_run_v2_service.dev.name
  role     = "roles/run.developer"
  members  = ["serviceAccount:${local.service_accounts["dev-app-deployer"]}"]
}
