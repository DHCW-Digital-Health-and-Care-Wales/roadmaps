# Runs with no Google credentials: the provider is mocked (STY-125 S3).
mock_provider "google" {}

variables {
  project_id      = "example-project"
  region          = "europe-west2"
  name            = "api"
  service_account = "runtime@example-project.iam.gserviceaccount.com"
  image           = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  probe_host      = "editor.example"
  env             = { ROADMAPS_ALLOWED_HOSTS = "editor.example" }
  secret_env      = { ROADMAPS_GOOGLE_CLIENT_SECRET = { secret = "client-secret", version = "3" } }
  sql_ca          = { secret = "server-ca", version = "1" }
  vpc             = { network = "network", subnetwork = "isolated", egress = "ALL_TRAFFIC" }
}

run "one_container_that_only_the_load_balancer_reaches" {
  command = plan

  assert {
    condition     = length(google_cloud_run_v2_service.this.template[0].containers) == 1
    error_message = "The shared module runs exactly one container (ADR-018 EPC-023 amendments)."
  }
  # Together: with the invoker check off, either of the others missing opens the service.
  assert {
    condition = (
      google_cloud_run_v2_service.this.invoker_iam_disabled
      && google_cloud_run_v2_service.this.ingress == "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"
      && google_cloud_run_v2_service.this.default_uri_disabled
    )
    error_message = "With no invoker check, the load balancer's ingress and no run.app address are what keep the service closed (STY-120 D5)."
  }
}

run "the_container_takes_its_settings_secrets_and_certificate_authority" {
  command = plan

  assert {
    condition = {
      for e in google_cloud_run_v2_service.this.template[0].containers[0].env :
      e.name => length(e.value_source) == 0 ? e.value : "${e.value_source[0].secret_key_ref[0].secret}/${e.value_source[0].secret_key_ref[0].version}"
      } == {
      ROADMAPS_ALLOWED_HOSTS        = "editor.example"
      ROADMAPS_GOOGLE_CLIENT_SECRET = "client-secret/3"
    }
    error_message = "A plain setting is given by value and a secret one by reference."
  }
  assert {
    condition = (
      "${google_cloud_run_v2_service.this.template[0].containers[0].volume_mounts[0].mount_path}/${google_cloud_run_v2_service.this.template[0].volumes[0].secret[0].items[0].path}" == "/run/cloud-sql/server-ca.pem"
      && google_cloud_run_v2_service.this.template[0].containers[0].volume_mounts[0].name == google_cloud_run_v2_service.this.template[0].volumes[0].name
    )
    error_message = "The certificate authority is mounted at the one path the API admits (STY-254 S2)."
  }
  assert {
    condition = [
      for v in google_cloud_run_v2_service.this.template[0].vpc_access :
      "${v.egress} ${v.network_interfaces[0].network}/${v.network_interfaces[0].subnetwork}"
    ] == ["ALL_TRAFFIC network/isolated"]
    error_message = "What the service sends goes through the subnet it was given, as much of it as asked."
  }
  assert {
    condition     = { for h in google_cloud_run_v2_service.this.template[0].containers[0].startup_probe[0].http_get[0].http_headers : h.name => h.value } == { Host = "editor.example" }
    error_message = "The startup probe names a host the API admits, or no instance would start (STY-118 D2)."
  }
}

run "hosted_dev_is_refused" {
  command = plan

  variables {
    env = { ROADMAPS_ENV = "dev" }
  }

  expect_failures = [var.env]
}

run "production_named_outright_is_admitted" {
  command = plan

  variables {
    env = { ROADMAPS_ENV = "production" }
  }
}

run "the_mock_sign_in_is_refused" {
  command = plan

  variables {
    env = { ROADMAPS_LOCAL_MOCK_OIDC_URL = "http://127.0.0.1:8001" }
  }

  expect_failures = [var.env]
}

run "the_environment_is_not_taken_from_a_secret" {
  command = plan

  variables {
    secret_env = { ROADMAPS_ENV = { secret = "environment", version = "1" } }
  }

  expect_failures = [var.secret_env]
}

run "the_mock_sign_in_is_not_taken_from_a_secret" {
  command = plan

  variables {
    secret_env = { ROADMAPS_LOCAL_MOCK_OIDC_URL = { secret = "mock", version = "1" } }
  }

  expect_failures = [var.secret_env]
}

run "an_image_by_tag_is_refused" {
  command = plan

  variables {
    image = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps:latest"
  }

  expect_failures = [var.image]
}

run "a_digest_with_no_repository_is_refused" {
  command = plan

  variables {
    image = "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  }

  expect_failures = [var.image]
}

run "another_projects_image_is_refused" {
  command = plan

  variables {
    image = "europe-west2-docker.pkg.dev/example-project-dev/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  }

  expect_failures = [var.image]
}

run "another_repositorys_image_is_refused" {
  command = plan

  variables {
    image = "europe-west2-docker.pkg.dev/example-project/roadmaps-dev-tools/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  }

  expect_failures = [var.image]
}
