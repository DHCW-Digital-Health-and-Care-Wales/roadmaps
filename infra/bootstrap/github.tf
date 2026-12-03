# The GitHub connection's one stored credential. Its value is added out of band, never
# through Terraform, so it never enters state (STY-119 D14); Secret Manager holds it in
# europe-west2 under Google-managed encryption (STY-119 D16). Cloud Build's service
# agent alone reads it, by a grant on this secret only (STY-119 D17).
resource "google_secret_manager_secret" "github_token" {
  secret_id = "github-token"

  replication {
    user_managed {
      replicas {
        location = var.region
      }
    }
  }

  depends_on = [google_project_service.this]
}

resource "google_secret_manager_secret_iam_member" "cloud_build_reads_token" {
  secret_id = google_secret_manager_secret.github_token.id
  role      = "roles/secretmanager.secretAccessor"
  member    = local.cloud_build_agent
}

resource "google_secret_manager_secret_iam_member" "cloud_build_refreshes_token" {
  count = var.secret_version_adder ? 1 : 0

  secret_id = google_secret_manager_secret.github_token.id
  role      = "roles/secretmanager.secretVersionAdder"
  member    = local.cloud_build_agent
}

# Cloud Build repositories 2nd gen in europe-west2 (1st gen rejected, ADR-021 STY-119
# amendments), through the Google Cloud Build GitHub App installed on this repository
# alone.
resource "google_cloudbuildv2_connection" "github" {
  count = local.connected ? 1 : 0

  name     = "github"
  location = var.region

  github_config {
    app_installation_id = var.github_app_installation_id
    authorizer_credential {
      oauth_token_secret_version = "${google_secret_manager_secret.github_token.id}/versions/latest"
    }
  }

  depends_on = [google_secret_manager_secret_iam_member.cloud_build_reads_token]
}

resource "google_cloudbuildv2_repository" "roadmaps" {
  count = local.connected ? 1 : 0

  name              = local.github_repository
  location          = var.region
  parent_connection = google_cloudbuildv2_connection.github[0].name
  remote_uri        = "https://github.com/${local.github_owner}/${local.github_repository}.git"
}

# Applies infra/envs/dev/ on each push to main, as dev-infra-apply (STY-119 D5, D21).
# Bootstrap owns it, so the identity it runs as cannot change what it runs as.
resource "google_cloudbuild_trigger" "infra_apply" {
  count = local.connected ? 1 : 0

  name            = "infra-apply"
  location        = var.region
  description     = "Applies the dev stack from main."
  service_account = google_service_account.this[local.pipeline.triggers.infra-apply.service_account].id
  filename        = local.pipeline.triggers.infra-apply.config

  repository_event_config {
    repository = google_cloudbuildv2_repository.roadmaps[0].id
    push {
      branch = "^main$"
    }
  }

  substitutions = {
    _STATE_BUCKET  = google_storage_bucket.this["dev-state"].name
    _CONFIG_BUCKET = google_storage_bucket.this["config"].name
  }

  depends_on = [
    google_project_iam_member.service_account,
    google_service_account_iam_member.this,
  ]
}
