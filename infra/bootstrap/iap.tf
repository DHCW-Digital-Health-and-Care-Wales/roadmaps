# IAP answers no browser's CORS preflight (OPTIONS) unauthenticated, at the project, which
# overrides any folder or organisation above it (STY-162 D3, D5). Only an operator's
# apply sets it: dev-infra-apply holds no right to change IAP's settings at any level,
# and policy-check fails unless the project holds it explicitly off and every level
# below holds it off or leaves it unset. A change to IAP's settings anywhere in `dev`
# alerts (alerts.tf), from the Data Access log audit.tf turns on, both made first so
# this apply's own write alerts too.
#
# Set with gcloud, not google_iap_settings: the pinned provider drops a `false` from its
# request, so that resource would never write it (STY-162 D5). gcloud's update carries
# no field mask, so this is the project's whole IAP settings. Terraform cannot read them
# back: it sets them again only when they or the project change here, or when an
# operator replaces this resource (docs/operations/google-cloud-hosting.md, _Guard
# alerts and `policy-check`_).
locals {
  iap_project_settings = jsonencode({
    accessSettings = { corsSettings = { allowHttpOptions = false } }
  })
}

resource "terraform_data" "iap_project_settings" {
  triggers_replace = [var.project_id, local.iap_project_settings]

  provisioner "local-exec" {
    interpreter = ["bash", "-c"]
    command     = <<-EOT
      set -euo pipefail
      settings="$(mktemp)"
      trap 'rm -f "$settings"' EXIT
      printf '%s' "$IAP_SETTINGS" > "$settings"
      gcloud iap settings set "$settings" --project="$PROJECT_ID" --quiet
    EOT
    environment = {
      IAP_SETTINGS = local.iap_project_settings
      PROJECT_ID   = var.project_id
    }
  }

  depends_on = [
    google_project_service.this,
    google_project_iam_audit_config.iap,
    google_monitoring_alert_policy.guard,
  ]
}
