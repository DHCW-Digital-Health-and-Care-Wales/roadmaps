# The platform operator jobs with a mocked provider, and the IDs Google would give.
mock_provider "google" {}

variables {
  project_id        = "example-project"
  region            = "europe-west2"
  image             = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  service_account   = "platform@example-project.iam.gserviceaccount.com"
  network           = "the network"
  subnet_cidr       = "10.0.0.0/26"
  sql_ca            = { secret = "server-ca", version = "3" }
  database_url      = "the platform login"
  editor_host       = "editor.example"
  google_allowed_hd = "example.com"
}

override_resource {
  target          = google_compute_subnetwork.this
  override_during = plan
  values          = { id = "the platform subnet" }
}
override_resource {
  target          = google_secret_manager_secret_version.config
  override_during = plan
  values          = { version = "7" }
}
override_resource {
  target          = google_project_iam_custom_role.output_reader
  override_during = plan
  values          = { id = "projects/example-project/roles/roadmapsPlatformOutputReader" }
}

run "each_job_is_one_command_that_nothing_can_be_added_to" {
  command = plan

  assert {
    condition = alltrue([
      for name, job in google_cloud_run_v2_job.this : one([
        for c in job.template[0].template[0].containers :
        c.command == tolist(["/opt/roadmaps/venv/bin/python", "-I", "/opt/roadmaps/venv/bin/${name}"])
        && length(coalesce(c.args, [])) == 0 && length(c.env) == 0
      ])
    ])
    error_message = "Each job runs its own command isolated, with no arguments or environment of its own (ADR-019)."
  }
  assert {
    condition = length(google_cloud_run_v2_job.this) == 7 && length(setsubtract(
      keys(google_cloud_run_v2_job.this),
      flatten(regexall("(?m)^(roadmaps-[a-z-]+) = \"roadmaps_api[.]platform[.]", file("${path.module}/../../../apps/api/pyproject.toml"))),
    )) == 0
    error_message = "All seven commands have a job, and each is a platform operator command the image holds."
  }
}

run "a_job_runs_once_as_the_platform_account_from_its_own_subnet" {
  command = plan

  assert {
    condition = alltrue([
      for job in google_cloud_run_v2_job.this :
      [job.template[0].task_count, job.template[0].parallelism, job.template[0].template[0].max_retries] == [1, 1, 0]
    ])
    error_message = "A command that may have committed is never run again by itself."
  }
  assert {
    condition = alltrue([
      for job in google_cloud_run_v2_job.this :
      job.template[0].template[0].service_account == "platform@example-project.iam.gserviceaccount.com"
      && [for v in job.template[0].template[0].vpc_access : "${v.egress} ${v.network_interfaces[0].subnetwork}"] == ["ALL_TRAFFIC the platform subnet"]
    ])
    error_message = "Each job sends everything through the platform subnet (STY-260 D4)."
  }
}

run "a_job_reads_two_pinned_files" {
  command = plan

  assert {
    condition = alltrue([
      for job in google_cloud_run_v2_job.this : {
        for m in job.template[0].template[0].containers[0].volume_mounts :
        m.mount_path => one([
          for v in job.template[0].template[0].volumes :
          "${v.secret[0].items[0].path} from ${v.secret[0].secret}/${v.secret[0].items[0].version}" if v.name == m.name
        ])
        } == {
        "/run/cloud-sql" = "server-ca.pem from server-ca/3"
        "/run/roadmaps"  = "platform.json from platform-config/7"
      }
    ])
    error_message = "The authority and the configuration are mounted where a command looks for them, each at one version (ADR-019)."
  }
  assert {
    condition = jsondecode(nonsensitive(google_secret_manager_secret_version.config.secret_data)) == {
      database_url           = "the platform login"
      editor_origin          = "https://editor.example"
      google_allowed_hd      = "example.com"
      operator_output_secret = "projects/example-project/secrets/platform-operator-output"
    }
    error_message = "The configuration has the four keys a command admits and no other, or it refuses the file whole."
  }
}

run "the_jobs_write_an_output_that_nobody_may_keep_reading" {
  command = plan

  assert {
    condition = {
      for b in concat(
        [google_secret_manager_secret_iam_binding.output_writer],
        values(google_secret_manager_secret_iam_binding.no_output_readers),
      ) : b.role => join(" ", b.members)
      } == {
      "roles/secretmanager.secretVersionAdder"                      = "serviceAccount:platform@example-project.iam.gserviceaccount.com"
      "roles/secretmanager.secretAccessor"                          = ""
      "roles/secretmanager.secretVersionManager"                    = ""
      "projects/example-project/roles/roadmapsPlatformOutputReader" = ""
    }
    error_message = "The platform account adds an output and cannot read one, and no one else has a standing right to (STY-260 D6)."
  }
  assert {
    condition     = !contains(google_project_iam_custom_role.output_reader.permissions, "secretmanager.versions.add")
    error_message = "Whoever collects an output cannot forge one."
  }
  assert {
    condition     = google_secret_manager_secret_iam_binding.config_reader.members == toset(["serviceAccount:platform@example-project.iam.gserviceaccount.com"])
    error_message = "The platform account alone reads the configuration."
  }
}

run "the_subnet_reaches_secret_manager_alone" {
  command = plan

  assert {
    condition = (
      google_compute_firewall.secret_manager.source_ranges == toset(["10.0.0.0/26"])
      && google_compute_firewall.secret_manager.destination_ranges == toset([google_compute_route.secret_manager.dest_range])
      && [for a in google_compute_firewall.secret_manager.allow : "${a.protocol}:${join(",", a.ports)}"] == ["tcp:443"]
    )
    error_message = "This subnet alone, to the one range it has a route to, over HTTPS (STY-260 D4)."
  }
  assert {
    condition = (
      google_dns_record_set.secret_manager.name == "secretmanager.googleapis.com."
      && toset(google_dns_record_set.secret_manager.rrdatas) == toset(["199.36.153.4", "199.36.153.5", "199.36.153.6", "199.36.153.7"])
    )
    error_message = "Secret Manager's name, and no other of Google's, answers with its restricted addresses."
  }
}

run "a_subnet_too_small_for_cloud_run_is_refused" {
  command = plan

  variables {
    subnet_cidr = "10.0.0.0/27"
  }

  expect_failures = [var.subnet_cidr]
}

run "another_projects_image_is_refused" {
  command = plan

  variables {
    image = "europe-west2-docker.pkg.dev/example-project-dev/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  }

  expect_failures = [var.image]
}

run "an_image_by_tag_is_refused" {
  command = plan

  variables {
    image = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps:latest"
  }

  expect_failures = [var.image]
}
