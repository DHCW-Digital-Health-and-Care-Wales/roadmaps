# The platform operator commands' jobs (ADR-019), with their subnet and secrets. All of it
# waits for platform_image, which variables.tf refuses without the settings it needs.
module "platform_operator" {
  source = "../../modules/platform-operator"
  count  = var.platform_image == null ? 0 : 1

  project_id        = var.project_id
  region            = local.region
  image             = var.platform_image
  service_account   = local.service_accounts["platform"]
  network           = google_compute_network.this.id
  subnet_cidr       = "10.10.0.128/26" # After the two in network.tf.
  sql_ca            = local.sql_ca
  database_url      = local.database_urls["platform"]
  editor_host       = var.editor_host
  google_allowed_hd = var.google_allowed_hd

  depends_on = [
    google_secret_manager_secret_iam_binding.cloud_sql_ca_readers,
    google_project_iam_member.database_login,
    terraform_data.org_policies_enforced,
  ]
}

# So that a plan shows a change to what the jobs read, which the secret's version hides.
output "platform_config" {
  description = "What the platform operator jobs' mounted file holds, none of it confidential; null before they exist."
  value       = one(module.platform_operator[*].config)
}
