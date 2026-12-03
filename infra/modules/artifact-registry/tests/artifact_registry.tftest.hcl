# Runs with no Google credentials: the provider is mocked (STY-125 S3).
mock_provider "google" {}

variables {
  project_id    = "example-project"
  region        = "europe-west2"
  repository_id = "images"
  description   = "Test images"
  writers       = ["serviceAccount:builder@example-project.iam.gserviceaccount.com"]
  readers       = ["serviceAccount:deployer@example-project.iam.gserviceaccount.com"]
}

run "an_immutable_docker_repository_in_europe_west2" {
  command = plan

  assert {
    condition     = google_artifact_registry_repository.this.docker_config[0].immutable_tags == true
    error_message = "Tags must be immutable."
  }
  assert {
    condition     = google_artifact_registry_repository.this.location == "europe-west2" && google_artifact_registry_repository.this.format == "DOCKER"
    error_message = "A Docker repository in europe-west2."
  }
  assert {
    condition     = google_artifact_registry_repository.this.kms_key_name == null
    error_message = "Google-managed encryption, no CMEK (STY-119 D16)."
  }
}

run "the_writers_alone_write_and_the_readers_alone_read" {
  command = plan

  assert {
    condition = toset([for m in google_artifact_registry_repository_iam_member.writer : "${m.role} ${m.member}"]) == toset([
      "roles/artifactregistry.writer serviceAccount:builder@example-project.iam.gserviceaccount.com",
    ])
    error_message = "Only the given writer holds artifactregistry.writer."
  }
  assert {
    condition = toset([for m in google_artifact_registry_repository_iam_member.reader : "${m.role} ${m.member}"]) == toset([
      "roles/artifactregistry.reader serviceAccount:deployer@example-project.iam.gserviceaccount.com",
    ])
    error_message = "Only the given reader holds artifactregistry.reader."
  }
}

run "a_person_is_refused_as_a_writer" {
  command = plan

  variables {
    writers = ["user:someone@example.com"]
  }

  expect_failures = [var.writers]
}

run "a_group_is_refused_as_a_reader" {
  command = plan

  variables {
    readers = ["group:everyone@example.com"]
  }

  expect_failures = [var.readers]
}

run "another_region_is_refused" {
  command = plan

  variables {
    region = "us-central1"
  }

  expect_failures = [var.region]
}
