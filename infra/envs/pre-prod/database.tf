# PostgreSQL 18 on a private address, its logins IAM service accounts with no password
# (ADR-015, ADR-017 STY-120 amendments). It starts empty: an operator runs bootstrap.sql,
# which makes the caller roles, and grants each login its one role
# (docs/operations/google-cloud-hosting.md).

resource "google_sql_database_instance" "roadmaps" {
  name             = "roadmaps"
  region           = local.region
  database_version = "POSTGRES_18"

  settings {
    # Said outright: PostgreSQL 16 and later default to ENTERPRISE_PLUS, which has no such
    # tier. A dedicated core, since a shared one can miss the API's 2 s connect deadline.
    edition           = "ENTERPRISE"
    tier              = "db-custom-1-3840"
    availability_type = "ZONAL"

    # An operator turns it on for bootstrap.sql alone, by hand, and off again.
    data_api_access             = "DISALLOW_DATA_API"
    deletion_protection_enabled = true

    ip_configuration {
      ipv4_enabled       = false
      private_network    = google_compute_network.this.id
      allocated_ip_range = google_compute_global_address.cloud_sql.name
      ssl_mode           = "ENCRYPTED_ONLY"
      server_ca_mode     = "GOOGLE_MANAGED_INTERNAL_CA"
    }

    # 7 daily automated UK backups and 7-day PITR with Google-managed encryption (zero CMEK;
    # ADR-015, STY-266 D4). Cloud SQL ENTERPRISE caps transaction_log_retention_days at 7,
    # and enabling PITR restarts the instance once.
    backup_configuration {
      enabled                        = true
      location                       = local.region
      point_in_time_recovery_enabled = true
      transaction_log_retention_days = 7

      backup_retention_settings {
        retained_backups = 7
        retention_unit   = "COUNT"
      }
    }

    database_flags {
      name  = "cloudsql.iam_authentication"
      value = "on"
    }
    # Who logged in and for how long, and what held the database up. Written out, since
    # Trivy reads no flag from a dynamic block.
    database_flags {
      name  = "log_connections"
      value = "on"
    }
    database_flags {
      name  = "log_disconnections"
      value = "on"
    }
    database_flags {
      name  = "log_lock_waits"
      value = "on"
    }
    database_flags {
      name  = "log_checkpoints"
      value = "on"
    }
    database_flags {
      name  = "log_temp_files"
      value = "0"
    }
    # An error without its detail, which can quote a row's values (ADR-018).
    database_flags {
      name  = "log_error_verbosity"
      value = "terse"
    }
  }

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [google_service_networking_connection.cloud_sql]
}

resource "google_sql_database" "roadmaps" {
  name     = "roadmaps"
  instance = google_sql_database_instance.roadmaps.name

  lifecycle {
    prevent_destroy = true
  }
}

# All five database login accounts (`editor-runtime`, `public-runtime`, `migrate`,
# `platform`, `purge`) are created in `infra/bootstrap-env/` (STY-255, STY-312 S3).
resource "google_project_iam_member" "database_login" {
  for_each = local.service_accounts

  project = var.project_id
  role    = "roles/cloudsql.instanceUser"
  member  = "serviceAccount:${each.value}"

  depends_on = [terraform_data.org_policies_enforced]
}

resource "google_sql_user" "service_account" {
  for_each = local.service_accounts

  instance = google_sql_database_instance.roadmaps.name
  type     = "CLOUD_IAM_SERVICE_ACCOUNT"
  name     = trimsuffix(each.value, ".gserviceaccount.com")
}

locals {
  # Each login's URL: no password, since the API connects with a token from the metadata
  # server, and no parameter but these two, since it refuses any other (STY-254 S2).
  database_urls = {
    for name, user in google_sql_user.service_account :
    name => "postgresql+psycopg://${urlencode(user.name)}@${google_sql_database_instance.roadmaps.private_ip_address}/${google_sql_database.roadmaps.name}?sslmode=verify-ca&sslrootcert=${local.sql_ca_path}"
  }
}
