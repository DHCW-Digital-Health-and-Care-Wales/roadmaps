# The platform operator commands (ADR-019), each a job of its own, so a right to start one
# starts no other. Whoever may start a job may override its arguments, environment, task count
# and timeout, never its image, command or mounted files, so a job sets no environment and no
# arguments of its own: the command refuses more than one task, and any variable Cloud Run and
# the image do not set (apps/api/src/roadmaps_api/platform/launch.py).

resource "google_cloud_run_v2_job" "this" {
  for_each = toset([
    "roadmaps-create-tenant",
    "roadmaps-invite-admin",
    "roadmaps-revoke-invitation",
    "roadmaps-lookup-person",
    "roadmaps-disable-person",
    "roadmaps-enable-person",
    "roadmaps-remove-identity",
  ])

  project  = var.project_id
  location = var.region
  name     = each.key

  template {
    task_count  = 1
    parallelism = 1

    template {
      service_account       = var.service_account
      execution_environment = "EXECUTION_ENVIRONMENT_GEN2"
      # A failed command may have committed, so an operator reads it before running another.
      max_retries = 0
      # Up to 315 s to connect (STY-254), then one transaction.
      timeout = "600s"

      vpc_access {
        egress = "ALL_TRAFFIC"
        network_interfaces {
          network    = var.network
          subnetwork = google_compute_subnetwork.this.id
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

      volumes {
        name = "platform-config"
        secret {
          secret = google_secret_manager_secret.this["platform-config"].secret_id
          items {
            version = google_secret_manager_secret_version.config.version
            path    = "platform.json"
          }
        }
      }

      containers {
        name    = "command"
        image   = var.image
        command = ["/opt/roadmaps/venv/bin/python", "-I", "/opt/roadmaps/venv/bin/${each.key}"]

        # /run/cloud-sql/server-ca.pem, the one `sslrootcert` the API admits (STY-254 S2).
        volume_mounts {
          name       = "cloud-sql-ca"
          mount_path = "/run/cloud-sql"
        }

        # /run/roadmaps/platform.json, the one file a command reads.
        volume_mounts {
          name       = "platform-config"
          mount_path = "/run/roadmaps"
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

  # Cloud Run takes a job only once its account can read what it mounts. The rest is what a
  # run needs, and who may not read its output. It also comes first so that it goes last:
  # the jobs' deletion protection then stops an apply that would remove them all, before it
  # removes any of this.
  depends_on = [
    google_secret_manager_secret_iam_binding.config_reader,
    google_secret_manager_secret_iam_binding.output_writer,
    google_secret_manager_secret_iam_binding.no_output_readers,
    google_compute_route.secret_manager,
    google_compute_firewall.secret_manager,
    google_dns_record_set.secret_manager,
  ]
}
