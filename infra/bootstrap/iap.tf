# IAP answers no browser's CORS preflight (OPTIONS) unauthenticated, at the project, which
# overrides any folder or organisation above it (STY-162 D2, D3). Only an operator's
# apply sets it: dev-infra-apply holds no right to change IAP's settings at any level,
# and policy-check fails unless the project holds it explicitly off and every level
# below holds it off or leaves it unset. A change to IAP's settings anywhere in `dev`
# alerts (alerts.tf), from the Data Access log audit.tf turns on first.
resource "google_iap_settings" "project" {
  name = "projects/${var.project_number}"

  access_settings {
    cors_settings {
      allow_http_options = false
    }
  }

  depends_on = [google_project_service.this, google_project_iam_audit_config.iap]
}
