# Reusable security-alerts module with mocked Google provider (STY-312 S2, S6).
mock_provider "google" {}

variables {
  project_id               = "example-project"
  environment              = "pre-prod"
  alert_emails             = { primary = "alerts@example.com", secondary = "backup@example.com" }
  policy_check_trigger_ids = ["trigger-123"]
}

run "all_split_guard_alerts_and_private_channels_are_planned" {
  command = plan

  assert {
    condition     = toset(keys(google_monitoring_notification_channel.email)) == toset(["primary", "secondary"])
    error_message = "One notification channel is created per non-sensitive label without putting addresses in resource keys."
  }
  assert {
    condition = toset(keys(google_monitoring_alert_policy.guard)) == toset([
      "project-iam",
      "service-account-iam",
      "pubsub-topic-iam",
      "custom-roles",
      "service-account-key",
      "dns-changes",
      "cloudbuild-triggers",
      "policy-check-failed",
      "iap-tampering",
      "cloudsql-backup-and-pitr",
      "cloudsql-recovery-and-exfiltration",
    ])
    error_message = "All 11 split guard alert policies are declared (STY-312 S2)."
  }
  assert {
    condition = (
      strcontains(local.alerts["project-iam"].filter, "cloudresourcemanager.googleapis.com")
      && strcontains(local.alerts["project-iam"].filter, "SetIamPolicy")
      && strcontains(local.alerts["service-account-iam"].filter, "iam.googleapis.com")
      && strcontains(local.alerts["service-account-iam"].filter, "SetIamPolicy")
      && strcontains(local.alerts["pubsub-topic-iam"].filter, "pubsub.googleapis.com")
      && strcontains(local.alerts["pubsub-topic-iam"].filter, "SetIamPolicy")
      && strcontains(local.alerts["custom-roles"].filter, "UpdateRole")
      && strcontains(local.alerts["service-account-key"].filter, "CreateServiceAccountKey|UploadServiceAccountKey")
    )
    error_message = "IAM alerts cover project IAM, SA IAM, Pub/Sub topic IAM, custom roles and SA keys."
  }
  assert {
    condition = (
      strcontains(local.alerts["dns-changes"].filter, "dns.googleapis.com")
      && strcontains(local.alerts["cloudbuild-triggers"].filter, "UpdateBuildTrigger")
      && strcontains(local.alerts["cloudbuild-triggers"].filter, "DeleteBuildTrigger")
      && strcontains(local.alerts["policy-check-failed"].filter, "trigger-123")
    )
    error_message = "DNS, Cloud Build trigger edits/deletions and failed policy-check runs alert."
  }
  assert {
    condition = (
      strcontains(local.alerts["iap-tampering"].filter, "UpdateIapSettings")
      && strcontains(local.alerts["iap-tampering"].filter, "SetIamPolicy")
      && strcontains(local.alerts["iap-tampering"].filter, "backendServices")
      && strcontains(local.alerts["iap-tampering"].filter, "DisableService")
      && strcontains(local.alerts["iap-tampering"].filter, "iap\\.googleapis\\.com")
    )
    error_message = "IAP tamper alert covers UpdateIapSettings, backend updates, IAP SetIamPolicy and DisableService."
  }
  assert {
    condition = (
      strcontains(local.alerts["cloudsql-backup-and-pitr"].filter, "backupRuns")
      && strcontains(local.alerts["cloudsql-backup-and-pitr"].filter, "status.code!=0")
      && strcontains(local.alerts["cloudsql-backup-and-pitr"].filter, "cloudsql.backupRuns.delete")
      && strcontains(local.alerts["cloudsql-backup-and-pitr"].filter, "pointInTimeRecoveryEnabled=false")
      && strcontains(local.alerts["cloudsql-recovery-and-exfiltration"].filter, "restoreBackup")
      && strcontains(local.alerts["cloudsql-recovery-and-exfiltration"].filter, "clone")
      && strcontains(local.alerts["cloudsql-recovery-and-exfiltration"].filter, "export")
      && strcontains(local.alerts["cloudsql-recovery-and-exfiltration"].filter, "create")
    )
    error_message = "Cloud SQL alerts cover failed backups, deleted backups, PITR disabled, restoreBackup, clone, export and instance creation."
  }
  assert {
    condition = alltrue([
      for _, p in google_monitoring_alert_policy.guard :
      startswith(p.display_name, "pre-prod: ")
      && p.alert_strategy[0].auto_close == "1800s"
      && p.alert_strategy[0].notification_rate_limit[0].period == "300s"
    ])
    error_message = "Every alert policy prefixes its environment and is rate-limited and auto-closing."
  }
}

run "prod_environment_is_supported" {
  command = plan

  variables {
    environment = "prod"
  }

  assert {
    condition     = alltrue([for _, p in google_monitoring_alert_policy.guard : startswith(p.display_name, "prod: ")])
    error_message = "prod prefixes every alert policy with prod."
  }
}

run "dev_environment_is_refused" {
  command = plan

  variables {
    environment = "dev"
  }

  expect_failures = [var.environment]
}

run "empty_or_malformed_alert_emails_are_refused" {
  command = plan

  variables {
    alert_emails = { primary = "not-an-email" }
  }

  expect_failures = [var.alert_emails]
}

run "empty_trigger_ids_are_refused" {
  command = plan

  variables {
    policy_check_trigger_ids = []
  }

  expect_failures = [var.policy_check_trigger_ids]
}
