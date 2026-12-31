# Bootstrap-owned secret containers (never storing any secret value in Terraform state)
# and authoritative IAM bindings for confidential secrets (`google-client-secret` and
# `platform-operator-output`, STY-312 S3, D4).
# Owning all four empty containers here means `<env>-infra-apply` never needs project-level
# `secretmanager.secrets.create` (which cannot be conditioned to secret names), while
# `pre-prod-infra-apply` holds conditional access solely on `platform-config` and
# `cloud-sql-server-ca` to manage their non-confidential versions and reader bindings
# — with zero `setIamPolicy` or `versions.access` on `google-client-secret` or
# `platform-operator-output`.

resource "google_secret_manager_secret" "this" {
  for_each = toset([
    "cloud-sql-server-ca",
    "google-client-secret",
    "platform-config",
    "platform-operator-output",
  ])

  project   = var.project_id
  secret_id = each.key

  replication {
    user_managed {
      replicas {
        location = var.region
      }
    }
  }

  depends_on = [google_project_service.this]
}

# The editor runtime alone reads `google-client-secret`.
resource "google_secret_manager_secret_iam_binding" "google_client_secret_readers" {
  secret_id = google_secret_manager_secret.this["google-client-secret"].id
  role      = "roles/secretmanager.secretAccessor"
  members   = [local.sa_member["editor-runtime"]]

  depends_on = [google_service_account.this]
}

# Platform operator commands write outputs and can never read one.
resource "google_secret_manager_secret_iam_binding" "platform_output_writer" {
  secret_id = google_secret_manager_secret.this["platform-operator-output"].id
  role      = "roles/secretmanager.secretVersionAdder"
  members   = [local.sa_member["platform"]]

  depends_on = [google_service_account.this]
}

# Scheduled unread-output clean-up destroys stale versions (> 12 h) without reading or
# adding any version (STY-267 D6, D8).
resource "google_secret_manager_secret_iam_binding" "platform_output_cleanup" {
  secret_id = google_secret_manager_secret.this["platform-operator-output"].id
  role      = local.custom_roles.output_cleanup
  members   = [local.sa_member["output-cleanup"]]

  depends_on = [
    google_service_account.this,
    google_project_iam_custom_role.output_cleanup,
  ]
}

# Authoritative empty bindings: nobody holds a standing right to read platform outputs
# (conditional time-limited operator grants remain untouched).
resource "google_secret_manager_secret_iam_binding" "no_platform_output_readers" {
  for_each = {
    output_reader   = local.custom_roles.output_reader
    accessor        = "roles/secretmanager.secretAccessor"
    version_manager = "roles/secretmanager.secretVersionManager"
  }

  secret_id = google_secret_manager_secret.this["platform-operator-output"].id
  role      = each.value
  members   = []

  depends_on = [google_project_iam_custom_role.output_reader]
}
