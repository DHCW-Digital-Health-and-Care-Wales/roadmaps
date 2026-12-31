# The production image's migration and two services. Each waits for its image: api-migrate
# for migration_image, and both services for service_image, which variables.tf refuses
# without the other. The load balancer, the services' only way in, is in edge.tf, and the
# image's platform operator jobs are in platform-operator.tf.

locals {
  sql_ca = {
    secret  = google_secret_manager_secret.cloud_sql_ca.secret_id
    version = google_secret_manager_secret_version.cloud_sql_ca.version
  }

  # ROADMAPS_ENV is left out everywhere, which takes production's rules.
  services = {
    roadmaps = {
      service_account = local.service_accounts["editor-runtime"]
      host            = var.editor_host
      vpc = {
        network    = google_compute_network.this.id
        subnetwork = google_compute_subnetwork.this["editor"].id
        egress     = "PRIVATE_RANGES_ONLY"
      }
      env = {
        ROADMAPS_DATABASE_URL      = local.database_urls["editor-runtime"]
        ROADMAPS_EDITOR_ORIGIN     = var.editor_host == null ? null : "https://${var.editor_host}"
        ROADMAPS_ALLOWED_HOSTS     = var.editor_host
        ROADMAPS_GOOGLE_CLIENT_ID  = var.google_client_id
        ROADMAPS_GOOGLE_ALLOWED_HD = var.google_allowed_hd
      }
      secret_env = {
        ROADMAPS_GOOGLE_CLIENT_SECRET = {
          # Owned by `infra/bootstrap-env/` (STY-312 S3); never referenced through this stack's state.
          secret  = "google-client-secret"
          version = var.google_client_secret_version
        }
      }
    }
    # Public mode refuses to start beside any other ROADMAPS_ setting (STY-118 D3).
    roadmaps-public = {
      service_account = local.service_accounts["public-runtime"]
      host            = var.public_host
      vpc = {
        network    = google_compute_network.this.id
        subnetwork = google_compute_subnetwork.this["isolated"].id
        egress     = "ALL_TRAFFIC"
      }
      env = {
        ROADMAPS_SERVE_MODE    = "public"
        ROADMAPS_DATABASE_URL  = local.database_urls["public-runtime"]
        ROADMAPS_ALLOWED_HOSTS = var.public_host
      }
      secret_env = {}
    }
  }
}

module "service" {
  source   = "../../modules/cloud-run-service"
  for_each = { for name, service in local.services : name => service if var.service_image != null }

  project_id      = var.project_id
  region          = local.region
  name            = each.key
  service_account = each.value.service_account
  image           = var.service_image
  probe_host      = each.value.host
  env             = each.value.env
  secret_env      = each.value.secret_env
  sql_ca          = local.sql_ca
  vpc             = each.value.vpc

  invoker_iam_disabled = !local.temporary_iap
  invoker_members      = local.invoker_members

  # A revision starts only once its account can read its secrets and log in.
  # `google-client-secret` IAM and IAP audit logging are owned by `infra/bootstrap-env/`.
  depends_on = [
    google_secret_manager_secret_iam_binding.cloud_sql_ca_readers,
    google_project_iam_member.database_login,
  ]
}

# Brings the database to its image's latest revision: run it before any service takes that
# image. It runs its revisions in one transaction and tries its own connection for three
# minutes, so a failed run is read, not repeated.
resource "google_cloud_run_v2_job" "migrate" {
  count = var.migration_image == null ? 0 : 1

  name     = "api-migrate"
  location = local.region

  template {
    template {
      service_account       = local.service_accounts["migrate"]
      execution_environment = "EXECUTION_ENVIRONMENT_GEN2"
      max_retries           = 0
      # Up to 315 s to connect (STY-254), then the revisions.
      timeout = "1200s"

      vpc_access {
        egress = "ALL_TRAFFIC"
        network_interfaces {
          network    = google_compute_network.this.id
          subnetwork = google_compute_subnetwork.this["isolated"].id
        }
      }

      volumes {
        name = "cloud-sql-ca"
        secret {
          secret = local.sql_ca.secret
          items {
            version = local.sql_ca.version
            path    = basename(local.sql_ca_path)
          }
        }
      }

      containers {
        name    = "migrate"
        image   = var.migration_image
        command = ["python", "-m", "roadmaps_api.migrate"]

        env {
          name  = "ROADMAPS_MIGRATION_DATABASE_URL"
          value = local.database_urls["migrate"]
        }

        volume_mounts {
          name       = "cloud-sql-ca"
          mount_path = dirname(local.sql_ca_path)
        }

        resources {
          limits = {
            cpu    = "1"
            memory = "512Mi"
          }
        }
      }
    }
  }

  depends_on = [
    google_secret_manager_secret_iam_binding.cloud_sql_ca_readers,
    google_project_iam_member.database_login,
  ]
}
