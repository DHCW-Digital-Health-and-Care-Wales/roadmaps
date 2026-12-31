# Bootstrap-owned secret containers and authoritative IAM bindings for confidential
# secrets (`google-client-secret` and `platform-operator-output`, STY-312 S3, D4).
# Neither secret stores any version value in Terraform state: operators add OAuth client
# secret versions out of band, and platform operator jobs add output versions at runtime.
# Owning these containers and IAM bindings here removes any need for `<env>-infra-apply`
# to hold `secretmanager.secrets.setIamPolicy` or `versions.access` on either secret.

resource "google_secret_manager_secret" "this" {
  for_each = toset(["google-client-secret", "platform-operator-output"])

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
