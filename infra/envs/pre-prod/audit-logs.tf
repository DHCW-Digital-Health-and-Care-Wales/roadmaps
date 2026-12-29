# Data Access audit logs: who read, wrote or administered a secret, who logged in to the
# database or sent it SQL through the Data API, as the runbook's one administrator session
# does, and who started which Cloud Run job. None holds the SQL or a secret's value. They go,
# with those infra/bootstrap-env/ turns on for the buckets and images, to a bucket of their
# own and never to `_Default` (ADR-019, STY-260 D5).

resource "google_project_iam_audit_config" "this" {
  for_each = toset(["cloudsql.googleapis.com", "secretmanager.googleapis.com"])

  project = var.project_id
  service = each.value

  dynamic "audit_log_config" {
    for_each = ["ADMIN_READ", "DATA_READ", "DATA_WRITE"]
    content {
      log_type = audit_log_config.value
    }
  }

  depends_on = [terraform_data.org_policies_enforced]
}

# Starting a job alone, which its entry ties to the execution the job itself logs. Reads
# of Cloud Run's own settings are not logged, by decision (STY-260 D5).
#trivy:ignore:AVD-GCP-0079
resource "google_project_iam_audit_config" "job_starts" {
  project = var.project_id
  service = "run.googleapis.com"

  audit_log_config {
    log_type = "DATA_WRITE"
  }

  depends_on = [terraform_data.org_policies_enforced]
}

# Log IAP settings writes before either grant. Reads would log each person's access
# by address, so leave them out as in dev (STY-162 D3, STY-291).
#trivy:ignore:AVD-GCP-0079
resource "google_project_iam_audit_config" "iap" {
  count = local.temporary_iap ? 1 : 0

  project = var.project_id
  service = google_project_service.iap[0].service

  audit_log_config {
    log_type = "DATA_WRITE"
  }
}

# Unlocked: STY-267 locks this same bucket once it holds everything that must be kept, for
# as long as it must be.
resource "google_logging_project_bucket_config" "audit" {
  project        = var.project_id
  location       = local.region
  bucket_id      = "audit-logs"
  description    = "Data Access audit logs: who used the secrets, the database and the jobs"
  retention_days = 30
  locked         = false

  depends_on = [terraform_data.org_policies_enforced]
}

# Its filter and the exclusion's are written apart, since STY-267 adds to what is kept here
# without taking it out of `_Default`.
resource "google_logging_project_sink" "audit" {
  project     = var.project_id
  name        = "audit-logs"
  destination = "logging.googleapis.com/${google_logging_project_bucket_config.audit.id}"
  filter      = "log_id(\"cloudaudit.googleapis.com/data_access\")"
}

# A project's exclusions apply to its `_Default` sink alone. This one waits for the sink
# above, or a failed apply could leave the logs going nowhere: Google routes none again.
resource "google_logging_project_exclusion" "audit" {
  project     = var.project_id
  name        = "audit-logs"
  description = "In the audit-logs bucket instead"
  filter      = "log_id(\"cloudaudit.googleapis.com/data_access\")"

  depends_on = [google_logging_project_sink.audit]
}

# The whole list of who holds this role on the bucket's one view with no condition, as for
# the request logs (modules/edge/request-logs.tf).
resource "google_logging_log_view_iam_binding" "audit_readers" {
  parent   = "projects/${var.project_id}"
  location = google_logging_project_bucket_config.audit.location
  bucket   = google_logging_project_bucket_config.audit.bucket_id
  name     = "_AllLogs"
  role     = "roles/logging.viewAccessor"
  members  = var.audit_log_readers
}
