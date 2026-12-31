# What the commands read (ADR-019). Both secret containers (`platform-config` and
# `platform-operator-output`), `platform-operator-output`'s authoritative IAM bindings
# and `roadmapsPlatformOutputReader` live in `infra/bootstrap-env/` (STY-312 S3) so
# `<env>-infra-apply` needs neither `secretmanager.secrets.create` nor any access to
# `platform-operator-output`.

locals {
  platform_config_secret_id = "projects/${var.project_id}/secrets/platform-config"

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

# A changed value makes a new version, which every job then names, before the old one goes.
resource "google_secret_manager_secret_version" "config" {
  secret      = local.platform_config_secret_id
  secret_data = jsonencode(local.config)

  lifecycle {
    create_before_destroy = true
  }
}

resource "google_secret_manager_secret_iam_binding" "config_reader" {
  secret_id = local.platform_config_secret_id
  role      = "roles/secretmanager.secretAccessor"
  members   = [local.platform]
}
