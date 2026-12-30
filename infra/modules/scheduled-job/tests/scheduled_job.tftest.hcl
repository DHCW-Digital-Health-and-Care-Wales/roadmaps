# The reusable scheduled-job module with a mocked provider.
mock_provider "google" {}

variables {
  project_id                = "example-project"
  region                    = "europe-west2"
  name                      = "roadmaps-purge-transactions"
  description               = "Purges expired sign-in transactions"
  image                     = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  command                   = ["/opt/roadmaps/venv/bin/python", "-I", "/opt/roadmaps/venv/bin/roadmaps-purge-transactions"]
  service_account           = "pre-prod-purge@example-project.iam.gserviceaccount.com"
  scheduler_service_account = "pre-prod-scheduler@example-project.iam.gserviceaccount.com"
  schedule                  = "0 */6 * * *"
  vpc = {
    network    = "the network"
    subnetwork = "the isolated subnet"
  }
  env = {
    ROADMAPS_PURGE_DATABASE_URL = "the purge login"
  }
  sql_ca = {
    secret  = "cloud-sql-server-ca"
    version = "3"
  }
}

run "database_scheduled_job_wires_isolated_job_invoker_and_scheduler" {
  command = plan

  assert {
    condition = (
      google_cloud_run_v2_job.this.template[0].task_count == 1
      && google_cloud_run_v2_job.this.template[0].parallelism == 1
      && google_cloud_run_v2_job.this.template[0].template[0].max_retries == 0
      && google_cloud_run_v2_job.this.template[0].template[0].execution_environment == "EXECUTION_ENVIRONMENT_GEN2"
      && google_cloud_run_v2_job.this.template[0].template[0].service_account == "pre-prod-purge@example-project.iam.gserviceaccount.com"
      && [for v in google_cloud_run_v2_job.this.template[0].template[0].vpc_access : "${v.egress} ${v.network_interfaces[0].subnetwork}"] == ["ALL_TRAFFIC the isolated subnet"]
    )
    error_message = "Runs once in Gen2 with zero retries and ALL_TRAFFIC on its subnet (STY-267 S1)."
  }
  assert {
    condition = (
      google_cloud_run_v2_job.this.template[0].template[0].containers[0].command == tolist(["/opt/roadmaps/venv/bin/python", "-I", "/opt/roadmaps/venv/bin/roadmaps-purge-transactions"])
      && length(coalesce(google_cloud_run_v2_job.this.template[0].template[0].containers[0].args, [])) == 0
      && { for e in google_cloud_run_v2_job.this.template[0].template[0].containers[0].env : e.name => e.value } == { ROADMAPS_PURGE_DATABASE_URL = "the purge login" }
    )
    error_message = "Fixes the isolated command with no args and only the declared env."
  }
  assert {
    condition = (
      "${google_cloud_run_v2_job.this.template[0].template[0].containers[0].volume_mounts[0].mount_path}/${google_cloud_run_v2_job.this.template[0].template[0].volumes[0].secret[0].items[0].path}" == "/run/cloud-sql/server-ca.pem"
      && google_cloud_run_v2_job.this.template[0].template[0].volumes[0].secret[0].secret == "cloud-sql-server-ca"
      && google_cloud_run_v2_job.this.template[0].template[0].volumes[0].secret[0].items[0].version == "3"
    )
    error_message = "Mounts the pinned Cloud SQL CA secret where the API expects it."
  }
  assert {
    condition = (
      google_cloud_run_v2_job_iam_binding.scheduler_invoker.role == "roles/run.invoker"
      && google_cloud_run_v2_job_iam_binding.scheduler_invoker.members == toset(["serviceAccount:pre-prod-scheduler@example-project.iam.gserviceaccount.com"])
      && google_cloud_scheduler_job.this.schedule == "0 */6 * * *"
      && google_cloud_scheduler_job.this.http_target[0].http_method == "POST"
      && google_cloud_scheduler_job.this.http_target[0].uri == "https://run.googleapis.com/v2/projects/example-project/locations/europe-west2/jobs/roadmaps-purge-transactions:run"
      && google_cloud_scheduler_job.this.http_target[0].oauth_token[0].service_account_email == "pre-prod-scheduler@example-project.iam.gserviceaccount.com"
    )
    error_message = "Grants roles/run.invoker on this job alone and invokes its v2 :run endpoint under the scheduler account."
  }
}

run "database_free_scheduled_job_mounts_no_secret_and_sets_no_env" {
  command = plan

  variables {
    name            = "roadmaps-purge-operator-outputs"
    command         = ["/opt/roadmaps/venv/bin/python", "-I", "/opt/roadmaps/venv/bin/roadmaps-purge-operator-outputs"]
    service_account = "pre-prod-output-cleanup@example-project.iam.gserviceaccount.com"
    schedule        = "0 */12 * * *"
    env             = {}
    sql_ca          = null
  }

  assert {
    condition = (
      length(google_cloud_run_v2_job.this.template[0].template[0].volumes) == 0
      && length(google_cloud_run_v2_job.this.template[0].template[0].containers[0].volume_mounts) == 0
      && length(google_cloud_run_v2_job.this.template[0].template[0].containers[0].env) == 0
    )
    error_message = "A database-free clean-up job carries no SQL CA mount and no environment variables (STY-267 S2)."
  }
}

run "foreign_project_image_is_refused" {
  command = plan

  variables {
    image = "europe-west2-docker.pkg.dev/other-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  }

  expect_failures = [var.image]
}

run "tagged_image_is_refused" {
  command = plan

  variables {
    image = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps:latest"
  }

  expect_failures = [var.image]
}

run "unpinned_sql_ca_version_is_refused" {
  command = plan

  variables {
    sql_ca = { secret = "cloud-sql-server-ca", version = "latest" }
  }

  expect_failures = [var.sql_ca]
}

run "non_london_region_is_refused" {
  command = plan

  variables {
    region = "us-central1"
  }

  expect_failures = [var.region]
}

run "malformed_schedule_is_refused" {
  command = plan

  variables {
    schedule = "every 6 hours"
  }

  expect_failures = [var.schedule]
}
