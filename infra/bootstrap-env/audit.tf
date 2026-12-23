# Data Access audit logs of who reads and writes the buckets' state and variables, and of
# every image pushed to the repository.
resource "google_project_iam_audit_config" "this" {
  for_each = toset(["storage.googleapis.com", "artifactregistry.googleapis.com"])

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
