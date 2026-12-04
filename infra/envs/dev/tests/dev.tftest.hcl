# The `dev` stack with no Google credentials: the providers are mocked, and the effective
# organisation policies, the commit last applied and its order are overridden per run
# (STY-125 S3).
mock_provider "google" {}
mock_provider "external" {}

variables {
  project_id     = "example-project"
  project_number = "123"
  iap_members    = ["user:developer@wales.nhs.uk"]
  commit_sha     = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  state_bucket   = "example-state"
}

override_data {
  target = data.external.org_policy["run.managed.requireInvokerIam"]
  values = { result = { policy = "{\"spec\":{\"rules\":[{\"enforce\":true}]}}" } }
}
override_data {
  target = data.external.org_policy["iam.disableServiceAccountKeyCreation"]
  values = { result = { policy = "{\"spec\":{\"rules\":[{\"enforce\":true}]}}" } }
}
override_data {
  target = data.external.org_policy["gcp.resourceLocations"]
  values = { result = { policy = "{\"spec\":{\"rules\":[{\"values\":{\"allowedValues\":[\"in:europe-west2-locations\"]}}]}}" } }
}
override_data {
  target = data.external.commit_order
  values = { result = { ok = "true", reason = "it descends from the commit last applied" } }
}

run "dev_is_reached_through_iap_alone" {
  command = plan

  assert {
    condition     = google_cloud_run_v2_service.dev.iap_enabled == true && google_cloud_run_v2_service.dev.invoker_iam_disabled == false
    error_message = "IAP fronts dev and the invoker check stays on (STY-119 S3)."
  }
  assert {
    condition     = google_cloud_run_v2_service_iam_binding.invoker.members == toset(["serviceAccount:service-123@gcp-sa-iap.iam.gserviceaccount.com"])
    error_message = "IAP's service agent alone invokes dev."
  }
  assert {
    condition = google_iap_web_cloud_run_service_iam_binding.accessor.members == toset([
      "user:developer@wales.nhs.uk",
      "serviceAccount:dev-app-deployer@example-project.iam.gserviceaccount.com",
    ])
    error_message = "IAP admits the listed wales.nhs.uk accounts and dev-app-deployer alone (STY-119 D28)."
  }
  assert {
    condition     = google_cloud_run_v2_service_iam_binding.developer.members == toset(["serviceAccount:dev-app-deployer@example-project.iam.gserviceaccount.com"])
    error_message = "dev-app-deployer alone deploys to dev."
  }
  assert {
    condition = length(setintersection(
      toset(["allUsers", "allAuthenticatedUsers"]),
      setunion(
        google_cloud_run_v2_service_iam_binding.invoker.members,
        google_cloud_run_v2_service_iam_binding.developer.members,
        google_iap_web_cloud_run_service_iam_binding.accessor.members,
        module.prod_images.writers, module.prod_images.readers,
        module.dev_tools_images.writers, module.dev_tools_images.readers,
        toset([google_artifact_registry_repository_iam_member.docker_hub_reader.member]),
      ),
    )) == 0
    error_message = "No grant to allUsers or allAuthenticatedUsers."
  }
}

run "dev_is_ephemeral_and_its_containers_start_in_order" {
  command = plan

  assert {
    condition     = google_cloud_run_v2_service.dev.template[0].scaling[0].min_instance_count == 0 && google_cloud_run_v2_service.dev.template[0].scaling[0].max_instance_count == 1
    error_message = "dev scales to zero and to one instance at most (STY-119 D7)."
  }
  assert {
    condition     = google_cloud_run_v2_service.dev.template[0].execution_environment == "EXECUTION_ENVIRONMENT_GEN2"
    error_message = "Gen2 (STY-119 D29)."
  }
  assert {
    condition     = [for c in google_cloud_run_v2_service.dev.template[0].containers : c.name] == ["postgres", "dev-oidc", "app", "ingress"]
    error_message = "The four containers (STY-119 D19)."
  }
  assert {
    condition     = [for c in google_cloud_run_v2_service.dev.template[0].containers : c.depends_on == null ? "" : join(",", c.depends_on)] == ["", "postgres", "dev-oidc", "app"]
    error_message = "Each container starts after the one before it."
  }
  assert {
    condition     = alltrue([for c in google_cloud_run_v2_service.dev.template[0].containers : c.resources[0].cpu_idle && c.resources[0].startup_cpu_boost && can(c.resources[0].limits.cpu) && can(c.resources[0].limits.memory)])
    error_message = "Each container is limited, takes CPU only while serving and is boosted at start (STY-119 D29)."
  }
  assert {
    condition     = google_cloud_run_v2_service.dev.template[0].volumes[0].empty_dir[0].medium == "MEMORY" && tonumber(trimsuffix(google_cloud_run_v2_service.dev.template[0].volumes[0].empty_dir[0].size_limit, "Mi")) < tonumber(trimsuffix(google_cloud_run_v2_service.dev.template[0].containers[0].resources[0].limits.memory, "Mi"))
    error_message = "PostgreSQL's data is in memory, within its own container's limit, which an in-memory volume counts against (STY-119 D19)."
  }
  assert {
    condition     = google_cloud_run_v2_service.dev.template[0].containers[0].args == tolist(["-c", "listen_addresses=0.0.0.0"]) && google_cloud_run_v2_service.dev.template[0].containers[0].startup_probe[0].tcp_socket[0].port == 5432 && one([for e in google_cloud_run_v2_service.dev.template[0].containers[0].env : e.value if e.name == "POSTGRES_HOST_AUTH_METHOD"]) == "reject"
    error_message = "PostgreSQL listens on the instance's interfaces, where Cloud Run's TCP probe reaches it, and refuses every login from off loopback; its clients use loopback (DEF-048)."
  }
  assert {
    condition     = endswith(google_cloud_run_v2_service.dev.template[0].containers[0].image, "/docker-hub/library/${jsondecode(file("containers.json")).postgres}")
    error_message = "Stock PostgreSQL by digest through the Docker Hub remote repository (STY-119 D19)."
  }
  assert {
    condition     = google_cloud_run_v2_service.dev.template[0].containers[1].startup_probe[0].http_get[0].path == "/health"
    error_message = "dev-oidc is ready once the mock answers /health (STY-124's contract)."
  }
  assert {
    condition     = google_cloud_run_v2_service.dev.template[0].containers[2].startup_probe[0].http_get[0].path == "/ready" && google_cloud_run_v2_service.dev.template[0].containers[2].startup_probe[0].http_get[0].http_headers[0].name == "Host" && google_cloud_run_v2_service.dev.template[0].containers[2].startup_probe[0].http_get[0].http_headers[0].value == "roadmaps-123.europe-west2.run.app"
    error_message = "The app's /ready probe passes the service's own Host (STY-118 D2)."
  }
  assert {
    condition     = google_cloud_run_v2_service.dev.template[0].containers[3].ports[0].container_port == 8080 && alltrue([for c in slice(google_cloud_run_v2_service.dev.template[0].containers, 0, 3) : length(c.ports) == 0])
    error_message = "The ingress alone takes requests, on 8080."
  }
}

run "dev_holds_no_sign_in_client_and_no_database_outside_it" {
  command = plan

  assert {
    condition = alltrue(flatten([
      for c in google_cloud_run_v2_service.dev.template[0].containers : [
        for e in c.env : !can(regex("^ROADMAPS_(GOOGLE|ENTRA)_", e.name))
      ]
    ]))
    error_message = "No Google or Entra sign-in setting in dev (ADR-018 EPC-023 amendments)."
  }
  assert {
    condition = alltrue(flatten([
      for c in google_cloud_run_v2_service.dev.template[0].containers : [
        for e in c.env : can(regex("@127\\.0\\.0\\.1:5432/", e.value)) if can(regex("DATABASE_URL$", e.name))
      ]
    ]))
    error_message = "Every database URL names the loopback sidecar."
  }
  assert {
    condition = {
      for c in google_cloud_run_v2_service.dev.template[0].containers : c.name => one([for e in c.env : e.value if e.name == "ROADMAPS_EDITOR_ORIGIN"]) if c.name != "postgres"
      } == {
      "dev-oidc" = "https://roadmaps-123.europe-west2.run.app"
      app        = "https://roadmaps-123.europe-west2.run.app"
      ingress    = "https://roadmaps-123.europe-west2.run.app"
    }
    error_message = "Every container but PostgreSQL takes the service's own origin (STY-124's contract)."
  }
}

# The placeholder's contract (README.md): each container deploy-dev later replaces starts
# on the pinned placeholder, by digest, listening where its startup probe looks.
run "the_first_revision_runs_the_pinned_placeholder" {
  command = plan

  assert {
    condition = alltrue([
      for c in slice(google_cloud_run_v2_service.dev.template[0].containers, 1, 4) :
      endswith(c.image, "/docker-hub/library/${jsondecode(file("containers.json")).placeholder}")
    ])
    error_message = "dev-oidc, app and ingress start on the pinned placeholder digest."
  }
  assert {
    condition = [
      for c in slice(google_cloud_run_v2_service.dev.template[0].containers, 1, 4) :
      [c.command[0], c.command[1], tonumber(c.args[1])]
      ] == [
      ["python", "-c", google_cloud_run_v2_service.dev.template[0].containers[1].startup_probe[0].http_get[0].port],
      ["python", "-c", google_cloud_run_v2_service.dev.template[0].containers[2].startup_probe[0].http_get[0].port],
      ["python", "-c", google_cloud_run_v2_service.dev.template[0].containers[3].startup_probe[0].tcp_socket[0].port],
    ]
    error_message = "The placeholder listens on each container's probed port."
  }
  assert {
    condition     = [for c in slice(google_cloud_run_v2_service.dev.template[0].containers, 1, 4) : c.args[0]] == ["0.0.0.0", "0.0.0.0", "0.0.0.0"]
    error_message = "Each placeholder listens on the instance's interfaces, where Cloud Run's probes reach it; only the ingress takes requests (DEF-048)."
  }
  assert {
    condition     = can(regex("def log_message\\(self, \\*args\\):\\s+pass", local.placeholder_server)) && strcontains(local.placeholder_server, "\"Content-Length\", \"0\"")
    error_message = "The placeholder logs nothing and echoes nothing."
  }
}

run "registries_are_read_and_written_by_named_accounts_alone" {
  command = plan

  assert {
    condition     = module.prod_images.writers == toset(["serviceAccount:dev-prod-builder@example-project.iam.gserviceaccount.com"])
    error_message = "dev-prod-builder alone writes the production image."
  }
  assert {
    condition     = module.dev_tools_images.writers == toset(["serviceAccount:dev-tools-builder@example-project.iam.gserviceaccount.com"])
    error_message = "dev-tools-builder alone writes the dev tools image."
  }
  assert {
    condition     = module.prod_images.readers == toset(["serviceAccount:dev-app-deployer@example-project.iam.gserviceaccount.com"]) && module.dev_tools_images.readers == module.prod_images.readers
    error_message = "dev-app-deployer reads both, and writes neither."
  }
  assert {
    condition     = google_artifact_registry_repository_iam_member.docker_hub_reader.member == "serviceAccount:dev-app-deployer@example-project.iam.gserviceaccount.com" && google_artifact_registry_repository_iam_member.docker_hub_reader.role == "roles/artifactregistry.reader"
    error_message = "dev-app-deployer reads the Docker Hub remote repository, as Cloud Run requires of whoever updates dev (DEF-050)."
  }
}

run "no_trigger_runs_on_a_pull_request_and_every_push_is_main" {
  command = plan

  assert {
    condition = alltrue([
      for t in google_cloudbuild_trigger.build :
      t.repository_event_config[0].push[0].branch == "^main$" && length(t.repository_event_config[0].pull_request) == 0 && t.included_files == null
    ])
    error_message = "Each build trigger fires on a push to main alone, with no path filter (STY-119 D21, D27)."
  }
  assert {
    condition = {
      for t in concat(values(google_cloudbuild_trigger.build), [google_cloudbuild_trigger.deploy_dev]) :
      t.name => t.service_account
      } == {
      "build-prod"      = "projects/example-project/serviceAccounts/dev-prod-builder@example-project.iam.gserviceaccount.com"
      "build-dev-tools" = "projects/example-project/serviceAccounts/dev-tools-builder@example-project.iam.gserviceaccount.com"
      "deploy-dev"      = "projects/example-project/serviceAccounts/dev-app-deployer@example-project.iam.gserviceaccount.com"
    }
    error_message = "Each trigger runs as its own service account."
  }
  assert {
    condition     = strcontains(google_cloudbuild_trigger.deploy_dev.filter, "_UPSTREAM_STATUS == \"SUCCESS\"") && strcontains(google_cloudbuild_trigger.deploy_dev.filter, "matches(\"^(build-dev-tools|build-prod|infra-apply|policy-check)$\")") && google_cloudbuild_trigger.deploy_dev.git_file_source[0].revision == "refs/heads/main" && google_cloudbuild_trigger.deploy_dev.source_to_build[0].ref == "refs/heads/main"
    error_message = "deploy-dev wakes on a successful upstream build and runs main's config."
  }
  assert {
    condition     = google_cloudbuild_trigger.deploy_dev.pubsub_config[0].topic == "projects/example-project/topics/deploy-dev-wake"
    error_message = "deploy-dev wakes on its topic from bootstrap's relay, never on cloud-builds, which Cloud Build refuses (DEF-047)."
  }
  assert {
    condition = { for k, t in google_cloudbuild_trigger.build : k => t.filename } == {
      "build-prod"      = "infra/cloudbuild/build-prod.yaml"
      "build-dev-tools" = "infra/cloudbuild/build-dev-tools.yaml"
    }
    error_message = "Each build runs its repo-tracked config (STY-119 D18)."
  }
}

run "an_account_outside_nhs_wales_is_refused" {
  command = plan

  variables {
    iap_members = ["user:developer@wales.nhs.uk", "user:someone@example.com"]
  }

  expect_failures = [var.iap_members]
}

# IAM stores a `user:` member's address in lowercase, so a capital letter here
# would be a grant policy-check cannot match to this list (DEF-049).
run "an_account_with_a_capital_letter_is_refused" {
  command = plan

  variables {
    iap_members = ["user:developer@wales.nhs.uk", "user:Developer@wales.nhs.uk"]
  }

  expect_failures = [var.iap_members]
}

run "a_group_is_refused" {
  command = plan

  variables {
    iap_members = ["group:developers@wales.nhs.uk"]
  }

  expect_failures = [var.iap_members]
}

run "an_unenforced_invoker_policy_fails_closed" {
  command = plan

  override_data {
    target = data.external.org_policy["run.managed.requireInvokerIam"]
    values = { result = { policy = "{\"spec\":{\"rules\":[{\"enforce\":false}]}}" } }
  }

  expect_failures = [terraform_data.org_policies_enforced]
}

run "a_conditional_key_creation_policy_fails_closed" {
  command = plan

  override_data {
    target = data.external.org_policy["iam.disableServiceAccountKeyCreation"]
    values = { result = { policy = "{\"spec\":{\"rules\":[{\"enforce\":true,\"condition\":{\"expression\":\"true\"}}]}}" } }
  }

  expect_failures = [terraform_data.org_policies_enforced]
}

run "an_unset_policy_fails_closed" {
  command = plan

  override_data {
    target = data.external.org_policy["iam.disableServiceAccountKeyCreation"]
    values = { result = { policy = "{\"spec\":{}}" } }
  }

  expect_failures = [terraform_data.org_policies_enforced]
}

run "a_location_outside_the_uk_fails_closed" {
  command = plan

  override_data {
    target = data.external.org_policy["gcp.resourceLocations"]
    values = { result = { policy = "{\"spec\":{\"rules\":[{\"values\":{\"allowedValues\":[\"in:europe-west2-locations\",\"in:us-locations\"]}}]}}" } }
  }

  expect_failures = [terraform_data.org_policies_enforced]
}

run "every_location_allowed_fails_closed" {
  command = plan

  override_data {
    target = data.external.org_policy["gcp.resourceLocations"]
    values = { result = { policy = "{\"spec\":{\"rules\":[{\"allowAll\":true}]}}" } }
  }

  expect_failures = [terraform_data.org_policies_enforced]
}

run "a_waived_organisation_policy_is_neither_read_nor_judged" {
  command = plan

  variables {
    waived_org_policies = ["iam.disableServiceAccountKeyCreation", "gcp.resourceLocations", "run.managed.requireInvokerIam"]
  }

  assert {
    condition     = length(data.external.org_policy) == 0
    error_message = "A waived constraint is not read (STY-126 D3)."
  }
}

# Each constraint in turn stays required while the other two are waived.
run "an_unwaived_invoker_policy_still_fails_closed_beside_waivers" {
  command = plan

  variables {
    waived_org_policies = ["iam.disableServiceAccountKeyCreation", "gcp.resourceLocations"]
  }

  override_data {
    target = data.external.org_policy["run.managed.requireInvokerIam"]
    values = { result = { policy = "{\"spec\":{\"rules\":[{\"enforce\":false}]}}" } }
  }

  expect_failures = [terraform_data.org_policies_enforced]
}

# Each constraint in turn stays required while the other two are waived.
run "an_unwaived_key_creation_policy_still_fails_closed_beside_waivers" {
  command = plan

  variables {
    waived_org_policies = ["run.managed.requireInvokerIam", "gcp.resourceLocations"]
  }

  override_data {
    target = data.external.org_policy["iam.disableServiceAccountKeyCreation"]
    values = { result = { policy = "{\"spec\":{\"rules\":[{\"enforce\":false}]}}" } }
  }

  expect_failures = [terraform_data.org_policies_enforced]
}

# Each constraint in turn stays required while the other two are waived.
run "an_unwaived_locations_policy_still_fails_closed_beside_waivers" {
  command = plan

  variables {
    waived_org_policies = ["run.managed.requireInvokerIam", "iam.disableServiceAccountKeyCreation"]
  }

  override_data {
    target = data.external.org_policy["gcp.resourceLocations"]
    values = { result = { policy = "{\"spec\":{\"rules\":[{\"allowAll\":true}]}}" } }
  }

  expect_failures = [terraform_data.org_policies_enforced]
}

run "a_waiver_names_a_listed_organisation_policy" {
  command = plan

  variables {
    waived_org_policies = ["iam.allowedPolicyMemberDomains"]
  }

  expect_failures = [var.waived_org_policies]
}

run "an_older_commit_is_refused" {
  command = plan

  override_data {
    target = data.external.commit_order
    values = { result = { ok = "false", reason = "it does not descend from the commit last applied" } }
  }

  expect_failures = [terraform_data.applied_commit]
}
