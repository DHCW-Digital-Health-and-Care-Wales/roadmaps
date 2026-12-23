# The two secrets, each global but replicated to europe-west2 alone, since Cloud Run reads
# no regional secret, under Google-managed encryption (STY-121 D4). Each names everyone who
# reads it: a reader added by hand is removed on the next apply.

locals {
  secret_readers = {
    cloud-sql-server-ca  = ["editor-runtime", "public-runtime", "migrate"]
    google-client-secret = ["editor-runtime"]
  }
}

resource "google_secret_manager_secret" "this" {
  for_each = local.secret_readers

  secret_id = each.key

  replication {
    user_managed {
      replicas {
        location = local.region
      }
    }
  }

  depends_on = [terraform_data.org_policies_enforced]
}

resource "google_secret_manager_secret_iam_binding" "readers" {
  for_each = local.secret_readers

  secret_id = google_secret_manager_secret.this[each.key].id
  role      = "roles/secretmanager.secretAccessor"
  members   = [for name in each.value : "serviceAccount:${local.service_accounts[name]}"]
}

# The certificate authority of this one database server, which is public, unlike the
# client secret: an operator adds that one's versions by hand, so its value never enters
# this state (docs/operations/google-cloud-hosting.md). It lasts ten years; before Cloud
# SQL rotates it, this must hold the next one beside it.
resource "google_secret_manager_secret_version" "cloud_sql_ca" {
  secret      = google_secret_manager_secret.this["cloud-sql-server-ca"].id
  secret_data = google_sql_database_instance.roadmaps.server_ca_cert[0].cert

  lifecycle {
    create_before_destroy = true
  }
}

# Who read, wrote or administered a secret.
resource "google_project_iam_audit_config" "secret_manager" {
  project = var.project_id
  service = "secretmanager.googleapis.com"

  dynamic "audit_log_config" {
    for_each = ["ADMIN_READ", "DATA_READ", "DATA_WRITE"]
    content {
      log_type = audit_log_config.value
    }
  }

  depends_on = [terraform_data.org_policies_enforced]
}
