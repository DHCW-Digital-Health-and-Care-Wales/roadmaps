# One single-purpose Cloud Run v2 Job invoked on a fixed schedule by Cloud Scheduler
# under a dedicated scheduler service account granted `roles/run.invoker` on this job
# resource alone (zero `run.jobs.runWithOverrides`, STY-267 S1, S2, D5, D6).

resource "google_cloud_run_v2_job" "this" {
  project  = var.project_id
  location = var.region
  name     = var.name

  template {
    task_count  = 1
    parallelism = 1

    template {
      service_account       = var.service_account
      execution_environment = "EXECUTION_ENVIRONMENT_GEN2"
      max_retries           = 0
      timeout               = var.timeout

      vpc_access {
        egress = "ALL_TRAFFIC"
        network_interfaces {
          network    = var.vpc.network
          subnetwork = var.vpc.subnetwork
        }
      }

      dynamic "volumes" {
        for_each = var.sql_ca == null ? [] : [var.sql_ca]
        content {
          name = "cloud-sql-ca"
          secret {
            secret = volumes.value.secret
            items {
              version = volumes.value.version
              path    = "server-ca.pem"
            }
          }
        }
      }

      containers {
        name    = "job"
        image   = var.image
        command = var.command

        dynamic "env" {
          for_each = { for key in sort(keys(var.env)) : key => var.env[key] }
          content {
            name  = env.key
            value = env.value
          }
        }

        dynamic "volume_mounts" {
          for_each = var.sql_ca == null ? [] : [var.sql_ca]
          content {
            name       = "cloud-sql-ca"
            mount_path = "/run/cloud-sql"
          }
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
}

# Authoritative for `roles/run.invoker` on this job: only the scheduler account may invoke
# it unconditionally, and `roles/run.invoker` carries `run.jobs.run` without
# `run.jobs.runWithOverrides`.
resource "google_cloud_run_v2_job_iam_binding" "scheduler_invoker" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_job.this.name
  role     = "roles/run.invoker"
  members  = ["serviceAccount:${var.scheduler_service_account}"]
}

resource "google_cloud_scheduler_job" "this" {
  project          = var.project_id
  region           = var.region
  name             = var.name
  description      = var.description
  schedule         = var.schedule
  time_zone        = var.time_zone
  attempt_deadline = "180s"

  http_target {
    http_method = "POST"
    uri         = "https://run.googleapis.com/v2/projects/${var.project_id}/locations/${var.region}/jobs/${google_cloud_run_v2_job.this.name}:run"
    body        = base64encode("{}")

    headers = {
      "Content-Type" = "application/json"
    }

    oauth_token {
      service_account_email = var.scheduler_service_account
      scope                 = "https://www.googleapis.com/auth/cloud-platform"
    }
  }

  depends_on = [google_cloud_run_v2_job_iam_binding.scheduler_invoker]
}
