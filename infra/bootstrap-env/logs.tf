# Dedicated restricted log buckets, sinks, `_Default` exclusions and view IAM bindings
# owned by the bootstrap stack so the environment apply identity never holds
# `roles/logging.admin` (STY-267 D4, D5, D7, D8, D9).

locals {
  # One filter for both request-log sink and `_Default` exclusion, so callers' addresses
  # and sign-in callback `code`/`state` stay out of `_Default` (ADR-018, STY-120 D14).
  request_logs = "resource.type=\"http_load_balancer\" OR log_id(\"run.googleapis.com/requests\")"

  # `_Default` excludes Data Access alone; Admin Activity, System Event, Policy Denied and
  # application stdout remain in `_Required`/`_Default` and are copied into `audit-logs`.
  # This exact expression stays a standalone top-level OR branch of the sink (STY-260 D5).
  audit_data_access = "log_id(\"cloudaudit.googleapis.com/data_access\")"

  # All seven platform operator jobs; kept in lockstep with
  # `infra/modules/platform-operator/jobs.tf` and `infra/scripts/run_platform_job.py`
  # (asserted in both Terraform and Python tests; STY-309 S2).
  platform_jobs = [
    "roadmaps-create-tenant",
    "roadmaps-invite-admin",
    "roadmaps-revoke-invitation",
    "roadmaps-lookup-person",
    "roadmaps-disable-person",
    "roadmaps-enable-person",
    "roadmaps-remove-identity",
  ]

  # All four scheduled retention purge and unread-output clean-up jobs (STY-267).
  purge_jobs = [
    "roadmaps-purge-transactions",
    "roadmaps-purge-sessions",
    "roadmaps-purge-invitations",
    "roadmaps-purge-operator-outputs",
  ]

  # All seven platform operator jobs and all four scheduled purge/clean-up jobs.
  # `api-migrate` is omitted: it writes no security-audit events.
  audited_jobs = concat(local.platform_jobs, local.purge_jobs)

  # Flat, unnested anchored RE2 filter verified live on `_Default`: Cloud Logging refuses
  # parenthesised `AND (... OR ...)` view filters past nesting depth 1 (STY-309 D3).
  platform_job_stdout_filter = "log_id(\"run.googleapis.com/stdout\") AND resource.type=\"cloud_run_job\" AND resource.labels.location=\"${var.region}\" AND resource.labels.job_name=~\"^roadmaps-(${join("|", [for job in local.platform_jobs : trimprefix(job, "roadmaps-")])})$\""

  # Top-level OR branches only: in Cloud Logging filter syntax, OR binds tighter than AND,
  # so every compound branch is parenthesised whole (STY-260, STY-267 D7, D9).
  audit_sink_branches = [
    local.audit_data_access,
    "log_id(\"cloudaudit.googleapis.com/activity\")",
    "log_id(\"cloudaudit.googleapis.com/system_event\")",
    "log_id(\"cloudaudit.googleapis.com/policy\")",
    # API structured security events from `roadmaps` (stdout JSON only): `auth.*`, `authz.*`
    # (including `authz.refused` and `authz.unknown_permission`) and `platform.person_created`
    # (CHO-148, D9). `[.]` matches a literal dot in RE2 without backslash layering.
    "(resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"roadmaps\" AND resource.labels.location=\"${var.region}\" AND log_id(\"run.googleapis.com/stdout\") AND (jsonPayload.message=~\"^auth[.]\" OR jsonPayload.message=~\"^authz[.]\" OR jsonPayload.message=\"platform.person_created\"))",
    # Structured JSON stdout alone (never stderr) from all 7 platform operator jobs and
    # all 4 scheduled purge/clean-up jobs.
    "(resource.type=\"cloud_run_job\" AND resource.labels.location=\"${var.region}\" AND log_id(\"run.googleapis.com/stdout\") AND jsonPayload.message:* AND (${join(" OR ", [for job in local.audited_jobs : "resource.labels.job_name=\"${job}\""])}))",
  ]

  audit_sink_filter = join(" OR ", local.audit_sink_branches)
}

data "google_project" "this" {
  count      = var.lock_audit_logs ? 1 : 0
  project_id = var.project_id
}

# Two-step rollout (STY-267 D5): starts unlocked at 30 days (`lock_audit_logs = false`) for
# synthetic proof of every log class, then locks irreversibly at 730 days (`lock_audit_logs
# = true`). Depends on the project deletion lien so a failed lien creation leaves retention
# unlocked rather than locking the bucket without project-deletion protection.
resource "google_logging_project_bucket_config" "audit" {
  project        = var.project_id
  location       = var.region
  bucket_id      = "audit-logs"
  description    = "Security audit logs: Cloud Audit Logs, API auth/authz events and platform/purge job JSON stdout"
  retention_days = var.lock_audit_logs ? 730 : 30
  locked         = var.lock_audit_logs

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [
    google_project_service.this,
    google_resource_manager_lien.audit_logs,
  ]
}

resource "google_logging_project_sink" "audit" {
  project     = var.project_id
  name        = "audit-logs"
  destination = "logging.googleapis.com/${google_logging_project_bucket_config.audit.id}"
  filter      = local.audit_sink_filter
}

# A project's exclusions apply to `_Default` alone. Waits for the sink above, or a failed
# apply could leave Data Access entries going nowhere: Google never routes them again.
resource "google_logging_project_exclusion" "audit" {
  project     = var.project_id
  name        = "audit-logs"
  description = "In the audit-logs bucket instead"
  filter      = local.audit_data_access

  depends_on = [google_logging_project_sink.audit]
}

# Authoritative for unconditional `roles/logging.viewAccessor` on `_AllLogs`: the next
# apply removes any unconditional reader added by hand, while leaving conditional
# time-limited operator grants and other roles untouched.
resource "google_logging_log_view_iam_binding" "audit_readers" {
  parent   = "projects/${var.project_id}"
  location = google_logging_project_bucket_config.audit.location
  bucket   = google_logging_project_bucket_config.audit.bucket_id
  name     = "_AllLogs"
  role     = "roles/logging.viewAccessor"
  members  = var.audit_log_readers
}

# Protects the project from deletion while locked audit logs exist (STY-267 D5). Created
# before `audit-logs` locks above.
resource "google_resource_manager_lien" "audit_logs" {
  count = var.lock_audit_logs ? 1 : 0

  parent       = "projects/${data.google_project.this[0].number}"
  restrictions = ["resourcemanager.projects.delete"]
  origin       = "roadmaps-audit-logs"
  reason       = "Protects the 730-day locked audit-logs bucket from project deletion."

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [google_project_service.this]
}

# Raw request logs stay unlocked at 30 days (STY-267 D5).
resource "google_logging_project_bucket_config" "requests" {
  project        = var.project_id
  location       = var.region
  bucket_id      = "request-logs"
  description    = "Load balancer and Cloud Run request logs: callers' addresses and sign-in codes"
  retention_days = 30
  locked         = false

  depends_on = [google_project_service.this]
}

resource "google_logging_project_sink" "requests" {
  project     = var.project_id
  name        = "request-logs"
  destination = "logging.googleapis.com/${google_logging_project_bucket_config.requests.id}"
  filter      = local.request_logs
}

# Waits for the sink above, or a failed apply could leave request logs going nowhere:
# Google never routes them again (CHO-145).
resource "google_logging_project_exclusion" "requests" {
  project     = var.project_id
  name        = "request-logs"
  description = "In the request-logs bucket instead"
  filter      = local.request_logs

  depends_on = [google_logging_project_sink.requests]
}

# Authoritative for unconditional `roles/logging.viewAccessor` on `_AllLogs`, leaving
# conditional time-limited operator grants and other roles untouched.
resource "google_logging_log_view_iam_binding" "request_readers" {
  parent   = "projects/${var.project_id}"
  location = google_logging_project_bucket_config.requests.location
  bucket   = google_logging_project_bucket_config.requests.bucket_id
  name     = "_AllLogs"
  role     = "roles/logging.viewAccessor"
  members  = var.request_log_readers
}

# Scoped custom log view on GCP's built-in `_Default` bucket (`location = "global"`,
# referenced by name without managing `_Default` itself; STY-309 D3). Lets platform
# operators read their seven jobs' stdout alone via `roles/logging.viewAccessor`, never
# `_Required` (including `system_event` copies of `RunJob`), `request-logs`, `audit-logs`,
# `stderr`, `api-migrate`, scheduled purge jobs or API logs.
resource "google_logging_log_view" "platform_job_stdout" {
  parent      = "projects/${var.project_id}"
  location    = "global"
  bucket      = "_Default"
  name        = "platform-job-stdout"
  description = "Platform operator Cloud Run job stdout alone"
  filter      = local.platform_job_stdout_filter

  depends_on = [google_project_service.this]
}

# Authoritative for unconditional `roles/logging.viewAccessor` on `platform-job-stdout`:
# keeps standing readers empty while leaving conditional time-bound operator grants intact.
resource "google_logging_log_view_iam_binding" "platform_job_stdout_readers" {
  parent   = google_logging_log_view.platform_job_stdout.parent
  location = google_logging_log_view.platform_job_stdout.location
  bucket   = google_logging_log_view.platform_job_stdout.bucket
  name     = google_logging_log_view.platform_job_stdout.name
  role     = "roles/logging.viewAccessor"
  members  = []
}
