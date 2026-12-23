# Data Access audit logs of who read, wrote or administered a secret, and of who logged in
# to the database or sent it SQL through the Data API, as the runbook's one administrator
# session does. Neither holds the SQL or a secret's value.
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
