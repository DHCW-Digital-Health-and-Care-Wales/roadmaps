# Data Access audit logs for the token's secret, Cloud Build and the buckets
# (STY-119 D13, D17), which the guard alerts read.
resource "google_project_iam_audit_config" "this" {
  for_each = toset([
    "secretmanager.googleapis.com",
    "cloudbuild.googleapis.com",
    "storage.googleapis.com",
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
