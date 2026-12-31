# The non-dev bootstrap stack with no Google credentials: the provider is mocked.
mock_provider "google" {}

override_data {
  target = data.google_project.this
  values = { number = "123" }
}

override_resource {
  target          = google_cloudbuild_trigger.policy_check_schedule
  override_during = plan
  values          = { trigger_id = "policy-check-schedule-id" }
}

variables {
  project_id   = "example-project"
  environment  = "pre-prod"
  alert_emails = { primary = "alerts@example.com" }
}

run "pre_prod_identities_secrets_and_custom_roles" {
  command = plan

  # The runbook imports the first bucket at this address, by the name infra/dns/'s state
  # already has; STY-256 finds the rest by these names.
  assert {
    condition = output.buckets == {
      bootstrap-state = "example-project-bootstrap-state"
      pre-prod-state  = "example-project-pre-prod-state"
      config          = "example-project-config"
    }
    error_message = "The bootstrap's own bucket keeps its name, and the environment's state has a bucket of its own (STY-120 D16)."
  }
  assert {
    condition = toset([for sa in google_service_account.this : sa.account_id]) == toset([
      "pre-prod-editor-runtime",
      "pre-prod-public-runtime",
      "pre-prod-migrate",
      "pre-prod-platform",
      "pre-prod-purge",
      "pre-prod-scheduler",
      "pre-prod-output-cleanup",
      "pre-prod-policy-checker",
      "pre-prod-infra-apply",
    ])
    error_message = "All nine non-dev identities live in bootstrap-env (STY-267, STY-312 S1, S3)."
  }
  assert {
    condition = toset(google_project_iam_custom_role.output_cleanup.permissions) == toset([
      "secretmanager.versions.destroy",
      "secretmanager.versions.get",
      "secretmanager.versions.list",
    ])
    error_message = "The clean-up custom role holds list/get/destroy alone — never access or add (STY-267 S2, S4)."
  }
  assert {
    condition = (
      google_project_iam_custom_role.output_reader.role_id == "roadmapsPlatformOutputReader"
      && !contains(google_project_iam_custom_role.output_reader.permissions, "secretmanager.versions.add")
      && contains(google_project_iam_custom_role.output_reader.permissions, "secretmanager.versions.access")
    )
    error_message = "roadmapsPlatformOutputReader lives in bootstrap-env and never holds versions.add (STY-312 S3)."
  }
  assert {
    condition = (
      google_project_iam_custom_role.platform_job_runner.role_id == "roadmapsPlatformJobRunner"
      && toset(google_project_iam_custom_role.platform_job_runner.permissions) == toset([
        "run.jobs.get",
        "run.jobs.run",
        "run.jobs.runWithOverrides",
      ])
      && google_project_iam_custom_role.execution_reader.role_id == "roadmapsExecutionReader"
      && toset(google_project_iam_custom_role.execution_reader.permissions) == toset([
        "run.executions.get",
        "run.executions.list",
      ])
      && length(google_project_iam_custom_role.pre_prod_database_reset) == 1
      && toset(google_project_iam_custom_role.pre_prod_database_reset[0].permissions) == toset([
        "cloudsql.backupRuns.get",
        "cloudsql.backupRuns.list",
        "cloudsql.instances.get",
        "cloudsql.instances.restoreBackup",
      ])
    )
    error_message = "Split operator custom roles hold exact least-privilege permissions (STY-309 S1)."
  }
  assert {
    condition = (
      google_project_iam_custom_role.infra_apply_impersonator.role_id == "roadmapsInfraApplyImpersonator"
      && toset(google_project_iam_custom_role.infra_apply_impersonator.permissions) == toset([
        "iam.serviceAccounts.getAccessToken",
      ])
    )
    error_message = "Impersonation role holds iam.serviceAccounts.getAccessToken alone — zero signing permissions (STY-312 S3, S6)."
  }
  assert {
    condition = (
      toset(keys(google_secret_manager_secret.this)) == toset([
        "cloud-sql-server-ca",
        "google-client-secret",
        "platform-config",
        "platform-operator-output",
      ])
      && google_secret_manager_secret_iam_binding.google_client_secret_readers.members == toset([
        "serviceAccount:pre-prod-editor-runtime@example-project.iam.gserviceaccount.com",
      ])
      && google_secret_manager_secret_iam_binding.platform_output_writer.members == toset([
        "serviceAccount:pre-prod-platform@example-project.iam.gserviceaccount.com",
      ])
      && google_secret_manager_secret_iam_binding.platform_output_cleanup.members == toset([
        "serviceAccount:pre-prod-output-cleanup@example-project.iam.gserviceaccount.com",
      ])
      && alltrue([for _, b in google_secret_manager_secret_iam_binding.no_platform_output_readers : length(b.members) == 0])
    )
    error_message = "Bootstrap owns all four empty secret shells and authoritative IAM bindings for both confidential secrets (STY-312 S3)."
  }
  assert {
    condition = (
      length(module.images.writers) == 0
      && module.images.readers == toset(["serviceAccount:pre-prod-infra-apply@example-project.iam.gserviceaccount.com"])
    )
    error_message = "No one holds standing write on promoted images; pre-prod-infra-apply alone holds read for Cloud Run updates."
  }
}

run "pre_prod_infra_apply_bounds_cloud_sql_secrets_iam_and_state" {
  command = plan

  assert {
    condition = length(setintersection(
      toset(google_project_iam_custom_role.infra_apply_cloud_sql[0].permissions),
      toset([
        "cloudsql.instances.restoreBackup",
        "cloudsql.backupRuns.delete",
        "cloudsql.instances.delete",
        "cloudsql.backupRuns.get",
        "cloudsql.instances.clone",
        "cloudsql.instances.export",
      ]),
    )) == 0
    error_message = "Custom Cloud SQL role excludes restoreBackup, deletes and backup-exfiltration permissions (STY-312 S3, S6)."
  }
  assert {
    condition = length(setintersection(toset(local.infra_apply_project_roles), toset([
      "roles/owner",
      "roles/editor",
      "roles/cloudsql.admin",
      "roles/secretmanager.admin",
      "roles/secretmanager.secretAccessor",
      "roles/logging.admin",
      "roles/iam.serviceAccountAdmin",
      "roles/iam.serviceAccountTokenCreator",
      "roles/iam.serviceAccountUser",
      "roles/resourcemanager.projectIamAdmin",
    ]))) == 0
    error_message = "pre-prod-infra-apply holds zero standing cloudsql.admin, secretmanager.admin, logging.admin, serviceAccountAdmin or unconditional projectIamAdmin (STY-312 S3)."
  }
  assert {
    condition = (
      length(google_project_iam_member.pre_prod_infra_apply_secrets) == 1
      && strcontains(google_project_iam_member.pre_prod_infra_apply_secrets[0].condition[0].expression, "projects/123/secrets/platform-config")
      && strcontains(google_project_iam_member.pre_prod_infra_apply_secrets[0].condition[0].expression, "projects/123/secrets/cloud-sql-server-ca")
      && !strcontains(google_project_iam_member.pre_prod_infra_apply_secrets[0].condition[0].expression, "google-client-secret")
      && !strcontains(google_project_iam_member.pre_prod_infra_apply_secrets[0].condition[0].expression, "platform-operator-output")
    )
    error_message = "pre-prod-infra-apply Secret Manager role is conditioned strictly to platform-config and cloud-sql-server-ca (STY-312 S3, S6)."
  }
  assert {
    condition = (
      length(google_project_iam_member.pre_prod_infra_apply_interim_iam) == 1
      && google_project_iam_member.pre_prod_infra_apply_interim_iam[0].role == "roles/resourcemanager.projectIamAdmin"
      && length(local.pre_prod_project_iam_advisory_roles) <= 10
      && alltrue([for r in local.pre_prod_project_iam_advisory_roles : startswith(r, "roles/")])
      && google_project_iam_member.pre_prod_infra_apply_interim_iam[0].condition[0].expression == "api.getAttribute('iam.googleapis.com/modifiedGrantsByRole', []).hasOnly(['roles/cloudsql.instanceUser'])"
    )
    error_message = "Interim projectIamAdmin carries an advisory hasOnly([...]) condition of <=10 constant predefined roles and zero custom roles (STY-312 S3, S6)."
  }
  assert {
    condition = toset(keys(google_service_account_iam_member.pre_prod_infra_apply_workload_act_as)) == toset([
      "editor-runtime",
      "public-runtime",
      "migrate",
      "platform",
      "purge",
      "output-cleanup",
      "scheduler",
    ])
    error_message = "pre-prod-infra-apply holds serviceAccountUser on the 7 workload accounts alone, never policy-checker or itself (STY-312 S3)."
  }
  assert {
    condition = (
      length(google_storage_bucket_iam_member.pre_prod_infra_apply_state) == 1
      && google_storage_bucket_iam_member.pre_prod_infra_apply_state[0].bucket == "example-project-pre-prod-state"
      && google_storage_bucket_iam_member.pre_prod_infra_apply_state[0].role == "roles/storage.objectAdmin"
      && length(google_storage_bucket_iam_member.pre_prod_infra_apply_config) == 1
      && google_storage_bucket_iam_member.pre_prod_infra_apply_config[0].condition[0].expression == "resource.name == \"projects/_/buckets/example-project-config/objects/pre-prod.tfvars.json\""
      && length(google_storage_bucket_iam_member.prod_infra_apply_dns_state) == 0
      && length(google_storage_bucket_iam_member.prod_infra_apply_dns_state_list) == 0
    )
    error_message = "pre-prod-infra-apply has objectAdmin on pre-prod-state, read-only on pre-prod.tfvars.json, and zero access to bootstrap-state (STY-312 S3, S6)."
  }
}

run "policy_checker_policy_check_trigger_and_zero_waivers" {
  command = plan

  variables {
    app_deployed            = true
    iap_backends            = ["editor", "public-read"]
    impersonation_operators = ["user:operator@wales.nhs.uk"]
    expected_jobs = [
      "api-migrate",
      "roadmaps-create-tenant",
      "roadmaps-invite-admin",
      "roadmaps-revoke-invitation",
      "roadmaps-lookup-person",
      "roadmaps-disable-person",
      "roadmaps-enable-person",
      "roadmaps-remove-identity",
    ]
  }

  assert {
    condition = (
      alltrue([
        for _, g in google_project_iam_member.policy_checker :
        !can(regex("[aA]dmin|[eE]ditor|owner|\\.writer$|TokenCreator|serviceAccountUser|secretAccessor", g.role))
        && startswith(g.role, "roles/")
      ])
      && contains(keys(google_project_iam_member.policy_checker), "roles/iap.viewer")
    )
    error_message = "policy-checker holds predefined read-only roles alone (including GA roles/iap.viewer, zero TESTING custom roles; STY-312 S1)."
  }
  assert {
    condition = (
      google_cloud_scheduler_job.policy_check.schedule == "0 */6 * * *"
      && length(google_cloudbuild_trigger.policy_check_schedule.build) == 1
      && google_cloudbuild_trigger.policy_check_schedule.filename == null
      && alltrue([for a in google_cloudbuild_trigger.policy_check_schedule.build[0].step[0].args : length(a) <= 10000])
      && google_cloudbuild_trigger.policy_check_schedule.build[0].step[0].args[4] == filesha256("../bootstrap/policy-check/policy_check.py")
      && google_cloudbuild_trigger.policy_check_schedule.build[0].step[0].args[4] == sha256(google_storage_bucket_object.policy_check.content)
    )
    error_message = "policy-check runs every 6 hours inline with filesha256 verification and args <= 10,000 chars (STY-312 S1)."
  }
  assert {
    condition = (
      length(local.policy_check_expected.waived_org_policies) == 0
      && local.policy_check_expected.org_policies == jsondecode(file("../org-policies.json")).pre-prod
      && length(local.policy_check_expected.jobs) == 8
      && length(local.policy_check_expected.restricted_members) == 9
      && contains(keys(local.policy_check_expected.pinned_role_permissions), "projects/example-project/roles/roadmapsInfraApplyCloudSql")
      && length(local.policy_check_expected.allowed_conditional.project) == 2
      && length(local.policy_check_expected.bounded_impersonation) == 1
      && local.policy_check_expected.bounded_impersonation[0].max_duration_seconds == 7200
    )
    error_message = "policy-check enforces zero org-policy waivers, supports Stage 5 8-job override, pins custom roles, restricts all 9 SAs with exact conditional bindings and bounds impersonation to 7200s (STY-312 S1, S6)."
  }
  assert {
    condition     = length(google_storage_bucket_iam_member.policy_check_config_reader) == 1 && contains(local.infra_apply_project_roles, "roles/iap.admin")
    error_message = "With temporary IAP active, policy-checker reads pre-prod.tfvars.json and pre-prod-infra-apply holds roles/iap.admin."
  }
}

run "audit_request_logs_permanent_iap_and_security_alerts" {
  command = plan

  assert {
    condition = (
      toset(keys(google_project_iam_audit_config.this)) == toset([
        "artifactregistry.googleapis.com",
        "cloudsql.googleapis.com",
        "secretmanager.googleapis.com",
        "storage.googleapis.com",
      ])
      && google_project_iam_audit_config.job_starts.service == "run.googleapis.com"
      && [for c in google_project_iam_audit_config.job_starts.audit_log_config : c.log_type] == ["DATA_WRITE"]
      && google_project_iam_audit_config.iap.service == "iap.googleapis.com"
      && [for c in google_project_iam_audit_config.iap.audit_log_config : c.log_type] == ["DATA_WRITE"]
      && jsondecode(local.iap_project_settings).accessSettings.corsSettings.allowHttpOptions == false
      && contains(keys(module.security_alerts.alert_policies), "iap-tampering")
    )
    error_message = "Bootstrap permanently owns all six Data Access audit configs (including iap.googleapis.com DATA_WRITE), project allowHttpOptions=false, and security-alerts IAP tamper alert even when iap_backends is empty (STY-267 S3, STY-312 S2)."
  }
  assert {
    condition = (
      google_logging_project_bucket_config.audit.retention_days == 30
      && !google_logging_project_bucket_config.audit.locked
      && length(google_resource_manager_lien.audit_logs) == 0
      && length(google_logging_log_view_iam_binding.audit_readers.members) == 0
    )
    error_message = "Stage 1 starts unlocked at 30 days with no lien and zero standing readers (STY-267 S3, D5)."
  }
  assert {
    condition = (
      contains(local.audit_sink_branches, google_logging_project_exclusion.audit.filter)
      && google_logging_project_sink.audit.filter == join(" OR ", local.audit_sink_branches)
      && alltrue([
        for branch in local.audit_sink_branches :
        !strcontains(branch, " AND ") || (startswith(branch, "(") && endswith(branch, ")"))
      ])
    )
    error_message = "The _Default data_access exclusion stays a standalone top-level OR branch of the sink, with every compound branch parenthesised (STY-267 S3, D7)."
  }
  assert {
    condition = alltrue([
      for log_name in ["data_access", "activity", "system_event", "policy"] :
      contains(local.audit_sink_branches, "log_id(\"cloudaudit.googleapis.com/${log_name}\")")
    ])
    error_message = "All four Cloud Audit Log streams are copied to audit-logs (STY-267 S3, D7)."
  }
  assert {
    condition = (
      strcontains(google_logging_project_sink.audit.filter, "resource.labels.service_name=\"roadmaps\"")
      && strcontains(google_logging_project_sink.audit.filter, "jsonPayload.message=~\"^auth[.]\"")
      && strcontains(google_logging_project_sink.audit.filter, "jsonPayload.message=~\"^authz[.]\"")
      && strcontains(google_logging_project_sink.audit.filter, "jsonPayload.message=\"platform.person_created\"")
      && strcontains(google_logging_project_sink.audit.filter, "log_id(\"run.googleapis.com/stdout\") AND jsonPayload.message:*")
      && !strcontains(google_logging_project_sink.audit.filter, "stderr")
      && !strcontains(google_logging_project_sink.audit.filter, "api-migrate")
    )
    error_message = "Copies API auth/authz/person_created events and JSON stdout alone (never stderr or api-migrate) from platform and purge jobs (STY-267 S3, D7, D9)."
  }
  assert {
    condition = toset(local.audited_jobs) == toset(flatten(
      regexall("(?m)^(roadmaps-[a-z-]+) = \"roadmaps_api[.](?:platform|purge)[.]", file("${path.module}/../../apps/api/pyproject.toml"))
    )) && length(local.audited_jobs) == 11
    error_message = "All 7 platform operator jobs and all 4 purge/clean-up jobs in apps/api/pyproject.toml are covered by the audit sink."
  }
  assert {
    condition = (
      google_logging_project_bucket_config.requests.retention_days == 30
      && !google_logging_project_bucket_config.requests.locked
      && google_logging_project_sink.requests.filter == google_logging_project_exclusion.requests.filter
      && strcontains(google_logging_project_sink.requests.filter, "resource.type=\"http_load_balancer\"")
      && strcontains(google_logging_project_sink.requests.filter, "log_id(\"run.googleapis.com/requests\")")
      && length(google_logging_log_view_iam_binding.request_readers.members) == 0
    )
    error_message = "request-logs stays 30 days unlocked, excluding both request streams from _Default, with zero standing readers (STY-267 S3, S4)."
  }
  assert {
    condition = (
      google_logging_log_view.platform_job_stdout.parent == "projects/example-project"
      && google_logging_log_view.platform_job_stdout.location == "global"
      && google_logging_log_view.platform_job_stdout.bucket == "_Default"
      && google_logging_log_view.platform_job_stdout.name == "platform-job-stdout"
      && google_logging_log_view.platform_job_stdout.filter == "log_id(\"run.googleapis.com/stdout\") AND resource.type=\"cloud_run_job\" AND resource.labels.location=\"europe-west2\" AND resource.labels.job_name=~\"^roadmaps-(create-tenant|invite-admin|revoke-invitation|lookup-person|disable-person|enable-person|remove-identity)$\""
      && google_logging_log_view_iam_binding.platform_job_stdout_readers.role == "roles/logging.viewAccessor"
      && length(google_logging_log_view_iam_binding.platform_job_stdout_readers.members) == 0
    )
    error_message = "platform-job-stdout lives on _Default (global) with the exact flat unnested anchored filter for the seven platform jobs' stdout alone and an empty authoritative roles/logging.viewAccessor binding (STY-309 S2)."
  }
  assert {
    condition = (
      toset([
        for suffix in split("|", regex("resource\\.labels\\.job_name=~\"\\^roadmaps-\\(([a-z|-]+)\\)\\$\"", google_logging_log_view.platform_job_stdout.filter)[0]) :
        "roadmaps-${suffix}"
        ]) == toset(flatten(
        regexall("\"(roadmaps-[a-z-]+)\"", file("${path.module}/../modules/platform-operator/jobs.tf"))
      ))
      && length(local.platform_jobs) == 7
    )
    error_message = "The seven job names in platform-job-stdout's filter stay in lockstep with infra/modules/platform-operator/jobs.tf (STY-309 S2)."
  }
}

run "stage_two_locks_audit_logs_at_730_days_with_project_lien" {
  command = plan

  variables {
    lock_audit_logs     = true
    audit_log_readers   = ["group:operators@example.com"]
    request_log_readers = ["user:operator@example.com"]
  }

  assert {
    condition = (
      google_logging_project_bucket_config.audit.retention_days == 730
      && google_logging_project_bucket_config.audit.locked
      && length(google_resource_manager_lien.audit_logs) == 1
      && google_resource_manager_lien.audit_logs[0].parent == "projects/123"
      && google_resource_manager_lien.audit_logs[0].restrictions == tolist(["resourcemanager.projects.delete"])
    )
    error_message = "Flipping lock_audit_logs locks audit-logs at 730 days and attaches the project deletion lien (STY-267 S3, D5)."
  }
  assert {
    condition = (
      google_logging_project_bucket_config.requests.retention_days == 30
      && !google_logging_project_bucket_config.requests.locked
      && google_logging_log_view_iam_binding.audit_readers.members == toset(["group:operators@example.com"])
      && google_logging_log_view_iam_binding.request_readers.members == toset(["user:operator@example.com"])
    )
    error_message = "request-logs remains 30 days unlocked while named readers bind to each bucket's _AllLogs view."
  }
}

run "prod_reuses_stack_with_zero_iam_admin_and_dns_prefix_state_only" {
  command = plan

  variables {
    environment  = "prod"
    app_deployed = false
  }

  assert {
    condition     = output.buckets["prod-state"] == "example-project-prod-state" && alltrue([for sa in google_service_account.this : startswith(sa.account_id, "prod-")])
    error_message = "prod's state bucket and accounts are named for prod."
  }
  assert {
    condition = (
      toset(local.infra_apply_project_roles) == toset([
        "roles/dns.admin",
        "roles/orgpolicy.policyViewer",
        "roles/serviceusage.serviceUsageConsumer",
      ])
      && length(google_project_iam_member.pre_prod_infra_apply_interim_iam) == 0
      && length(google_project_iam_member.pre_prod_infra_apply_secrets) == 0
      && length(google_service_account_iam_member.pre_prod_infra_apply_workload_act_as) == 0
      && length(google_project_iam_custom_role.pre_prod_database_reset) == 0
      && length(google_project_iam_custom_role.infra_apply_cloud_sql) == 0
      && length(google_project_iam_custom_role.infra_apply_secret_manager) == 0
      && length(local.policy_check_expected.allowed_conditional.project) == 0
      && length(module.images.readers) == 0
    )
    error_message = "prod-infra-apply holds zero projectIamAdmin, zero roleAdmin and zero serviceAccountUser from day 1 (STY-312 S3, S4, S6)."
  }
  assert {
    condition = (
      length(google_storage_bucket_iam_member.prod_infra_apply_dns_state) == 1
      && google_storage_bucket_iam_member.prod_infra_apply_dns_state[0].bucket == "example-project-bootstrap-state"
      && google_storage_bucket_iam_member.prod_infra_apply_dns_state[0].role == "roles/storage.objectAdmin"
      && google_storage_bucket_iam_member.prod_infra_apply_dns_state[0].condition[0].expression == "resource.name.startsWith(\"projects/_/buckets/example-project-bootstrap-state/objects/dns/\")"
      && length(google_storage_bucket_iam_member.prod_infra_apply_dns_state_list) == 1
      && toset(google_project_iam_custom_role.dns_state_lister[0].permissions) == toset(["storage.objects.list"])
      && length(google_storage_bucket_iam_member.pre_prod_infra_apply_state) == 0
      && length(google_storage_bucket_iam_member.pre_prod_infra_apply_config) == 0
    )
    error_message = "prod-infra-apply has object mutations strictly on dns/ prefix and separate list-only permission, with zero read/write on bootstrap/ state (STY-312 S3, S4, S6)."
  }
  assert {
    condition = (
      local.policy_check_expected.app_deployed == false
      && length(local.policy_check_expected.services) == 0
      && length(local.policy_check_expected.jobs) == 0
      && length(local.policy_check_expected.backends) == 0
      && length(local.policy_check_expected.iap_backends) == 0
      && google_project_iam_audit_config.iap.service == "iap.googleapis.com"
      && contains(keys(module.security_alerts.alert_policies), "iap-tampering")
    )
    error_message = "prod starts in app_deployed = false mode with empty expected services/jobs/backends and permanent IAP logging and alerts (STY-312 S1, S2, S4)."
  }
}

run "deny_backend_in_iap_backends_is_refused" {
  command = plan

  variables {
    app_deployed = true
    iap_backends = ["editor", "deny"]
  }

  expect_failures = [var.iap_backends]
}

run "missing_non_iap_invocation_mode_when_iap_off_is_refused" {
  command = plan

  variables {
    app_deployed = true
    iap_backends = ["editor"]
  }

  expect_failures = [var.non_iap_invocation_mode]
}

run "iap_backends_when_app_not_deployed_is_refused" {
  command = plan

  variables {
    app_deployed = false
    iap_backends = ["editor"]
  }

  expect_failures = [var.iap_backends]
}

run "broad_log_readers_are_refused" {
  command = plan

  variables {
    audit_log_readers   = ["domain:example.com"]
    request_log_readers = ["allUsers"]
  }

  expect_failures = [var.audit_log_readers, var.request_log_readers]
}

run "dev_is_refused" {
  command = plan

  variables {
    environment = "dev"
  }

  expect_failures = [var.environment]
}

run "project_level_impersonation_in_operator_bindings_is_refused" {
  command = plan

  variables {
    operator_bindings = [
      {
        role   = "projects/example-project/roles/roadmapsInfraApplyImpersonator"
        member = "user:operator@wales.nhs.uk"
      }
    ]
  }

  expect_failures = [var.operator_bindings]
}

run "another_region_is_refused" {
  command = plan

  variables {
    region = "us-central1"
  }

  expect_failures = [var.region]
}
