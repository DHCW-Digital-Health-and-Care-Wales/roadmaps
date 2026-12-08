# Data Access audit logs, which the guard alerts read: every type for the token's secret,
# Cloud Build, the buckets (STY-119 D13, D17) and Eventarc, whose writes log a trigger's
# change or deletion (DEF-047).
resource "google_project_iam_audit_config" "this" {
  for_each = toset([
    "secretmanager.googleapis.com",
    "cloudbuild.googleapis.com",
    "storage.googleapis.com",
    "eventarc.googleapis.com",
  ])

  project = var.project_id
  service = each.value

  audit_log_config {
    log_type = "ADMIN_READ"
  }
  audit_log_config {
    log_type = "DATA_READ"
  }
  audit_log_config {
    log_type = "DATA_WRITE"
  }
}

# IAP's writes alone, which log a change to its settings for the guard alert
# (STY-162 D3), never its reads, which would log each developer's access by their
# address: the reads' log types are left out by decision.
#trivy:ignore:AVD-GCP-0079
resource "google_project_iam_audit_config" "iap" {
  project = var.project_id
  service = "iap.googleapis.com"

  audit_log_config {
    log_type = "DATA_WRITE"
  }
}
