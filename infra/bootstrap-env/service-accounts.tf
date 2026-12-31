# The environment's runtime, operational, guard-rail and bounded-apply identities, each
# in its own project (EPC-023 F2) with zero service account keys. `platform` and `purge`
# live here beside the other workload accounts so bootstrap-env can bind secret IAM and
# `<env>-infra-apply`'s per-SA `serviceAccountUser` grants cleanly in both pre-prod and
# prod (STY-312 S3).

locals {
  service_account_descriptions = {
    editor-runtime = "Runs the editor and its API"
    public-runtime = "Runs the public read"
    migrate        = "Runs the database migrations"
    platform       = "Runs the platform operator commands"
    purge          = "Runs the retention purges"
    scheduler      = "Invokes the scheduled retention purge and clean-up jobs"
    output-cleanup = "Destroys unread platform operator outputs older than 12 hours"
    policy-checker = "Runs the scheduled policy-check guard rail"
    infra-apply    = "Runs bounded Terraform applies for ${var.environment}"
  }

  # Workload accounts attached to Cloud Run services/jobs and Cloud Scheduler.
  workload_accounts = [
    "editor-runtime",
    "public-runtime",
    "migrate",
    "platform",
    "purge",
    "output-cleanup",
    "scheduler",
  ]

  database_login_accounts = [
    "editor-runtime",
    "public-runtime",
    "migrate",
    "platform",
    "purge",
  ]

  # Named from var.project_id so keys are known at plan time.
  sa_email  = { for k in keys(local.service_account_descriptions) : k => "${var.environment}-${k}@${var.project_id}.iam.gserviceaccount.com" }
  sa_member = { for k, email in local.sa_email : k => "serviceAccount:${email}" }

  custom_roles = {
    output_cleanup             = "projects/${var.project_id}/roles/roadmapsPlatformOutputCleaner"
    output_reader              = "projects/${var.project_id}/roles/roadmapsPlatformOutputReader"
    platform_job_runner        = "projects/${var.project_id}/roles/roadmapsPlatformJobRunner"
    execution_reader           = "projects/${var.project_id}/roles/roadmapsExecutionReader"
    pre_prod_database_reset    = "projects/${var.project_id}/roles/roadmapsPreProdDatabaseReset"
    infra_apply_impersonator   = "projects/${var.project_id}/roles/roadmapsInfraApplyImpersonator"
    infra_apply_cloud_sql      = "projects/${var.project_id}/roles/roadmapsInfraApplyCloudSql"
    infra_apply_secret_manager = "projects/${var.project_id}/roles/roadmapsInfraApplySecretManager"
    dns_state_lister           = "projects/${var.project_id}/roles/roadmapsDnsStateLister"
  }

  # Predefined read-only roles for `<env>-policy-checker` (STY-312 S1): GA `roles/iap.viewer`
  # replaces any TESTING custom role, and policy-check asserts its exact 10-permission set.
  policy_checker_roles = [
    "roles/iam.securityReviewer",
    "roles/iap.viewer",
    "roles/cloudbuild.builds.viewer",
    "roles/run.viewer",
    "roles/orgpolicy.policyViewer",
    "roles/compute.viewer",
    "roles/pubsub.viewer",
    "roles/logging.logWriter",
  ]

  # Unconditional project roles for `<env>-infra-apply` (STY-312 S3):
  # - `prod-infra-apply` holds zero `projectIamAdmin` and zero `roleAdmin` from day 1,
  #   scoped solely to bounded `infra/dns/` re-applies until STY-121.
  # - `pre-prod-infra-apply` excludes `roles/cloudsql.admin` (uses custom role without
  #   `restoreBackup`/deletes), `roles/secretmanager.admin` (uses conditional custom role
  #   scoped to `platform-config` and `cloud-sql-server-ca`), `roles/logging.admin` and
  #   `roles/iam.serviceAccountAdmin`. Interim `roles/iam.roleAdmin` and conditional
  #   `roles/resourcemanager.projectIamAdmin` below drop in STY-268 once remaining IAM
  #   and custom roles consolidate here.
  infra_apply_project_roles = var.environment == "pre-prod" ? concat(
    [
      local.custom_roles.infra_apply_cloud_sql,
      "roles/orgpolicy.policyViewer",
      "roles/serviceusage.serviceUsageConsumer",
      "roles/compute.networkAdmin",
      "roles/compute.securityAdmin",
      "roles/compute.loadBalancerAdmin",
      "roles/certificatemanager.owner",
      "roles/dns.admin",
      "roles/run.admin",
      "roles/cloudscheduler.admin",
      # Interim until STY-268 consolidates remaining IAM/custom-role resources here.
      "roles/iam.roleAdmin",
    ],
    length(var.iap_backends) > 0 ? ["roles/iap.admin"] : [],
    ) : [
    "roles/dns.admin",
    "roles/orgpolicy.policyViewer",
    "roles/serviceusage.serviceUsageConsumer",
  ]

  # Advisory `hasOnly([...])` allow-list condition for `pre-prod-infra-apply`'s interim
  # `roles/resourcemanager.projectIamAdmin` (<= 10 constant predefined roles, zero custom
  # roles; drops completely in STY-268).
  pre_prod_project_iam_advisory_roles = ["roles/cloudsql.instanceUser"]
}

resource "google_service_account" "this" {
  for_each = local.service_account_descriptions

  account_id   = "${var.environment}-${each.key}"
  display_name = each.value

  depends_on = [google_project_service.this]
}

# ---------------------------------------------------------------------------
# Bootstrap-owned custom roles
# ---------------------------------------------------------------------------

# Scheduled unread-output clean-up job (STY-267 D6, D8). Never holds versions.access
# (cannot read outputs) or versions.add (cannot forge outputs).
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

# Moved from infra/modules/platform-operator/ in STY-312 S3 alongside platform-operator-output
# ownership. Granted to operators with a time limit alone; cannot add versions.
resource "google_project_iam_custom_role" "output_reader" {
  project     = var.project_id
  role_id     = "roadmapsPlatformOutputReader"
  title       = "Roadmaps platform output reader"
  description = "Lists, reads and destroys the platform operator commands' outputs"
  permissions = [
    "secretmanager.versions.access",
    "secretmanager.versions.destroy",
    "secretmanager.versions.get",
    "secretmanager.versions.list",
  ]

  depends_on = [google_project_service.this]
}

# Reusable operator custom roles kept in the bootstrap trust boundary across both
# `pre-prod` and `prod` ahead of STY-268 PAM entitlements (ADR-019 STY-309 amendments;
# STY-309 D2).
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
# created (ADR-019 STY-269 amendments; STY-309 D2). Never declared in `prod`.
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

# Narrower than `roles/iam.serviceAccountTokenCreator` (which also permits signing JWTs/
# blobs and ID tokens): holds `iam.serviceAccounts.getAccessToken` alone, granted only
# via time-limited <=2h conditional bindings (and PAM in STY-268) from an isolated host
# (STY-312 S3, D4).
resource "google_project_iam_custom_role" "infra_apply_impersonator" {
  project     = var.project_id
  role_id     = "roadmapsInfraApplyImpersonator"
  title       = "Roadmaps infra-apply impersonator"
  description = "Mints short-lived OAuth access tokens for bounded Terraform apply without signing permissions"
  permissions = [
    "iam.serviceAccounts.getAccessToken",
  ]

  depends_on = [google_project_service.this]
}

# Bounded Cloud SQL role for `pre-prod-infra-apply` (STY-312 S3, D4): manages the
# instance, database and IAM logins while excluding `restoreBackup`, `backupRuns.delete`,
# `instances.delete`, `backupRuns.get`, `instances.clone` and `instances.export`.
resource "google_project_iam_custom_role" "infra_apply_cloud_sql" {
  count = var.environment == "pre-prod" ? 1 : 0

  project     = var.project_id
  role_id     = "roadmapsInfraApplyCloudSql"
  title       = "Roadmaps infra-apply Cloud SQL"
  description = "Manages Cloud SQL configuration and users without backup restore, export, clone or deletion rights"
  permissions = [
    "cloudsql.databases.create",
    "cloudsql.databases.delete",
    "cloudsql.databases.get",
    "cloudsql.databases.list",
    "cloudsql.databases.update",
    "cloudsql.instances.create",
    "cloudsql.instances.get",
    "cloudsql.instances.list",
    "cloudsql.instances.update",
    "cloudsql.sslCerts.get",
    "cloudsql.sslCerts.list",
    "cloudsql.users.create",
    "cloudsql.users.delete",
    "cloudsql.users.get",
    "cloudsql.users.list",
    "cloudsql.users.update",
  ]

  depends_on = [google_project_service.this]
}

# Bounded Secret Manager role for `pre-prod-infra-apply` (STY-312 S3, D4): bound only
# under an IAM condition matching `platform-config` and `cloud-sql-server-ca`, giving
# zero access or IAM mutation rights on `google-client-secret` or `platform-operator-output`.
resource "google_project_iam_custom_role" "infra_apply_secret_manager" {
  count = var.environment == "pre-prod" ? 1 : 0

  project     = var.project_id
  role_id     = "roadmapsInfraApplySecretManager"
  title       = "Roadmaps infra-apply Secret Manager"
  description = "Manages non-confidential platform-config and cloud-sql-server-ca versions and readers when conditioned to those two secrets"
  permissions = [
    "secretmanager.secrets.get",
    "secretmanager.secrets.getIamPolicy",
    "secretmanager.secrets.setIamPolicy",
    "secretmanager.secrets.update",
    "secretmanager.versions.access",
    "secretmanager.versions.add",
    "secretmanager.versions.destroy",
    "secretmanager.versions.get",
    "secretmanager.versions.list",
  ]

  depends_on = [google_project_service.this]
}

# Separate list-only role for `prod-infra-apply` on `$PROJECT_ID-bootstrap-state` so
# Terraform's GCS backend can list under prefix `dns` without any `storage.objects.get`
# or mutation right on `bootstrap/` state (STY-312 S3, S4).
resource "google_project_iam_custom_role" "dns_state_lister" {
  count = var.environment == "prod" ? 1 : 0

  project     = var.project_id
  role_id     = "roadmapsDnsStateLister"
  title       = "Roadmaps DNS state lister"
  description = "Lists objects in the bootstrap state bucket without reading or writing object contents"
  permissions = [
    "storage.objects.list",
  ]

  depends_on = [google_project_service.this]
}

# ---------------------------------------------------------------------------
# Project and per-SA IAM grants for policy-checker and infra-apply
# ---------------------------------------------------------------------------

resource "google_project_iam_member" "policy_checker" {
  for_each = toset(local.policy_checker_roles)

  project = var.project_id
  role    = each.value
  member  = local.sa_member["policy-checker"]

  depends_on = [google_service_account.this]
}

resource "google_project_iam_member" "infra_apply" {
  for_each = toset(local.infra_apply_project_roles)

  project = var.project_id
  role    = each.value
  member  = local.sa_member["infra-apply"]

  depends_on = [
    google_service_account.this,
    google_project_iam_custom_role.infra_apply_cloud_sql,
  ]
}

# Scoped strictly to `platform-config` and `cloud-sql-server-ca` (zero access to
# `google-client-secret` or `platform-operator-output`, STY-312 S3).
resource "google_project_iam_member" "pre_prod_infra_apply_secrets" {
  count = var.environment == "pre-prod" ? 1 : 0

  project = var.project_id
  role    = local.custom_roles.infra_apply_secret_manager
  member  = local.sa_member["infra-apply"]

  condition {
    title       = "platform-config-and-sql-ca-only"
    description = "Limits pre-prod-infra-apply Secret Manager access to platform-config and cloud-sql-server-ca alone."
    expression  = "resource.name == \"projects/${data.google_project.this.number}/secrets/platform-config\" || resource.name.startsWith(\"projects/${data.google_project.this.number}/secrets/platform-config/\") || resource.name == \"projects/${data.google_project.this.number}/secrets/cloud-sql-server-ca\" || resource.name.startsWith(\"projects/${data.google_project.this.number}/secrets/cloud-sql-server-ca/\")"
  }

  depends_on = [
    google_service_account.this,
    google_project_iam_custom_role.infra_apply_secret_manager,
  ]
}

# Interim `roles/resourcemanager.projectIamAdmin` for `pre-prod-infra-apply` with an
# advisory `hasOnly([...])` allow-list condition (<= 10 constant predefined roles, zero
# custom roles while `roleAdmin` is held). Drops in STY-268 when remaining IAM moves into
# `infra/bootstrap-env/`; airtight `restoreBackup` and secret-IAM bounds take full effect
# once STY-268 drops both interim roles (STY-312 S3, D4, TM-63).
resource "google_project_iam_member" "pre_prod_infra_apply_interim_iam" {
  count = var.environment == "pre-prod" ? 1 : 0

  project = var.project_id
  role    = "roles/resourcemanager.projectIamAdmin"
  member  = local.sa_member["infra-apply"]

  condition {
    title       = "interim-pre-prod-advisory-role-allowlist"
    description = "Advisory interim grant allow-list for pre-prod-infra-apply until STY-268 drops projectIamAdmin and roleAdmin."
    expression  = "api.getAttribute('iam.googleapis.com/modifiedGrantsByRole', []).hasOnly([${join(", ", [for r in local.pre_prod_project_iam_advisory_roles : "'${r}'"])}])"
  }

  depends_on = [google_service_account.this]
}

# Per-SA `serviceAccountUser` on the 7 workload accounts alone in `pre-prod` (zero grant
# on `policy-checker` or `infra-apply`, and zero in `prod`).
resource "google_service_account_iam_member" "pre_prod_infra_apply_workload_act_as" {
  for_each = var.environment == "pre-prod" ? toset(local.workload_accounts) : toset([])

  service_account_id = google_service_account.this[each.key].name
  role               = "roles/iam.serviceAccountUser"
  member             = local.sa_member["infra-apply"]

  depends_on = [google_service_account.this]
}
