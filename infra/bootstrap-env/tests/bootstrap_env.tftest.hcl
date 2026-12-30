# The non-dev bootstrap stack with no Google credentials: the provider is mocked.
mock_provider "google" {}

variables {
  project_id  = "example-project"
  environment = "pre-prod"
}

run "pre_prod_identities_apis_and_custom_cleanup_role" {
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
      "pre-prod-scheduler",
      "pre-prod-output-cleanup",
    ])
    error_message = "Runtime, migration, scheduler and output-cleanup each run as an account of their own (STY-267 S1, S2, D8)."
  }
  assert {
    condition     = contains(keys(google_project_service.this), "cloudscheduler.googleapis.com")
    error_message = "Cloud Scheduler API is enabled by bootstrap-env (STY-267 S1)."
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
      google_project_iam_custom_role.platform_job_runner.role_id == "roadmapsPlatformJobRunner"
      && toset(google_project_iam_custom_role.platform_job_runner.permissions) == toset([
        "run.jobs.get",
        "run.jobs.run",
        "run.jobs.runWithOverrides",
      ])
    )
    error_message = "roadmapsPlatformJobRunner holds run.jobs.get/run/runWithOverrides alone — zero update, execution delete, logging or Secret Manager rights (STY-309 S1)."
  }
  assert {
    condition = (
      google_project_iam_custom_role.execution_reader.role_id == "roadmapsExecutionReader"
      && toset(google_project_iam_custom_role.execution_reader.permissions) == toset([
        "run.executions.get",
        "run.executions.list",
      ])
    )
    error_message = "roadmapsExecutionReader holds run.executions.get/list alone (STY-309 S1)."
  }
  assert {
    condition = (
      length(google_project_iam_custom_role.pre_prod_database_reset) == 1
      && google_project_iam_custom_role.pre_prod_database_reset[0].role_id == "roadmapsPreProdDatabaseReset"
      && toset(google_project_iam_custom_role.pre_prod_database_reset[0].permissions) == toset([
        "cloudsql.backupRuns.get",
        "cloudsql.backupRuns.list",
        "cloudsql.instances.get",
        "cloudsql.instances.restoreBackup",
      ])
    )
    error_message = "roadmapsPreProdDatabaseReset is declared in pre-prod with the four Cloud SQL restore/poll permissions alone (STY-309 S1)."
  }
  assert {
    condition     = length(module.images.writers) == 0 && length(module.images.readers) == 0
    error_message = "No one holds a standing grant on the promoted images (STY-255 S2)."
  }
}

run "audit_and_request_logs_filters_and_stage_one_defaults" {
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
    )
    error_message = "Bootstrap owns all five Data Access audit configs (STY-267 S3, D8)."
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
      && !strcontains(google_logging_log_view.platform_job_stdout.filter, " OR ")
    )
    error_message = "platform-job-stdout lives on _Default (global) with the exact flat unnested anchored filter for the seven platform jobs' stdout alone (STY-309 S2)."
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
  assert {
    condition = (
      google_logging_log_view_iam_binding.platform_job_stdout_readers.parent == "projects/example-project"
      && google_logging_log_view_iam_binding.platform_job_stdout_readers.location == "global"
      && google_logging_log_view_iam_binding.platform_job_stdout_readers.bucket == "_Default"
      && google_logging_log_view_iam_binding.platform_job_stdout_readers.name == "platform-job-stdout"
      && google_logging_log_view_iam_binding.platform_job_stdout_readers.role == "roles/logging.viewAccessor"
      && length(google_logging_log_view_iam_binding.platform_job_stdout_readers.members) == 0
    )
    error_message = "platform-job-stdout declares an empty authoritative roles/logging.viewAccessor binding so no unconditional standing reader persists (STY-309 S2)."
  }
}

run "stage_two_locks_audit_logs_at_730_days_with_project_lien" {
  command = plan

  override_data {
    target = data.google_project.this
    values = { number = "123" }
  }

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

run "prod_reuses_the_stack_under_its_own_names" {
  command = plan

  variables {
    environment = "prod"
  }

  assert {
    condition     = output.buckets["prod-state"] == "example-project-prod-state" && alltrue([for sa in google_service_account.this : startswith(sa.account_id, "prod-")])
    error_message = "prod's state bucket and accounts are named for prod."
  }
  assert {
    condition = (
      google_project_iam_custom_role.platform_job_runner.role_id == "roadmapsPlatformJobRunner"
      && google_project_iam_custom_role.execution_reader.role_id == "roadmapsExecutionReader"
      && google_logging_log_view.platform_job_stdout.name == "platform-job-stdout"
      && length(google_project_iam_custom_role.pre_prod_database_reset) == 0
    )
    error_message = "prod declares the split operator roles and platform-job-stdout view, and plans zero roadmapsPreProdDatabaseReset role (STY-309 S1, S2)."
  }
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

run "another_region_is_refused" {
  command = plan

  variables {
    region = "us-central1"
  }

  expect_failures = [var.region]
}
