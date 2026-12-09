# Who reaches each `dev` service: IAP alone invokes it, and IAP admits only the NHS Wales
# accounts the private variables file lists, plus dev-app-deployer for its post-deploy
# check (STY-119 D8, D12, D28). Each service takes the same grants, which policy-check
# expects of each it declares (STY-159). Each grant is authoritative for its role, so a
# grant made by hand is removed on the next apply; policy-check finds one made between
# applies.

resource "google_cloud_run_v2_service_iam_binding" "invoker" {
  for_each = google_cloud_run_v2_service.dev

  location = var.region
  name     = each.value.name
  role     = "roles/run.invoker"
  members  = [local.iap_service_agent]
}

resource "google_iap_web_cloud_run_service_iam_binding" "accessor" {
  for_each = google_cloud_run_v2_service.dev

  location               = var.region
  cloud_run_service_name = each.value.name
  role                   = "roles/iap.httpsResourceAccessor"
  members                = concat(var.iap_members, ["serviceAccount:${local.service_accounts["dev-app-deployer"]}"])
}

# deploy-dev updates these services' images and nothing else's (STY-119 S3).
resource "google_cloud_run_v2_service_iam_binding" "developer" {
  for_each = google_cloud_run_v2_service.dev

  location = var.region
  name     = each.value.name
  role     = "roles/run.developer"
  members  = ["serviceAccount:${local.service_accounts["dev-app-deployer"]}"]
}

# The editor's grants, made before STY-159, keep their state.
moved {
  from = google_cloud_run_v2_service_iam_binding.invoker
  to   = google_cloud_run_v2_service_iam_binding.invoker["editor"]
}
moved {
  from = google_iap_web_cloud_run_service_iam_binding.accessor
  to   = google_iap_web_cloud_run_service_iam_binding.accessor["editor"]
}
moved {
  from = google_cloud_run_v2_service_iam_binding.developer
  to   = google_cloud_run_v2_service_iam_binding.developer["editor"]
}
