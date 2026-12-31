# Reusable security-alerts module with mocked Google provider (STY-312 S2, S6).
mock_provider "google" {}

variables {
  project_id               = "example-project"
  environment              = "pre-prod"
  alert_emails             = { primary = "alerts@example.com", secondary = "backup@example.com" }
  policy_check_trigger_ids = ["trigger-1", "trigger-2"]
}

run "guard_alerts_wire_private_channels_trigger_regex_and_exact_audit_methods" {
  command = plan

  assert {
    condition     = toset(keys(google_monitoring_notification_channel.email)) == toset(["primary", "secondary"])
    error_message = "One notification channel is created per non-sensitive label without putting addresses in resource keys."
  }
  assert {
    condition     = strcontains(local.alerts["policy-check-failed"].filter, "resource.labels.build_trigger_id=~\"^(trigger-1|trigger-2)$\"")
    error_message = "Multiple policy-check trigger IDs join into an anchored alternation regex."
  }
  # Guards against case-sensitive Cloud Logging RE2 mismatch (`SetIAMPolicy` vs `SetIamPolicy`)
  # and Cloud SQL's distinct System Event (`automatedBackup`) and `backups.delete` methods.
  assert {
    condition = (
      strcontains(local.alerts["service-account-iam"].filter, "protoPayload.methodName=\"google.iam.admin.v1.SetIAMPolicy\"")
      && strcontains(local.alerts["cloudsql-backup-and-pitr"].filter, "protoPayload.methodName=\"cloudsql.instances.automatedBackup\"")
      && strcontains(local.alerts["cloudsql-backup-and-pitr"].filter, "protoPayload.metadata.windowStatus=\"STATUS_FAILED\"")
      && strcontains(local.alerts["cloudsql-backup-and-pitr"].filter, "(backupRuns|backups)\\.delete$")
    )
    error_message = "SA IAM uses exact capital-IAM method name and Cloud SQL alert matches automatedBackup failures and both delete methods."
  }
  # In Cloud Logging filter syntax OR binds tighter than AND, so every top-level OR
  # branch that combines conditions must be parenthesised whole.
  assert {
    condition = alltrue([
      for _, alert in local.alerts :
      !strcontains(alert.filter, "\nOR\n")
      || alltrue([
        for branch in split("\nOR\n", trimspace(alert.filter)) :
        startswith(trimspace(branch), "(") && endswith(trimspace(branch), ")")
      ])
    ])
    error_message = "Every multi-branch OR alert filter parenthesises each top-level branch."
  }
}

run "dev_environment_is_refused" {
  command = plan

  variables {
    environment = "dev"
  }

  expect_failures = [var.environment]
}

run "malformed_alert_emails_are_refused" {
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
