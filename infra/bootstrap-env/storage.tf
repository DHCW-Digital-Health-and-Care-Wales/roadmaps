locals {
  # Bucket names derive from the project's ID, so none is committed.
  buckets = {
    bootstrap-state            = "${var.project_id}-bootstrap-state"
    "${var.environment}-state" = "${var.project_id}-${var.environment}-state"
    config                     = "${var.project_id}-config"
  }

  env_variables_object = "${var.environment}.tfvars.json"
  policy_check_source  = "${path.module}/../bootstrap/policy-check/policy_check.py"
  policy_check_object  = "policy_check.py"
}

# Three versioned, private, europe-west2 buckets: this stack's own state beside
# infra/dns/'s (imported, since it holds them before this stack runs), the environment
# stack's state, and the private variables files. Google-managed encryption, never a
# customer-managed key (STY-121 D4).
#trivy:ignore:AVD-GCP-0066
resource "google_storage_bucket" "this" {
  for_each = local.buckets

  name                        = each.value
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  versioning {
    enabled = true
  }

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [google_project_service.this]
}

# policy-check's shared evaluator, uploaded by bootstrap-env and verified against its
# inline `filesha256` digest in the trigger before running (STY-162 D1, STY-312 S1).
resource "google_storage_bucket_object" "policy_check" {
  bucket       = google_storage_bucket.this["config"].name
  name         = local.policy_check_object
  content      = file(local.policy_check_source)
  content_type = "text/x-python"
}

resource "google_storage_bucket_iam_member" "policy_check_reader" {
  bucket = google_storage_bucket.this["config"].name
  role   = "roles/storage.objectViewer"
  member = local.sa_member["policy-checker"]

  condition {
    title      = "policy-check-evaluator-only"
    expression = "resource.name == \"projects/_/buckets/${local.buckets.config}/objects/${local.policy_check_object}\""
  }

  depends_on = [google_service_account.this]
}

# When temporary IAP is active, `<env>-policy-checker` reads `${var.environment}.tfvars.json`
# alone to verify `temporary_iap_members` without embedding private addresses in the trigger.
resource "google_storage_bucket_iam_member" "policy_check_config_reader" {
  count = var.app_deployed && length(var.iap_backends) > 0 ? 1 : 0

  bucket = google_storage_bucket.this["config"].name
  role   = "roles/storage.objectViewer"
  member = local.sa_member["policy-checker"]

  condition {
    title      = "env-variables-only"
    expression = "resource.name == \"projects/_/buckets/${local.buckets.config}/objects/${local.env_variables_object}\""
  }

  depends_on = [google_service_account.this]
}

# `pre-prod-infra-apply` holds state admin on `$PROJECT_ID-pre-prod-state` and read-only
# on `$PROJECT_ID-config/pre-prod.tfvars.json` alone — zero access to
# `$PROJECT_ID-bootstrap-state` (STY-312 S3).
resource "google_storage_bucket_iam_member" "pre_prod_infra_apply_state" {
  count = var.environment == "pre-prod" ? 1 : 0

  bucket = google_storage_bucket.this["pre-prod-state"].name
  role   = "roles/storage.objectAdmin"
  member = local.sa_member["infra-apply"]

  depends_on = [google_service_account.this]
}

resource "google_storage_bucket_iam_member" "pre_prod_infra_apply_config" {
  count = var.environment == "pre-prod" ? 1 : 0

  bucket = google_storage_bucket.this["config"].name
  role   = "roles/storage.objectViewer"
  member = local.sa_member["infra-apply"]

  condition {
    title      = "pre-prod-variables-only"
    expression = "resource.name == \"projects/_/buckets/${local.buckets.config}/objects/pre-prod.tfvars.json\""
  }

  depends_on = [google_service_account.this]
}

# `prod-infra-apply` holds object mutations strictly on the `dns/` prefix of
# `$PROJECT_ID-bootstrap-state` plus a separate list-only role (`storage.objects.list`)
# so Terraform's `gcs` backend can run `infra/dns/` with zero read or write access to
# `bootstrap/` state (STY-312 S3, S4).
resource "google_storage_bucket_iam_member" "prod_infra_apply_dns_state" {
  count = var.environment == "prod" ? 1 : 0

  bucket = google_storage_bucket.this["bootstrap-state"].name
  role   = "roles/storage.objectAdmin"
  member = local.sa_member["infra-apply"]

  condition {
    title      = "dns-state-prefix-only"
    expression = "resource.name.startsWith(\"projects/_/buckets/${local.buckets["bootstrap-state"]}/objects/dns/\")"
  }

  depends_on = [google_service_account.this]
}

resource "google_storage_bucket_iam_member" "prod_infra_apply_dns_state_list" {
  count = var.environment == "prod" ? 1 : 0

  bucket = google_storage_bucket.this["bootstrap-state"].name
  role   = local.custom_roles.dns_state_lister
  member = local.sa_member["infra-apply"]

  depends_on = [
    google_service_account.this,
    google_project_iam_custom_role.dns_state_lister,
  ]
}
