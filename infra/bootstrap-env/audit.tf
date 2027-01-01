# Data Access audit logs: who reads and writes state/config buckets, pushes images,
# administers or reads secrets, logs in to or queries Cloud SQL, starts Cloud Run jobs,
# and writes IAP settings. None holds SQL or secret values; all route to the dedicated
# audit-logs bucket (STY-267 D8, STY-312 D2).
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

# Logs RunJob Data Access writes (principalEmail, authorizationInfo, status, caller IP,
# user agent and refused 403s), paired in audit-logs with system_event /Jobs.RunJob
# (execution_name + creator) for exact execution_id attribution (ADR-019 STY-261
# amendments, STY-260 D5, STY-261 D14). Reads of Cloud Run's own settings are not logged.
#trivy:ignore:AVD-GCP-0079
resource "google_project_iam_audit_config" "job_starts" {
  project = var.project_id
  service = "run.googleapis.com"

  audit_log_config {
    log_type = "DATA_WRITE"
  }

  depends_on = [google_project_service.this]
}

# Permanently logs IAP settings writes (such as UpdateIapSettings) in both pre-prod and
# prod regardless of `iap_backends`, so turning IAP off never disables the log that
# catches tampering (STY-312 S2, D2). Reads stay off: they would log each person's access
# by address (STY-162 D3, STY-291).
#trivy:ignore:AVD-GCP-0079
resource "google_project_iam_audit_config" "iap" {
  project = var.project_id
  service = "iap.googleapis.com"

  audit_log_config {
    log_type = "DATA_WRITE"
  }

  depends_on = [google_project_service.this]
}
