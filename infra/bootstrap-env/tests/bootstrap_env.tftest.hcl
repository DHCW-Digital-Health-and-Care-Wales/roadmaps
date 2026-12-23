# The non-dev bootstrap stack with no Google credentials: the provider is mocked.
mock_provider "google" {}

variables {
  project_id  = "example-project"
  environment = "pre-prod"
}

run "pre_prod_is_named_for_itself_and_grants_no_one_its_images" {
  command = plan

  # The runbook imports the first bucket at this address, by the name infra/dns/'s state
  # already has; STY-256 finds the rest by these names.
  assert {
    condition = output.buckets == {
      bootstrap-state = "example-project-bootstrap-state"
      pre-prod-state  = "example-project-pre-prod-state"
      config          = "example-project-config"
    }
    error_message = "The bootstrap's own bucket keeps its name, and the environment's state has a bucket of its own (STY-120 D16)."
  }
  assert {
    condition     = toset([for sa in google_service_account.this : sa.account_id]) == toset(["pre-prod-editor-runtime", "pre-prod-public-runtime", "pre-prod-migrate"])
    error_message = "The editor, the public read and the migrations each run as an account of their own."
  }
  assert {
    condition     = length(module.images.writers) == 0 && length(module.images.readers) == 0
    error_message = "No one holds a standing grant on the promoted images (STY-255 S2)."
  }
}

run "prod_reuses_the_stack_under_its_own_names" {
  command = plan

  variables {
    environment = "prod"
  }

  assert {
    condition     = output.buckets["prod-state"] == "example-project-prod-state" && alltrue([for sa in google_service_account.this : startswith(sa.account_id, "prod-")])
    error_message = "prod's state bucket and accounts are named for prod."
  }
}

run "dev_is_refused" {
  command = plan

  variables {
    environment = "dev"
  }

  expect_failures = [var.environment]
}

run "another_region_is_refused" {
  command = plan

  variables {
    region = "us-central1"
  }

  expect_failures = [var.region]
}
