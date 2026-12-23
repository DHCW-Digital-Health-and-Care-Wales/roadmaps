locals {
  region = "europe-west2" # Every project's (ADR-021).

  # Where the runbook copies a verified image to (infra/bootstrap-env/registry.tf).
  image_repository = "${local.region}-docker.pkg.dev/${var.project_id}/roadmaps/roadmaps"

  # Where every workload mounts the database's certificate authority: the one `sslrootcert`
  # the API admits (STY-254 S2), which the service module mounts too.
  sql_ca_path = "/run/cloud-sql/server-ca.pem"

  # The accounts that log in to the database, each the member of one caller role
  # (ADR-015). infra/bootstrap-env/ creates the first three; database.tf the rest.
  service_accounts = {
    for name in ["editor-runtime", "public-runtime", "migrate", "platform", "purge"] :
    name => "pre-prod-${name}@${var.project_id}.iam.gserviceaccount.com"
  }
}
