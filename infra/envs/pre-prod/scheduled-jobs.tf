# Scheduled retention purge jobs (every 6 hours) and unread `platform-operator-output`
# clean-up job (every 12 hours), wired through the reusable `scheduled-job` module
# (STY-267 S1, S2, D5, D6).

# Grants the bootstrap-owned clean-up custom role (list/get/destroy only, zero access/add)
# on `platform-operator-output` alone. Does not conflict with `no_output_readers`, which
# binds other roles.
resource "google_secret_manager_secret_iam_binding" "output_cleanup" {
  count = var.purge_image == null ? 0 : 1

  secret_id = module.platform_operator[0].output_secret_id
  role      = local.output_cleanup_role
  members   = ["serviceAccount:${local.output_cleanup_service_account}"]
}

locals {
  scheduled_jobs = {
    roadmaps-purge-transactions = {
      description     = "Purges expired sign-in transactions (> 1 day) every 6 hours"
      schedule        = "0 */6 * * *"
      service_account = local.service_accounts["purge"]
      subnetwork      = google_compute_subnetwork.this["isolated"].id
      env             = { ROADMAPS_PURGE_DATABASE_URL = local.database_urls["purge"] }
      sql_ca          = local.sql_ca
    }
    roadmaps-purge-sessions = {
      description     = "Purges ended sessions (> 30 days) every 6 hours"
      schedule        = "15 */6 * * *"
      service_account = local.service_accounts["purge"]
      subnetwork      = google_compute_subnetwork.this["isolated"].id
      env             = { ROADMAPS_PURGE_DATABASE_URL = local.database_urls["purge"] }
      sql_ca          = local.sql_ca
    }
    roadmaps-purge-invitations = {
      description     = "Purges terminal invitations (> 90 days) every 6 hours"
      schedule        = "30 */6 * * *"
      service_account = local.service_accounts["purge"]
      subnetwork      = google_compute_subnetwork.this["isolated"].id
      env             = { ROADMAPS_PURGE_DATABASE_URL = local.database_urls["purge"] }
      sql_ca          = local.sql_ca
    }
    roadmaps-purge-operator-outputs = {
      description     = "Destroys unread platform-operator-output secret versions (> 12 hours) every 12 hours"
      schedule        = "0 */12 * * *"
      service_account = local.output_cleanup_service_account
      subnetwork      = one(module.platform_operator[*].subnet_id)
      env             = {}
      sql_ca          = null
    }
  }
}

module "scheduled_job" {
  source   = "../../modules/scheduled-job"
  for_each = { for name, job in local.scheduled_jobs : name => job if var.purge_image != null }

  project_id                = var.project_id
  region                    = local.region
  name                      = each.key
  description               = each.value.description
  image                     = var.purge_image
  command                   = ["/opt/roadmaps/venv/bin/python", "-I", "/opt/roadmaps/venv/bin/${each.key}"]
  service_account           = each.value.service_account
  scheduler_service_account = local.scheduler_service_account
  schedule                  = each.value.schedule
  vpc = {
    network    = google_compute_network.this.id
    subnetwork = each.value.subnetwork
  }
  env    = each.value.env
  sql_ca = each.value.sql_ca

  depends_on = [
    google_secret_manager_secret_iam_binding.readers,
    google_project_iam_member.database_login,
    google_secret_manager_secret_iam_binding.output_cleanup,
    module.platform_operator,
    terraform_data.org_policies_enforced,
  ]
}
