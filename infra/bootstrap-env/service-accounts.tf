# The environment's runtime and scheduled-job identities, each in its own project
# (EPC-023 F2) and with no key. This stack grants them nothing: the environment's stack
# grants each what its own resources need, beside those resources (STY-256, STY-267 D8).
resource "google_service_account" "this" {
  for_each = {
    editor-runtime = "Runs the editor and its API"
    public-runtime = "Runs the public read"
    migrate        = "Runs the database migrations"
    scheduler      = "Invokes the scheduled retention purge and clean-up jobs"
    output-cleanup = "Destroys unread platform operator outputs older than 12 hours"
  }

  account_id   = "${var.environment}-${each.key}"
  display_name = each.value

  depends_on = [google_project_service.this]
}

# Bootstrap-owned custom role for the scheduled unread-output clean-up job (STY-267 D6, D8).
# Never holds secretmanager.versions.access (cannot read outputs) or versions.add (cannot
# forge outputs). Bound to platform-operator-output alone in the environment stack.
resource "google_project_iam_custom_role" "output_cleanup" {
  project     = var.project_id
  role_id     = "roadmapsPlatformOutputCleaner"
  title       = "Roadmaps platform output cleaner"
  description = "Lists and destroys stale platform operator command outputs without reading or adding versions"
  permissions = [
    "secretmanager.versions.destroy",
    "secretmanager.versions.get",
    "secretmanager.versions.list",
  ]

  depends_on = [google_project_service.this]
}

# Reusable operator custom roles kept in the bootstrap trust boundary across both
# `pre-prod` and `prod` ahead of STY-268 PAM entitlements (ADR-019 STY-309 amendments;
# STY-309 D2). `roadmapsPlatformJobRunner` starts one platform job with overrides alone —
# never edits jobs, deletes executions, reads logs or touches secrets.
resource "google_project_iam_custom_role" "platform_job_runner" {
  project     = var.project_id
  role_id     = "roadmapsPlatformJobRunner"
  title       = "Roadmaps platform job runner"
  description = "Starts a platform operator Cloud Run job with overrides without editing jobs, deleting executions, or reading logs or secrets"
  permissions = [
    "run.jobs.get",
    "run.jobs.run",
    "run.jobs.runWithOverrides",
  ]

  depends_on = [google_project_service.this]
}

# Split from `roadmapsPlatformJobRunner` so execution polling can sit at project level if
# per-job binding does not cover executions without widening `run.jobs.run` to
# `api-migrate`, and reused by `pre-prod` reset operators beside `roles/run.invoker` on
# `api-migrate` alone (STY-309 D2).
resource "google_project_iam_custom_role" "execution_reader" {
  project     = var.project_id
  role_id     = "roadmapsExecutionReader"
  title       = "Roadmaps execution reader"
  description = "Reads and lists Cloud Run job executions without starting, editing or deleting jobs or executions"
  permissions = [
    "run.executions.get",
    "run.executions.list",
  ]

  depends_on = [google_project_service.this]
}

# `pre-prod`-only Cloud SQL restore role for clean-empty baseline resets before `dhcw` is
# created (ADR-019 STY-269 amendments; STY-309 D2). Never declared in `prod`. Holds the
# four restore/poll permissions alone (`cloudsql.instances.get` covers `operations.get`
# polling) — zero `run.jobs.*`, `cloudsql.users.*`, `cloudsql.instances.update`/Data API,
# `cloudsql.instances.delete` or `secretmanager.*`.
resource "google_project_iam_custom_role" "pre_prod_database_reset" {
  count = var.environment == "pre-prod" ? 1 : 0

  project     = var.project_id
  role_id     = "roadmapsPreProdDatabaseReset"
  title       = "Roadmaps pre-prod database reset"
  description = "Restores pre-prod Cloud SQL backups to the clean-empty baseline without changing users, settings or jobs"
  permissions = [
    "cloudsql.backupRuns.get",
    "cloudsql.backupRuns.list",
    "cloudsql.instances.get",
    "cloudsql.instances.restoreBackup",
  ]

  depends_on = [google_project_service.this]
}
