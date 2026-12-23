locals {
  # Bucket names derive from the project's ID, so none is committed.
  buckets = {
    bootstrap-state            = "${var.project_id}-bootstrap-state"
    "${var.environment}-state" = "${var.project_id}-${var.environment}-state"
    config                     = "${var.project_id}-config"
  }
}

# Three versioned, private, europe-west2 buckets: this stack's own state beside
# infra/dns/'s (imported, since it holds them before this stack runs), the environment
# stack's state, and the private variables files. This stack grants no one access to any:
# operators reach them through time-bound project roles. Google-managed encryption, never
# a customer-managed key (STY-121 D4).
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
