# Reusable non-dev security guard alerts (STY-312 S2; extended by STY-268).
# Split log-matched alert policies route to private notification channels with zero
# addresses in committed files. IAP tamper alerts remain permanently enabled regardless
# of `iap_backends` so turning IAP off never disables the alerts that catch tampering.

resource "google_monitoring_notification_channel" "email" {
  for_each = nonsensitive(toset(keys(var.alert_emails)))

  project      = var.project_id
  display_name = "${var.environment} security alerts (${each.key})"
  type         = "email"

  labels = {
    email_address = var.alert_emails[each.key]
  }
}

locals {
  notification_channels = [
    for key in sort(keys(google_monitoring_notification_channel.email)) :
    google_monitoring_notification_channel.email[key].id
  ]

  policy_check_trigger_ids_regex = join("|", var.policy_check_trigger_ids)

  # Top-level OR branches parenthesise every compound AND expression because Cloud Logging
  # binds OR tighter than AND.
  alerts = {
    project-iam = {
      name   = "${var.environment}: project IAM changed"
      filter = <<-EOT
        protoPayload.serviceName="cloudresourcemanager.googleapis.com"
        AND protoPayload.methodName=~"SetIamPolicy$"
      EOT
    }
    # Google's IAM audit-log method uses capital `IAM` (`google.iam.admin.v1.SetIAMPolicy`);
    # Cloud Logging RE2 matches are case-sensitive.
    service-account-iam = {
      name   = "${var.environment}: service account IAM changed"
      filter = <<-EOT
        protoPayload.serviceName="iam.googleapis.com"
        AND protoPayload.methodName="google.iam.admin.v1.SetIAMPolicy"
      EOT
    }
    pubsub-topic-iam = {
      name   = "${var.environment}: Pub/Sub topic IAM changed"
      filter = <<-EOT
        protoPayload.serviceName="pubsub.googleapis.com"
        AND protoPayload.methodName=~"SetIamPolicy$"
      EOT
    }
    custom-roles = {
      name   = "${var.environment}: custom IAM role changed"
      filter = <<-EOT
        protoPayload.serviceName="iam.googleapis.com"
        AND protoPayload.methodName=~"(CreateRole|UpdateRole|DeleteRole|UndeleteRole)$"
      EOT
    }
    service-account-key = {
      name   = "${var.environment}: service account key created or uploaded"
      filter = <<-EOT
        protoPayload.serviceName="iam.googleapis.com"
        AND protoPayload.methodName=~"google\.iam\.admin\.v1\.(CreateServiceAccountKey|UploadServiceAccountKey)$"
      EOT
    }
    dns-changes = {
      name   = "${var.environment}: Cloud DNS zone or record set changed"
      filter = <<-EOT
        protoPayload.serviceName="dns.googleapis.com"
        AND protoPayload.methodName=~"dns\.(managedZones\.(create|update|patch|delete)|changes\.create|resourceRecordSets\.(create|patch|delete))$"
      EOT
    }
    cloudbuild-triggers = {
      name   = "${var.environment}: Cloud Build trigger or policy-check schedule changed"
      filter = <<-EOT
        (protoPayload.serviceName="cloudbuild.googleapis.com"
          AND protoPayload.methodName=~"(CreateBuildTrigger|UpdateBuildTrigger|DeleteBuildTrigger|CancelBuild)$")
        OR
        (protoPayload.serviceName="cloudscheduler.googleapis.com"
          AND protoPayload.methodName=~"(PauseJob|DeleteJob|UpdateJob)$"
          AND protoPayload.resourceName=~"/jobs/policy-check$")
      EOT
    }
    policy-check-failed = {
      name   = "${var.environment}: policy-check did not pass"
      filter = <<-EOT
        resource.type="build"
        AND resource.labels.build_trigger_id=~"^(${local.policy_check_trigger_ids_regex})$"
        AND textPayload=~"^(ERROR|INTERNAL_ERROR|TIMEOUT|CANCELLED|EXPIRED)"
      EOT
    }
    # Permanently enabled regardless of `iap_backends`: catches IAP settings changes,
    # IAP backend IAM changes, Compute backend-service updates (including iap.enabled
    # toggles) and attempts to disable iap.googleapis.com.
    iap-tampering = {
      name   = "${var.environment}: IAP settings, backend policy or API changed"
      filter = <<-EOT
        (protoPayload.serviceName="iap.googleapis.com"
          AND protoPayload.methodName=~"(UpdateIapSettings|SetIamPolicy)$")
        OR
        (protoPayload.serviceName="compute.googleapis.com"
          AND protoPayload.methodName=~"backendServices\.(patch|update)$")
        OR
        (protoPayload.serviceName="serviceusage.googleapis.com"
          AND protoPayload.methodName=~"DisableService$"
          AND (protoPayload.resourceName=~"services/iap\.googleapis\.com$"
            OR protoPayload.request.name=~"services/iap\.googleapis\.com$"))
      EOT
    }
    # Covers automated backup failures (System Event `cloudsql.instances.automatedBackup`
    # with any `windowStatus` other than `STATUS_SUCCEEDED`, using Cloud Logging's
    # `NOT field="value"` idiom so a missing field also alerts, or any non-zero status),
    # failed on-demand backups, backup deletions (`backupRuns.delete` and `backups.delete`),
    # and PITR/backup disable.
    cloudsql-backup-and-pitr = {
      name   = "${var.environment}: Cloud SQL backup failed, deleted or PITR disabled"
      filter = <<-EOT
        (protoPayload.serviceName="cloudsql.googleapis.com"
          AND protoPayload.methodName="cloudsql.instances.automatedBackup"
          AND (NOT protoPayload.metadata.windowStatus="STATUS_SUCCEEDED"
            OR protoPayload.status.code!=0))
        OR
        (protoPayload.serviceName="cloudsql.googleapis.com"
          AND protoPayload.methodName=~"backupRuns\.(create|insert)$"
          AND protoPayload.status.code!=0)
        OR
        (protoPayload.serviceName="cloudsql.googleapis.com"
          AND protoPayload.methodName=~"^cloudsql\.(backupRuns|backups)\.delete$")
        OR
        (protoPayload.serviceName="cloudsql.googleapis.com"
          AND protoPayload.methodName="cloudsql.instances.update"
          AND (protoPayload.request.body.settings.backupConfiguration.pointInTimeRecoveryEnabled=false
            OR protoPayload.request.settings.backupConfiguration.pointInTimeRecoveryEnabled=false
            OR protoPayload.request.body.settings.backupConfiguration.enabled=false
            OR protoPayload.request.settings.backupConfiguration.enabled=false))
      EOT
    }
    cloudsql-recovery-and-exfiltration = {
      name   = "${var.environment}: Cloud SQL restore, clone, export, create or delete"
      filter = <<-EOT
        protoPayload.serviceName="cloudsql.googleapis.com"
        AND protoPayload.methodName=~"^cloudsql\.instances\.(restoreBackup|clone|export|create|delete)$"
      EOT
    }
  }
}

resource "google_monitoring_alert_policy" "guard" {
  for_each = local.alerts

  project               = var.project_id
  display_name          = each.value.name
  combiner              = "OR"
  notification_channels = local.notification_channels

  conditions {
    display_name = each.value.name
    condition_matched_log {
      filter = each.value.filter
    }
  }

  alert_strategy {
    auto_close = "1800s"
    notification_rate_limit {
      period = "300s"
    }
  }

  documentation {
    mime_type = "text/markdown"
    content   = "See _Guard alerts and `policy-check`_ (non-dev security alerts) in docs/operations/google-cloud-hosting.md for what this means and the operator's response."
  }
}
