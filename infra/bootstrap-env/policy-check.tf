# Scheduled fail-closed `policy-check` for `pre-prod` and `prod` (STY-312 S1):
# runs every 6 hours under `<env>-policy-checker` (GA `roles/iap.viewer` + read-only
# viewer roles, zero org-policy waivers), fetches `policy_check.py` from the config bucket
# under inline `filesha256` verification, and compares org policies, IAM (project + every
# SA + exact bounds on `<env>-infra-apply`/`<env>-policy-checker` + <=2h bounded
# impersonation), pinned role permission sets, IAP settings, complete normalised trigger
# definitions, Pub/Sub publishers, and (when `app_deployed = true`) Cloud Run services,
# jobs, URL map, Cloud Armor policies and per-backend IAP state.

resource "google_pubsub_topic" "policy_check_schedule" {
  name = "policy-check-schedule"

  depends_on = [google_project_service.this]
}

resource "google_cloud_scheduler_job" "policy_check" {
  name     = "policy-check"
  region   = var.region
  schedule = var.policy_check_schedule

  pubsub_target {
    topic_name = google_pubsub_topic.policy_check_schedule.id
    data       = base64encode("policy-check")
  }

  depends_on = [
    google_project_service.this,
    google_cloudbuild_trigger.policy_check_schedule,
  ]
}

locals {
  policy_check_cloudbuild    = "${path.module}/../bootstrap/policy-check/cloudbuild.yaml"
  policy_check_evaluator_url = "https://storage.googleapis.com/storage/v1/b/${local.buckets.config}/o/${urlencode(local.policy_check_object)}?alt=media"
  policy_check_evaluator_sha = filesha256(local.policy_check_source)
  policy_check_org_policies  = jsondecode(file("${path.module}/../org-policies.json"))[var.environment]
  policy_check_services      = var.app_deployed ? ["roadmaps", "roadmaps-public"] : []
  policy_check_jobs          = var.app_deployed ? coalesce(var.expected_jobs, concat(["api-migrate"], local.platform_jobs, local.purge_jobs)) : []
  policy_check_backends      = var.app_deployed ? ["editor", "public-read", "deny"] : []

  # Shared trigger settings used by both `google_cloudbuild_trigger.policy_check_schedule`
  # and `expected_triggers["policy-check-schedule"]`.
  policy_check_trigger_spec = {
    name                = "policy-check-schedule"
    service_account     = "projects/${var.project_id}/serviceAccounts/${local.sa_email["policy-checker"]}"
    approval_required   = false
    pubsub_topic        = "projects/${var.project_id}/topics/${google_pubsub_topic.policy_check_schedule.name}"
    filter              = null
    substitutions       = { _INFRA_BUILD_ID = "", _COMMIT_SHA = "" }
    timeout             = "900s"
    tags                = ["policy-check", "scheduled"]
    logging             = "CLOUD_LOGGING_ONLY"
    substitution_option = "ALLOW_LOOSE"
  }

  # Template step rendered once with a placeholder for `args[5]` (the embedded expected
  # payload itself), so `expected_triggers` pins `args[0..4]` verbatim while `policy_check.py`
  # decodes and compares `args[5]` against its own loaded `expected` payload.
  policy_check_step_template = yamldecode(templatefile(local.policy_check_cloudbuild, {
    evaluator_url    = local.policy_check_evaluator_url
    evaluator_sha256 = local.policy_check_evaluator_sha
    expected         = "__SELF_EXPECTED__"
  })).steps[0]

  # Pins every bootstrap-owned custom role directly from its Terraform resource so
  # `policy-check` catches any drift (such as widening `roadmapsInfraApplyCloudSql` via
  # interim `roleAdmin`). `roles/iap.viewer` is pinned authoritatively inside `policy_check.py`.
  pinned_custom_roles = merge(
    {
      (local.custom_roles.output_cleanup)           = sort(tolist(google_project_iam_custom_role.output_cleanup.permissions))
      (local.custom_roles.output_reader)            = sort(tolist(google_project_iam_custom_role.output_reader.permissions))
      (local.custom_roles.platform_job_runner)      = sort(tolist(google_project_iam_custom_role.platform_job_runner.permissions))
      (local.custom_roles.execution_reader)         = sort(tolist(google_project_iam_custom_role.execution_reader.permissions))
      (local.custom_roles.infra_apply_impersonator) = sort(tolist(google_project_iam_custom_role.infra_apply_impersonator.permissions))
    },
    var.environment == "pre-prod" ? {
      (local.custom_roles.pre_prod_database_reset)    = sort(tolist(google_project_iam_custom_role.pre_prod_database_reset[0].permissions))
      (local.custom_roles.infra_apply_cloud_sql)      = sort(tolist(google_project_iam_custom_role.infra_apply_cloud_sql[0].permissions))
      (local.custom_roles.infra_apply_secret_manager) = sort(tolist(google_project_iam_custom_role.infra_apply_secret_manager[0].permissions))
    } : {},
    var.environment == "prod" ? {
      (local.custom_roles.dns_state_lister) = sort(tolist(google_project_iam_custom_role.dns_state_lister[0].permissions))
    } : {},
  )

  policy_check_allowed = merge(
    {
      project = concat(
        [for r in local.policy_checker_roles : { role = r, member = local.sa_member["policy-checker"] }],
        [for r in local.infra_apply_project_roles : { role = r, member = local.sa_member["infra-apply"] }],
        var.app_deployed ? [
          for name in local.database_login_accounts : {
            role   = "roles/cloudsql.instanceUser"
            member = local.sa_member[name]
          }
        ] : [],
        var.operator_bindings,
      )
      iap_web         = []
      iap_web_compute = []
    },
    var.app_deployed ? {
      for b in local.policy_check_backends : "iap_backend:${b}" => []
    } : {},
    var.app_deployed ? {
      for s in local.policy_check_services : "run_service:${s}" => []
    } : {},
    {
      for name, email in local.sa_email : "service_account:${email}" => (
        var.environment == "pre-prod" && contains(local.workload_accounts, name)
        ? [{ role = "roles/iam.serviceAccountUser", member = local.sa_member["infra-apply"] }]
        : []
      )
    },
  )

  # Exact declared conditional project bindings for `pre-prod-infra-apply` (empty in `prod`),
  # so `infra-apply` and `policy-checker` are judged on their exact project role set.
  policy_check_allowed_conditional = {
    project = var.environment == "pre-prod" ? [
      {
        role       = local.custom_roles.infra_apply_secret_manager
        member     = local.sa_member["infra-apply"]
        expression = google_project_iam_member.pre_prod_infra_apply_secrets[0].condition[0].expression
      },
      {
        role       = "roles/resourcemanager.projectIamAdmin"
        member     = local.sa_member["infra-apply"]
        expression = google_project_iam_member.pre_prod_infra_apply_interim_iam[0].condition[0].expression
      },
    ] : []
  }

  policy_check_expected = {
    profile                 = "edge"
    project                 = var.project_id
    project_number          = data.google_project.this.number
    region                  = var.region
    environment             = var.environment
    app_deployed            = var.app_deployed
    services                = local.policy_check_services
    jobs                    = local.policy_check_jobs
    backends                = local.policy_check_backends
    iap_backends            = sort(tolist(var.iap_backends))
    non_iap_invocation_mode = var.non_iap_invocation_mode
    non_iap_invokers        = var.non_iap_invokers
    config_bucket           = local.buckets.config
    config_object           = local.env_variables_object
    waived_org_policies     = []
    org_policies            = local.policy_check_org_policies
    pinned_role_permissions = local.pinned_custom_roles
    service_accounts        = sort(values(local.sa_email))
    # Every bootstrap SA (workloads, policy-checker and infra-apply) is judged on its
    # exact declared grants — watched or unwatched — so `projectIamAdmin`/`roleAdmin` on
    # `prod-infra-apply` or an extra role on `policy-checker` fails closed immediately.
    restricted_members  = sort(values(local.sa_member))
    allowed             = local.policy_check_allowed
    allowed_conditional = local.policy_check_allowed_conditional
    bounded_impersonation = [
      for member in sort(tolist(var.impersonation_operators)) : {
        resource             = "service_account:${local.sa_email["infra-apply"]}"
        role                 = local.custom_roles.infra_apply_impersonator
        member               = member
        max_duration_seconds = 7200
      }
    ]
    pubsub_topic_publishers = var.pubsub_topic_publishers
    expected_triggers = {
      (local.policy_check_trigger_spec.name) = {
        service_account         = local.policy_check_trigger_spec.service_account
        approval_required       = local.policy_check_trigger_spec.approval_required
        pubsub_topic            = local.policy_check_trigger_spec.pubsub_topic
        filter                  = local.policy_check_trigger_spec.filter
        substitutions           = local.policy_check_trigger_spec.substitutions
        self_expected_arg_index = 5
        build = {
          timeout = local.policy_check_trigger_spec.timeout
          tags    = local.policy_check_trigger_spec.tags
          options = {
            logging            = local.policy_check_trigger_spec.logging
            substitutionOption = local.policy_check_trigger_spec.substitution_option
          }
          steps = [
            {
              id         = local.policy_check_step_template.id
              name       = local.policy_check_step_template.name
              entrypoint = local.policy_check_step_template.entrypoint
              env        = local.policy_check_step_template.env
              args       = slice(local.policy_check_step_template.args, 0, 5)
            }
          ]
        }
      }
    }
  }

  policy_check_build = yamldecode(templatefile(local.policy_check_cloudbuild, {
    evaluator_url    = local.policy_check_evaluator_url
    evaluator_sha256 = local.policy_check_evaluator_sha
    expected         = base64gzip(jsonencode(local.policy_check_expected))
  }))
}

resource "google_cloudbuild_trigger" "policy_check_schedule" {
  name            = local.policy_check_trigger_spec.name
  location        = var.region
  description     = "Checks ${var.environment} org policies, IAM, IAP, edge and Cloud Build triggers against bootstrap expectations."
  service_account = google_service_account.this["policy-checker"].id
  substitutions   = local.policy_check_trigger_spec.substitutions
  filter          = local.policy_check_trigger_spec.filter

  pubsub_config {
    topic = google_pubsub_topic.policy_check_schedule.id
  }

  build {
    tags    = local.policy_check_trigger_spec.tags
    timeout = local.policy_check_trigger_spec.timeout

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
      logging             = local.policy_check_trigger_spec.logging
      substitution_option = local.policy_check_trigger_spec.substitution_option
    }
  }

  # Wait for IAM grants and the uploaded evaluator before creating the trigger.
  depends_on = [
    google_project_service.this,
    google_project_iam_member.policy_checker,
    google_storage_bucket_iam_member.policy_check_reader,
    google_storage_bucket_iam_member.policy_check_config_reader,
    google_storage_bucket_object.policy_check,
  ]
}
