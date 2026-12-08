# The seven guard alerts (STY-119 D30; the sixth STY-126 D3, the seventh STY-162 D2), each
# a log match on `dev`'s audit or build logs, rate-limited and closing on their own, to a
# private email address. STY-122 extends or replaces them with DHCW's security alerting.

resource "google_monitoring_notification_channel" "guard" {
  display_name = "dev guard alerts"
  type         = "email"
  labels = {
    email_address = var.alert_email
  }

  depends_on = [google_project_service.this]
}

locals {
  cloud_build_agent_email = trimprefix(local.cloud_build_agent, "serviceAccount:")
  policy_check_trigger_ids = join("|", [
    for t in google_cloudbuild_trigger.policy_check : t.trigger_id
  ])

  guard_alerts = {
    secret-access = {
      name = "dev: the GitHub token read outside Cloud Build"
      # Allowed and IAM-denied reads alike, and Cloud Build's token-access methods,
      # by anyone but Cloud Build's own service agent. NOT matches an entry whose caller
      # is redacted, as a denied read's can be, where != would not.
      filter = <<-EOT
        NOT protoPayload.authenticationInfo.principalEmail="${local.cloud_build_agent_email}"
        (
          (protoPayload.serviceName="secretmanager.googleapis.com"
            protoPayload.methodName="google.cloud.secretmanager.v1.SecretManagerService.AccessSecretVersion")
          OR
          (protoPayload.serviceName="cloudbuild.googleapis.com"
            protoPayload.methodName=~"RepositoryManager\.(FetchReadToken|FetchReadWriteToken)$")
        )
      EOT
    }
    secret-iam = {
      name   = "dev: a secret's IAM changed"
      filter = <<-EOT
        protoPayload.serviceName="secretmanager.googleapis.com"
        protoPayload.methodName="google.cloud.secretmanager.v1.SecretManagerService.SetIamPolicy"
      EOT
    }
    deny-policy = {
      name   = "dev: an IAM deny policy changed"
      filter = <<-EOT
        protoPayload.serviceName="iam.googleapis.com"
        protoPayload.methodName=~"google\.iam\.v2\.Policies\.(CreatePolicy|UpdatePolicy|DeletePolicy)"
      EOT
    }
    org-policy = {
      name   = "dev: an organisation policy changed"
      filter = <<-EOT
        (protoPayload.serviceName="orgpolicy.googleapis.com"
          protoPayload.methodName=~"(CreatePolicy|UpdatePolicy|DeletePolicy)$")
        OR
        (protoPayload.serviceName="cloudresourcemanager.googleapis.com"
          protoPayload.methodName=~"(SetOrgPolicy|ClearOrgPolicy)$")
      EOT
    }
    # Every identity here is keyless (EPC-023 Design 2): a key created or uploaded for
    # any service account in `dev` alerts at once, and policy-check fails while one
    # exists (STY-126 D3).
    service-account-key = {
      name   = "dev: a service account key created"
      filter = <<-EOT
        protoPayload.serviceName="iam.googleapis.com"
        protoPayload.methodName=~"google\.iam\.admin\.v1\.(CreateServiceAccountKey|UploadServiceAccountKey)$"
      EOT
    }
    # A change to IAP's settings at any level, which could let a browser's preflight
    # through IAP unauthenticated (iap.tf). Google logs it as a Data Access write, so the
    # match names no log, in case Google moves it to another.
    iap-settings = {
      name   = "dev: IAP's settings changed"
      filter = <<-EOT
        protoPayload.serviceName="iap.googleapis.com"
        protoPayload.methodName=~"UpdateIapSettings$"
      EOT
    }
    # Any policy-check build that logs its failure, any change to or deletion of its
    # triggers or of the relay that wakes it (DEF-047), and any build cancelled in `dev`,
    # which nothing does in the pipeline's own course and which could otherwise stop a
    # check unlogged.
    policy-check = {
      name   = "dev: policy-check did not pass, or what starts it changed"
      filter = <<-EOT
        (resource.type="build"
          resource.labels.build_trigger_id=~"^(${local.policy_check_trigger_ids})$"
          textPayload=~"^(ERROR|INTERNAL_ERROR|TIMEOUT|CANCELLED|EXPIRED)")
        OR
        (protoPayload.serviceName="cloudbuild.googleapis.com"
          protoPayload.methodName=~"(UpdateBuildTrigger|DeleteBuildTrigger)$"
          protoPayload.resourceName=~"triggers/(${local.policy_check_trigger_ids}|policy-check|policy-check-schedule)$")
        OR
        (protoPayload.serviceName="workflows.googleapis.com"
          protoPayload.methodName=~"(UpdateWorkflow|DeleteWorkflow)$"
          protoPayload.resourceName=~"workflows/${local.pipeline.relay}$")
        OR
        (protoPayload.serviceName="eventarc.googleapis.com"
          protoPayload.methodName=~"(UpdateTrigger|DeleteTrigger)$"
          protoPayload.resourceName=~"triggers/${local.pipeline.relay}$")
        OR
        (protoPayload.serviceName="cloudbuild.googleapis.com"
          protoPayload.methodName=~"CancelBuild$")
      EOT
    }
  }
}

resource "google_monitoring_alert_policy" "guard" {
  for_each = local.guard_alerts

  display_name          = each.value.name
  combiner              = "OR"
  notification_channels = [google_monitoring_notification_channel.guard.id]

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
    content   = "See _Guard alerts_ in docs/operations/google-cloud-hosting.md for what this means and the operator's response."
  }
}
