# A Cloud Run service of one container, the shape `pre-prod` and `prod` take (STY-256,
# STY-121). It takes no further containers: a sidecar beside the production image is
# `dev`'s alone, defined in infra/envs/dev/ (ADR-018 EPC-023 amendments), so this module
# offers no input that could add one.
#
# Ingress and the disabled run.app address keep the load balancer as the only way in
# (ADR-021). Normally Cloud Run skips the invoker check so no allUsers grant is
# needed. While pre-prod uses IAP, Cloud Run checks that the agent invokes it.

resource "google_cloud_run_v2_service" "this" {
  project              = var.project_id
  location             = var.region
  name                 = var.name
  ingress              = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"
  default_uri_disabled = true
  invoker_iam_disabled = var.invoker_iam_disabled

  template {
    service_account       = var.service_account
    execution_environment = "EXECUTION_ENVIRONMENT_GEN2"

    scaling {
      min_instance_count = 0
      max_instance_count = var.max_instances
    }

    vpc_access {
      egress = var.vpc.egress
      network_interfaces {
        network    = var.vpc.network
        subnetwork = var.vpc.subnetwork
      }
    }

    volumes {
      name = "cloud-sql-ca"
      secret {
        secret = var.sql_ca.secret
        items {
          version = var.sql_ca.version
          path    = "server-ca.pem"
        }
      }
    }

    containers {
      name  = "app"
      image = var.image

      ports {
        container_port = var.port
      }

      dynamic "env" {
        for_each = var.env
        content {
          name  = env.key
          value = env.value
        }
      }

      dynamic "env" {
        for_each = var.secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = env.value.secret
              version = env.value.version
            }
          }
        }
      }

      # /run/cloud-sql/server-ca.pem, the one `sslrootcert` the API admits (STY-254 S2).
      volume_mounts {
        name       = "cloud-sql-ca"
        mount_path = "/run/cloud-sql"
      }

      resources {
        cpu_idle          = true
        startup_cpu_boost = true
        limits = {
          cpu    = var.cpu
          memory = var.memory
        }
      }

      # Cloud Run's readiness probe sends no headers of our choosing, so it would fail
      # the API's Host allow-list: the startup probe, which can, is the one HTTP probe
      # (STY-118 D2). It allows the four minutes Cloud Run does at most, since a new
      # instance's network can take over a minute to connect, and each try outlasts the
      # 2 s /ready allows its own check.
      startup_probe {
        timeout_seconds   = 3
        period_seconds    = 5
        failure_threshold = 48
        http_get {
          path = "/ready"
          port = var.port
          http_headers {
            name  = "Host"
            value = var.probe_host
          }
        }
      }
    }
  }
}

resource "google_cloud_run_v2_service_iam_binding" "invoker" {
  count = var.invoker_iam_disabled ? 0 : 1

  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.this.name
  role     = "roles/run.invoker"
  members  = var.invoker_members
}
