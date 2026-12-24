# What the commands read and where they leave their output (ADR-019). Each binding below is
# the whole list of who holds that role on that secret with no condition: the next apply
# removes any other. It leaves alone another role, a grant inherited from above, and a
# condition such as an operator's time limit, which the runbook has them look for.

locals {
  # The file's exact keys (apps/api/src/roadmaps_api/platform/config.py), none confidential.
  config = {
    database_url      = var.database_url
    editor_origin     = "https://${var.editor_host}"
    google_allowed_hd = var.google_allowed_hd
    # The one form a command admits, with the project's ID.
    operator_output_secret = "projects/${var.project_id}/secrets/${google_secret_manager_secret.this["platform-operator-output"].secret_id}"
  }

  platform = "serviceAccount:${var.service_account}"
}

# Global but replicated to one region, since Cloud Run mounts no regional secret. The output
# has no `version_destroy_ttl`, which would delay the destroying of a version once it is read.
resource "google_secret_manager_secret" "this" {
  for_each = toset(["platform-config", "platform-operator-output"])

  project   = var.project_id
  secret_id = each.key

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
  secret      = google_secret_manager_secret.this["platform-config"].id
  secret_data = jsonencode(local.config)

  lifecycle {
    create_before_destroy = true
  }
}

resource "google_secret_manager_secret_iam_binding" "config_reader" {
  secret_id = google_secret_manager_secret.this["platform-config"].id
  role      = "roles/secretmanager.secretAccessor"
  members   = [local.platform]
}

# The commands add an output and can never read one.
resource "google_secret_manager_secret_iam_binding" "output_writer" {
  secret_id = google_secret_manager_secret.this["platform-operator-output"].id
  role      = "roles/secretmanager.secretVersionAdder"
  members   = [local.platform]
}

# What an operator needs to collect an output, granted with a time limit alone. It cannot
# add a version, so no operator can forge an output.
resource "google_project_iam_custom_role" "output_reader" {
  project     = var.project_id
  role_id     = "roadmapsPlatformOutputReader"
  title       = "Roadmaps platform output reader"
  description = "Lists, reads and destroys the platform operator commands' outputs"
  permissions = [
    "secretmanager.versions.access",
    "secretmanager.versions.destroy",
    "secretmanager.versions.get",
    "secretmanager.versions.list",
  ]
}

# Nobody holds a standing right to read an output.
resource "google_secret_manager_secret_iam_binding" "no_output_readers" {
  for_each = {
    output_reader   = google_project_iam_custom_role.output_reader.id
    accessor        = "roles/secretmanager.secretAccessor"
    version_manager = "roles/secretmanager.secretVersionManager"
  }

  secret_id = google_secret_manager_secret.this["platform-operator-output"].id
  role      = each.value
  members   = []
}
