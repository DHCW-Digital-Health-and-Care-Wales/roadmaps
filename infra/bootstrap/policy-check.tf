# policy-check (STY-119 D27, D32): after every infra-apply, whatever its status, and on a
# schedule between merges, dev-policy-checker reads `dev`'s effective organisation
# policies (less any the owner waived, STY-126 D3), every IAP level's policy, the
# service's own policy and configuration, project and service account IAM, the triggers
# and services in every region and every service account's keys, and fails on anything
# this stack did not declare.
# deploy-dev deploys only after it passes for the same infra-apply; a failure alerts.

# Cloud Build publishes each build's status here; Cloud Build's own name for it. No
# trigger may listen on it (DEF-047): relay.tf copies the pipeline's finished builds' to
# the relay topic, which policy-check and deploy-dev wake on.
resource "google_pubsub_topic" "cloud_builds" {
  name = "cloud-builds"

  depends_on = [google_project_service.this]
}

resource "google_pubsub_topic" "policy_check_schedule" {
  name = "policy-check-schedule"

  depends_on = [google_project_service.this]
}

resource "google_cloud_scheduler_job" "policy_check" {
  name     = "policy-check"
  region   = var.region
  schedule = var.policy_check_schedule
  # Until the first infra-apply makes `dev`, every check would fail and alert.
  paused = !var.dev_applied

  pubsub_target {
    topic_name = google_pubsub_topic.policy_check_schedule.id
    data       = base64encode("policy-check")
  }
}

locals {
  # What policy-check allows: exactly the grants this stack and infra/envs/dev/ make,
  # the operators' own, and Google's service agents. IAP's accessors beyond
  # dev-app-deployer are read at check time from the `dev` variables file infra-apply
  # applies.
  policy_check_expected = {
    project        = var.project_id
    project_number = var.project_number
    region         = var.region
    service        = local.pipeline.service
    config_bucket  = local.buckets.config
    config_object  = local.dev_variables_object
    org_policies   = local.required_org_policies
    # The `dev` variables file must waive the same, in this order (STY-126 D3).
    waived_org_policies = sort(var.waived_org_policies)
    infra_apply = {
      trigger         = "infra-apply"
      service_account = local.sa_email[local.pipeline.triggers.infra-apply.service_account]
    }
    terminal_statuses = local.pipeline.terminal_statuses
    triggers          = keys(local.pipeline.triggers)
    service_accounts  = values(local.sa_email)
    allowed = merge(
      {
        project = concat(
          [for g in google_project_iam_member.service_account : { role = g.role, member = g.member }],
          var.operator_bindings,
        )
        run_service = [
          { role = "roles/run.invoker", member = "serviceAccount:service-${var.project_number}@gcp-sa-iap.iam.gserviceaccount.com" },
          { role = "roles/run.developer", member = local.sa_member["dev-app-deployer"] },
        ]
        iap_web        = []
        iap_web_region = []
        iap_service = [
          { role = "roles/iap.httpsResourceAccessor", member = local.sa_member["dev-app-deployer"] },
        ]
      },
      {
        for name, email in local.sa_email : "service_account:${email}" => [
          for g in local.service_account_grants : { role = g.role, member = local.sa_member[g.member] } if g.account == name
        ]
      },
    )
  }

  policy_check_build = yamldecode(templatefile("${path.module}/policy-check/cloudbuild.yaml", {
    evaluator = base64gzip(file("${path.module}/policy-check/policy_check.py"))
    expected  = base64gzip(jsonencode(local.policy_check_expected))
  }))

  # One trigger per wake-up: infra-apply's terminal statuses, and the schedule.
  policy_check_triggers = {
    policy-check = {
      topic = google_pubsub_topic.cloud_builds_relay.id
      substitutions = {
        _INFRA_BUILD_ID   = "$(body.message.data.id)"
        _COMMIT_SHA       = "$(body.message.data.substitutions.COMMIT_SHA)"
        _UPSTREAM_TRIGGER = "$(body.message.data.substitutions.TRIGGER_NAME)"
        _UPSTREAM_STATUS  = "$(body.message.data.status)"
      }
      filter = "_UPSTREAM_TRIGGER == \"infra-apply\" && _UPSTREAM_STATUS.matches(\"^(${join("|", local.pipeline.terminal_statuses)})$\")"
      tags   = ["policy-check", "infra-apply-$_INFRA_BUILD_ID", "commit-$_COMMIT_SHA"]
    }
    policy-check-schedule = {
      topic = google_pubsub_topic.policy_check_schedule.id
      substitutions = {
        _INFRA_BUILD_ID = ""
        _COMMIT_SHA     = ""
      }
      filter = null
      tags   = ["policy-check", "scheduled"]
    }
  }
}

resource "google_cloudbuild_trigger" "policy_check" {
  for_each = local.policy_check_triggers

  name            = each.key
  location        = var.region
  description     = "Checks dev's IAM, IAP, service and organisation policies against what bootstrap declares."
  service_account = google_service_account.this[local.pipeline.triggers[each.key].service_account].id
  substitutions   = each.value.substitutions
  filter          = each.value.filter

  pubsub_config {
    topic = each.value.topic
  }

  build {
    tags    = each.value.tags
    timeout = "900s"

    dynamic "step" {
      for_each = local.policy_check_build.steps
      content {
        id         = step.value.id
        name       = step.value.name
        entrypoint = step.value.entrypoint
        env        = step.value.env
        args       = step.value.args
      }
    }

    options {
      logging             = "CLOUD_LOGGING_ONLY"
      substitution_option = "ALLOW_LOOSE"
    }
  }

  depends_on = [
    google_project_iam_member.service_account,
    google_storage_bucket_iam_member.config_reader,
  ]
}
