# Data Access audit logs: who reads and writes state/config buckets, pushes images,
# administers or reads secrets, logs in to or queries Cloud SQL, and starts Cloud Run jobs.
# None holds SQL or secret values; all route to the dedicated audit-logs bucket (STY-267 D8).
resource "google_project_iam_audit_config" "this" {
  for_each = toset([
    "artifactregistry.googleapis.com",
    "cloudsql.googleapis.com",
    "secretmanager.googleapis.com",
    "storage.googleapis.com",
  ])

  project = var.project_id
  service = each.value

  dynamic "audit_log_config" {
    for_each = ["ADMIN_READ", "DATA_READ", "DATA_WRITE"]
    content {
      log_type = audit_log_config.value
    }
  }

  depends_on = [google_project_service.this]
}

# Starting a Cloud Run job alone, which ties the invoking principal to the execution_id
# the job itself logs. Reads of Cloud Run's own settings are not logged, by decision
# (ADR-019, STY-260 D5).
#trivy:ignore:AVD-GCP-0079
resource "google_project_iam_audit_config" "job_starts" {
  project = var.project_id
  service = "run.googleapis.com"

  audit_log_config {
    log_type = "DATA_WRITE"
  }

  depends_on = [google_project_service.this]
}
