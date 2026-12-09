# `dev`: two ephemeral Cloud Run services, each reached through IAP alone, its four
# containers starting in order (STY-119 D7, D19, D29; STY-124's contract for dependents;
# STY-159): `roadmaps`, the editor, beside the mock sign-in, and `roadmaps-public`, the
# public read (`ROADMAPS_SERVE_MODE=public`, STY-163's contract), beside `dev-seed` and
# no mock. Terraform owns everything but the images, commands and arguments of each
# service's second container, `app` and `ingress`, which deploy-dev sets from the
# service's containers/<service>.json once it has verified their provenance (STY-119
# D22). Until then they run the placeholder (README.md).
# Each memory limit is the owner's floor above its container's measured peak plus 30%,
# and PostgreSQL's also exceeds its in-memory volume's size_limit (STY-126 D13);
# `roadmaps-public` starts on `roadmaps`'s, its sidecar seeding as `dev-oidc` does, until
# calibrated (runbook). At 0.5 vCPU, Cloud Run's validation accepts 128Mi to 1Gi per
# container.

locals {
  admin_database_url = "postgresql+psycopg://postgres:dev-superuser@127.0.0.1:5432/roadmaps"

  # Each service's settings, by mode. The ingress reads the app's, its cookie allow-list
  # and mode among them; public mode refuses to start beside any editor setting.
  service_settings = {
    editor = {
      sidecar = "dev-oidc"
      sidecar_env = {
        ROADMAPS_ENV                = "dev"
        ROADMAPS_EDITOR_ORIGIN      = local.editor_origin
        ROADMAPS_ADMIN_DATABASE_URL = local.admin_database_url
      }
      app_env = {
        ROADMAPS_ENV                 = "dev"
        ROADMAPS_EDITOR_ORIGIN       = local.editor_origin
        ROADMAPS_DATABASE_URL        = "postgresql+psycopg://roadmaps_app_login:roadmaps@127.0.0.1:5432/roadmaps"
        ROADMAPS_ALLOWED_HOSTS       = local.hosts.editor
        ROADMAPS_LOCAL_MOCK_OIDC_URL = "http://127.0.0.1:8001"
      }
    }
    public = {
      sidecar = "dev-seed"
      sidecar_env = {
        ROADMAPS_ENV                = "dev"
        ROADMAPS_ADMIN_DATABASE_URL = local.admin_database_url
      }
      app_env = {
        ROADMAPS_ENV           = "dev"
        ROADMAPS_SERVE_MODE    = "public"
        ROADMAPS_DATABASE_URL  = "postgresql+psycopg://roadmaps_site_reader_login:roadmaps@127.0.0.1:5432/roadmaps"
        ROADMAPS_ALLOWED_HOSTS = local.hosts.public
      }
    }
  }

  # The placeholder: Python's standard library answering 200, with no body, to every
  # GET and HEAD on the host and port its arguments give, and logging nothing, so the
  # first revision passes each probe without any API or mock code (README.md).
  placeholder_server = <<-PY
    import http.server, sys
    class Ok(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.send_header("Content-Length", "0")
            self.end_headers()
        do_HEAD = do_GET
        def log_message(self, *args):
            pass
    http.server.HTTPServer((sys.argv[1], int(sys.argv[2])), Ok).serve_forever()
  PY
}

# The editor's service, made before STY-159, keeps its state.
moved {
  from = google_cloud_run_v2_service.dev
  to   = google_cloud_run_v2_service.dev["editor"]
}

resource "google_cloud_run_v2_service" "dev" {
  for_each = local.services

  name                 = each.value
  location             = var.region
  ingress              = "INGRESS_TRAFFIC_ALL"
  iap_enabled          = true
  invoker_iam_disabled = false

  template {
    service_account       = local.service_accounts["dev-runtime"]
    execution_environment = "EXECUTION_ENVIRONMENT_GEN2"

    scaling {
      min_instance_count = 0
      max_instance_count = 1
    }

    volumes {
      name = "pgdata"
      empty_dir {
        medium     = "MEMORY"
        size_limit = "256Mi"
      }
    }

    # Stock PostgreSQL, its data in memory, gone with the instance. Like each sidecar, it
    # listens on the instance's interfaces, where Cloud Run's startup probe connects (it
    # did not reach loopback), while its clients reach it on loopback alone. Cloud Run
    # sends requests to the ingress's port and no other. It refuses every login from
    # off loopback, so its published passwords open nothing there (DEF-048).
    containers {
      name  = "postgres"
      image = "${local.docker_hub}/${local.containers[each.key].postgres}"
      args  = ["-c", "listen_addresses=0.0.0.0"]

      env {
        name  = "POSTGRES_PASSWORD"
        value = "dev-superuser"
      }
      env {
        name  = "POSTGRES_HOST_AUTH_METHOD"
        value = "reject"
      }
      env {
        name  = "POSTGRES_DB"
        value = "roadmaps"
      }

      resources {
        cpu_idle          = true
        startup_cpu_boost = true
        limits = {
          cpu    = "0.5"
          memory = "512Mi"
        }
      }

      volume_mounts {
        name       = "pgdata"
        mount_path = "/var/lib/postgresql"
      }

      startup_probe {
        period_seconds    = 2
        failure_threshold = 60
        tcp_socket {
          port = 5432
        }
      }
    }

    # Bootstraps, migrates and seeds the sidecar, then serves on port 8001, reached at
    # 127.0.0.1:8001: the mock sign-in as `dev-oidc` (STY-124's `dev_start`), or
    # `/health` alone as `dev-seed` (STY-163's `dev_start --seed-only`).
    containers {
      name       = local.service_settings[each.key].sidecar
      image      = "${local.docker_hub}/${local.containers[each.key].placeholder}"
      command    = ["python", "-c", local.placeholder_server]
      args       = ["0.0.0.0", "8001"]
      depends_on = ["postgres"]

      dynamic "env" {
        for_each = local.service_settings[each.key].sidecar_env
        content {
          name  = env.key
          value = env.value
        }
      }

      resources {
        cpu_idle          = true
        startup_cpu_boost = true
        limits = {
          cpu    = "0.5"
          memory = "160Mi"
        }
      }

      startup_probe {
        period_seconds    = 2
        failure_threshold = 60
        http_get {
          path = "/health"
          port = 8001
        }
      }
    }

    # The production image on port 8000, reached at 127.0.0.1:8000 (STY-118's sidecar
    # command, containers/<service>.json). Cloud Run's readiness probe sends no headers of
    # our choosing, so it would fail the API's Host allow-list: the startup probe, which
    # can, sending the service's own host, is its one HTTP probe (STY-118 D2).
    containers {
      name       = "app"
      image      = "${local.docker_hub}/${local.containers[each.key].placeholder}"
      command    = ["python", "-c", local.placeholder_server]
      args       = ["0.0.0.0", "8000"]
      depends_on = [local.service_settings[each.key].sidecar]

      dynamic "env" {
        for_each = local.service_settings[each.key].app_env
        content {
          name  = env.key
          value = env.value
        }
      }

      resources {
        cpu_idle          = true
        startup_cpu_boost = true
        limits = {
          cpu    = "0.5"
          memory = "256Mi"
        }
      }

      startup_probe {
        period_seconds    = 2
        failure_threshold = 30
        http_get {
          path = "/ready"
          port = 8000
          http_headers {
            name  = "Host"
            value = local.hosts[each.key]
          }
        }
      }
    }

    # The only container that takes requests: STY-124's ingress on 8080, which strips
    # IAP's identity and every cookie but the API's own, and every cookie in public mode
    # (STY-163).
    containers {
      name       = "ingress"
      image      = "${local.docker_hub}/${local.containers[each.key].placeholder}"
      command    = ["python", "-c", local.placeholder_server]
      args       = ["0.0.0.0", "8080"]
      depends_on = ["app"]

      ports {
        container_port = 8080
      }

      dynamic "env" {
        for_each = local.service_settings[each.key].app_env
        content {
          name  = env.key
          value = env.value
        }
      }

      resources {
        cpu_idle          = true
        startup_cpu_boost = true
        limits = {
          cpu    = "0.5"
          memory = "128Mi"
        }
      }

      startup_probe {
        period_seconds    = 2
        failure_threshold = 30
        tcp_socket {
          port = 8080
        }
      }
    }
  }

  lifecycle {
    # deploy-dev's, once it has verified their provenance (STY-119 D22), with the
    # commit it deployed as a label.
    ignore_changes = [
      template[0].containers[1].image,
      template[0].containers[1].command,
      template[0].containers[1].args,
      template[0].containers[2].image,
      template[0].containers[2].command,
      template[0].containers[2].args,
      template[0].containers[3].image,
      template[0].containers[3].command,
      template[0].containers[3].args,
      labels,
      template[0].labels,
      client,
      client_version,
    ]
  }

  depends_on = [terraform_data.org_policies_enforced]
}
