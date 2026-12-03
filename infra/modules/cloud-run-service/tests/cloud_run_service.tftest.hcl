# Runs with no Google credentials: the provider is mocked (STY-125 S3).
mock_provider "google" {}

variables {
  project_id      = "example-project"
  region          = "europe-west2"
  name            = "api"
  service_account = "runtime@example-project.iam.gserviceaccount.com"
  image           = "europe-west2-docker.pkg.dev/example-project/images/api@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  probe_host      = "editor.example"
  invokers        = ["serviceAccount:service-0@gcp-sa-iap.iam.gserviceaccount.com"]
}

run "one_container_and_the_invoker_check_on" {
  command = plan

  assert {
    condition     = length(google_cloud_run_v2_service.this.template[0].containers) == 1
    error_message = "The shared module runs exactly one container (ADR-018 EPC-023 amendments)."
  }
  assert {
    condition     = google_cloud_run_v2_service.this.invoker_iam_disabled == false
    error_message = "The invoker check stays on."
  }
  assert {
    condition     = google_cloud_run_v2_service_iam_binding.invoker.members == toset(var.invokers)
    error_message = "Only the given members invoke the service."
  }
  assert {
    condition     = google_cloud_run_v2_service.this.template[0].containers[0].startup_probe[0].http_get[0].http_headers[0].value == "editor.example"
    error_message = "The probe passes an allowed Host (STY-118 D2)."
  }
}

run "all_users_is_refused" {
  command = plan

  variables {
    invokers = ["allUsers"]
  }

  expect_failures = [var.invokers]
}

run "all_authenticated_users_is_refused" {
  command = plan

  variables {
    invokers = ["serviceAccount:service-0@gcp-sa-iap.iam.gserviceaccount.com", "allAuthenticatedUsers"]
  }

  expect_failures = [var.invokers]
}

run "an_image_by_tag_is_refused" {
  command = plan

  variables {
    image = "europe-west2-docker.pkg.dev/example-project/images/api:latest"
  }

  expect_failures = [var.image]
}
