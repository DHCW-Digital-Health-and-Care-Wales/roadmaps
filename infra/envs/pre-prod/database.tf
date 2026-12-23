# PostgreSQL 18 on a private address, its logins IAM service accounts with no password
# (ADR-015, ADR-017 STY-120 amendments). It starts empty: an operator runs bootstrap.sql,
# which makes the caller roles, and grants each login its one role
# (docs/operations/google-cloud-hosting.md).

#trivy:ignore:AVD-GCP-0024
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

    # Automated backups are off until STY-266, by decision (STY-256 D3, D6). The location
    # holds one taken by hand in the UK too (ADR-015).
    backup_configuration {
      enabled  = false
      location = local.region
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

# The platform operator commands' and the retention purges' accounts, declared before the
# jobs that run as them (STY-260, STY-267) so that one operator session grants all five
# caller roles. Until then they can log in and nothing else.
resource "google_service_account" "operations" {
  for_each = {
    platform = "Runs the platform operator commands"
    purge    = "Runs the retention purges"
  }

  account_id   = "pre-prod-${each.key}"
  display_name = each.value

  depends_on = [terraform_data.org_policies_enforced]
}

resource "google_project_iam_member" "database_login" {
  for_each = local.service_accounts

  project = var.project_id
  role    = "roles/cloudsql.instanceUser"
  member  = "serviceAccount:${each.value}"

  depends_on = [google_service_account.operations, terraform_data.org_policies_enforced]
}

resource "google_sql_user" "service_account" {
  for_each = local.service_accounts

  instance = google_sql_database_instance.roadmaps.name
  type     = "CLOUD_IAM_SERVICE_ACCOUNT"
  name     = trimsuffix(each.value, ".gserviceaccount.com")

  depends_on = [google_service_account.operations]
}

locals {
  # Each login's URL: no password, since the API connects with a token from the metadata
  # server, and no parameter but these two, since it refuses any other (STY-254 S2).
  database_urls = {
    for name, user in google_sql_user.service_account :
    name => "postgresql+psycopg://${urlencode(user.name)}@${google_sql_database_instance.roadmaps.private_ip_address}/${google_sql_database.roadmaps.name}?sslmode=verify-ca&sslrootcert=${local.sql_ca_path}"
  }
}
