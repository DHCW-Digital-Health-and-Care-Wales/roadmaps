# The database server's public CA secret, global but replicated to europe-west2 alone
# since Cloud Run reads no regional secret, under Google-managed encryption (STY-121 D4).
# `google-client-secret` and `platform-operator-output` (with their authoritative IAM
# bindings) live in `infra/bootstrap-env/` so `pre-prod-infra-apply` holds zero
# `secretmanager.secrets.setIamPolicy` or `versions.access` on either confidential secret
# (STY-312 S3, D4).

locals {
  cloud_sql_ca_readers = [
    "editor-runtime",
    "public-runtime",
    "migrate",
    "platform",
    "purge",
  ]
}

moved {
  from = google_secret_manager_secret.this["cloud-sql-server-ca"]
  to   = google_secret_manager_secret.cloud_sql_ca
}

moved {
  from = google_secret_manager_secret_iam_binding.readers["cloud-sql-server-ca"]
  to   = google_secret_manager_secret_iam_binding.cloud_sql_ca_readers
}

resource "google_secret_manager_secret" "cloud_sql_ca" {
  secret_id = "cloud-sql-server-ca"

  replication {
    user_managed {
      replicas {
        location = local.region
      }
    }
  }

  depends_on = [terraform_data.org_policies_enforced]
}

resource "google_secret_manager_secret_iam_binding" "cloud_sql_ca_readers" {
  secret_id = google_secret_manager_secret.cloud_sql_ca.id
  role      = "roles/secretmanager.secretAccessor"
  members   = [for name in local.cloud_sql_ca_readers : "serviceAccount:${local.service_accounts[name]}"]
}

# The certificate authority of this one database server, which is public, unlike the
# client secret: an operator adds that one's versions by hand, so its value never enters
# this state (docs/operations/google-cloud-hosting.md). It lasts ten years; before Cloud
# SQL rotates it, this must hold the next one beside it.
resource "google_secret_manager_secret_version" "cloud_sql_ca" {
  secret      = google_secret_manager_secret.cloud_sql_ca.id
  secret_data = google_sql_database_instance.roadmaps.server_ca_cert[0].cert

  lifecycle {
    create_before_destroy = true
  }
}
