# Holds IAP CORS preflights (`allowHttpOptions`) explicitly off at the project level in
# both `pre-prod` and `prod`, overriding any folder or organisation setting above it
# (STY-162 D3, D5; STY-312 S1, S2). Set via `gcloud` because hashicorp/google 8.12.0 drops
# explicit `false` from `google_iap_settings`. Runs after `iap.googleapis.com`, its
# `DATA_WRITE` audit config and `security_alerts` exist so this apply's write logs and alerts.
locals {
  iap_project_settings = jsonencode({
    accessSettings = { corsSettings = { allowHttpOptions = false } }
  })
}

resource "terraform_data" "iap_project_settings" {
  triggers_replace = [var.project_id, local.iap_project_settings]

  provisioner "local-exec" {
    command = "bash \"${path.module}/../scripts/set-iap-project-settings.sh\""
    environment = {
      IAP_SETTINGS = local.iap_project_settings
      PROJECT_ID   = var.project_id
    }
  }

  depends_on = [
    google_project_service.this,
    google_project_iam_audit_config.iap,
    module.security_alerts,
  ]
}
