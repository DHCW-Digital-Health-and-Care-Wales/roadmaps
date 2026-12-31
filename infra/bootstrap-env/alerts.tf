# Instantiates the reusable security-alerts module for `pre-prod` and `prod` (STY-312 S2;
# extended in STY-268). IAP tamper alerts stay permanently enabled regardless of `iap_backends`.
module "security_alerts" {
  source = "../modules/security-alerts"

  project_id               = var.project_id
  environment              = var.environment
  alert_emails             = var.alert_emails
  policy_check_trigger_ids = [google_cloudbuild_trigger.policy_check_schedule.trigger_id]

  depends_on = [google_project_service.this]
}
