# Three versioned, private, europe-west2 buckets (STY-119 D17, D26): this stack's own
# state, the `dev` stack's state, and the config bucket holding the private variables
# files. Google-managed encryption, never a customer-managed key (STY-119 D16).
#trivy:ignore:AVD-GCP-0066
resource "google_storage_bucket" "this" {
  for_each = local.buckets

  name                        = each.value
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false

  versioning {
    enabled = true
  }

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [google_project_service.this]
}

# infra-apply holds the `dev` stack's lock and state.
resource "google_storage_bucket_iam_member" "dev_state" {
  bucket = google_storage_bucket.this["dev-state"].name
  role   = "roles/storage.objectAdmin"
  member = local.sa_member["dev-infra-apply"]

  depends_on = [google_service_account.this]
}

# The config bucket: named people write it; infra-apply and policy-check only read
# `dev`'s variables file, never the bootstrap's (STY-119 D17), and policy-check its own
# evaluator too (below). policy-check's expectations, operator_bindings among them, sit
# in its trigger, which Cloud Build's readers can see.
resource "google_storage_bucket_iam_member" "config_writer" {
  for_each = toset(var.config_writers)

  bucket = google_storage_bucket.this["config"].name
  role   = "roles/storage.objectAdmin"
  member = each.value
}

resource "google_storage_bucket_iam_member" "config_reader" {
  for_each = toset(["dev-infra-apply", "dev-policy-checker"])

  bucket = google_storage_bucket.this["config"].name
  role   = "roles/storage.objectViewer"
  member = local.sa_member[each.value]

  condition {
    title      = "dev-variables-only"
    expression = "resource.name == \"projects/_/buckets/${local.buckets.config}/objects/${local.dev_variables_object}\""
  }

  depends_on = [google_service_account.this]
}

# policy-check's evaluator, which its trigger fetches and runs only once it matches the
# hash pinned in the trigger (policy-check.tf): that hash, not this bucket's IAM, is the
# integrity control, so an object replaced by anyone who writes the bucket fails the check
# closed (STY-162 D1). dev-policy-checker alone reads it, by a grant on this object alone;
# dev-infra-apply still reads `dev`'s variables file and nothing else (STY-162 D3).
resource "google_storage_bucket_object" "policy_check" {
  bucket       = google_storage_bucket.this["config"].name
  name         = local.policy_check_object
  content      = file(local.policy_check_source)
  content_type = "text/x-python"
}

resource "google_storage_bucket_iam_member" "policy_check_reader" {
  bucket = google_storage_bucket.this["config"].name
  role   = "roles/storage.objectViewer"
  member = local.sa_member["dev-policy-checker"]

  condition {
    title      = "policy-check-evaluator-only"
    expression = "resource.name == \"projects/_/buckets/${local.buckets.config}/objects/${local.policy_check_object}\""
  }

  depends_on = [google_service_account.this]
}
