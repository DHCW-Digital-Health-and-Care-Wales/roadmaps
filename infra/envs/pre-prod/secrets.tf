# The database server's public CA secret version and reader binding. All four secret
# containers (`cloud-sql-server-ca`, `google-client-secret`, `platform-config` and
# `platform-operator-output`) and the confidential secrets' authoritative IAM bindings
# live in `infra/bootstrap-env/` so `pre-prod-infra-apply` needs neither project-level
# `secretmanager.secrets.create` nor any access to `google-client-secret` or
# `platform-operator-output` (STY-312 S3, D4).

locals {
  cloud_sql_ca_secret_id = "projects/${var.project_id}/secrets/cloud-sql-server-ca"
  cloud_sql_ca_readers = [
    "editor-runtime",
    "public-runtime",
    "migrate",
    "platform",
    "purge",
  ]
}

moved {
  from = google_secret_manager_secret_iam_binding.readers["cloud-sql-server-ca"]
  to   = google_secret_manager_secret_iam_binding.cloud_sql_ca_readers
}

resource "google_secret_manager_secret_iam_binding" "cloud_sql_ca_readers" {
  secret_id = local.cloud_sql_ca_secret_id
  role      = "roles/secretmanager.secretAccessor"
  members   = [for name in local.cloud_sql_ca_readers : "serviceAccount:${local.service_accounts[name]}"]

  depends_on = [terraform_data.org_policies_enforced]
}

# The certificate authority of this one database server, which is public, unlike the
# client secret: an operator adds that one's versions by hand, so its value never enters
# this state (docs/operations/google-cloud-hosting.md). It lasts ten years; before Cloud
# SQL rotates it, this must hold the next one beside it.
resource "google_secret_manager_secret_version" "cloud_sql_ca" {
  secret      = local.cloud_sql_ca_secret_id
  secret_data = google_sql_database_instance.roadmaps.server_ca_cert[0].cert

  lifecycle {
    create_before_destroy = true
  }
}
