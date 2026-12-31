# The APIs this stack, the environment's foundation (STY-256), its edge (STY-257) and its
# guard rails (STY-312) need, never disabled on destroy. `iap.googleapis.com` stays
# permanently enabled regardless of `iap_backends` so IAP audit logging and tamper alerts
# remain live even when IAP is retired (STY-312 D2). infra/dns/ declares Cloud DNS's.
resource "google_project_service" "this" {
  for_each = toset([
    "artifactregistry.googleapis.com",
    "certificatemanager.googleapis.com",
    "cloudbuild.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "cloudscheduler.googleapis.com",
    "compute.googleapis.com",
    "iam.googleapis.com",
    "iap.googleapis.com",
    "logging.googleapis.com",
    "monitoring.googleapis.com",
    "orgpolicy.googleapis.com",
    "pubsub.googleapis.com",
    "run.googleapis.com",
    "secretmanager.googleapis.com",
    "servicenetworking.googleapis.com",
    "serviceusage.googleapis.com",
    "sqladmin.googleapis.com",
    "storage.googleapis.com",
  ])

  service            = each.value
  disable_on_destroy = false
}
