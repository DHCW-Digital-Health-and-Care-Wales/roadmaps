# A Cloud Run service of one container, the shape `pre-prod` and `prod` take (STY-120,
# STY-121). It takes no further containers: a sidecar beside the production image is
# `dev`'s alone, defined in infra/envs/dev/ (ADR-018 EPC-023 amendments), so this module
# offers no input that could add one. The invoker check stays on, and only the members
# given hold the invoker role.

resource "google_cloud_run_v2_service" "this" {
  project              = var.project_id
  location             = var.region
  name                 = var.name
  invoker_iam_disabled = false

  template {
    service_account       = var.service_account
    execution_environment = "EXECUTION_ENVIRONMENT_GEN2"

    scaling {
      min_instance_count = 0
      max_instance_count = var.max_instances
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
      # (STY-118 D2).
      startup_probe {
        period_seconds    = 2
        failure_threshold = 30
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
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.this.name
  role     = "roles/run.invoker"
  members  = var.invokers
}
