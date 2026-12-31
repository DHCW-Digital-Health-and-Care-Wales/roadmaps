# What the commands read (ADR-019). `platform-operator-output`, its writer/clean-up/
# no-standing-reader IAM bindings and `roadmapsPlatformOutputReader` live in
# `infra/bootstrap-env/` (STY-312 S3) so `<env>-infra-apply` holds zero
# `secretmanager.secrets.setIamPolicy` or `versions.access` on `platform-operator-output`.

locals {
  # The file's exact keys (apps/api/src/roadmaps_api/platform/config.py), none confidential.
  config = {
    database_url      = var.database_url
    editor_origin     = "https://${var.editor_host}"
    google_allowed_hd = var.google_allowed_hd
    # The one form a command admits, with the project's ID (owned by infra/bootstrap-env/).
    operator_output_secret = "projects/${var.project_id}/secrets/platform-operator-output"
  }

  platform = "serviceAccount:${var.service_account}"
}

moved {
  from = google_secret_manager_secret.this["platform-config"]
  to   = google_secret_manager_secret.platform_config
}

# Global but replicated to one region, since Cloud Run mounts no regional secret.
resource "google_secret_manager_secret" "platform_config" {
  project   = var.project_id
  secret_id = "platform-config"

  replication {
    user_managed {
      replicas {
        location = var.region
      }
    }
  }
}

# A changed value makes a new version, which every job then names, before the old one goes.
resource "google_secret_manager_secret_version" "config" {
  secret      = google_secret_manager_secret.platform_config.id
  secret_data = jsonencode(local.config)

  lifecycle {
    create_before_destroy = true
  }
}

resource "google_secret_manager_secret_iam_binding" "config_reader" {
  secret_id = google_secret_manager_secret.platform_config.id
  role      = "roles/secretmanager.secretAccessor"
  members   = [local.platform]
}
