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
  target = data.external.org_policy["iam.managed.disableServiceAccountKeyCreation"]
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
    condition     = [for s in google_cloud_run_v2_service.dev : s.name] == values(local.pipeline.services)
    error_message = "dev runs the editor's service and the public read's, the two policy-check declares (STY-159 S2)."
  }
  assert {
    condition     = alltrue([for s in google_cloud_run_v2_service.dev : s.iap_enabled == true && s.invoker_iam_disabled == false])
    error_message = "IAP fronts each service and the invoker check stays on (STY-119 S3)."
  }
  assert {
    condition     = alltrue([for b in google_cloud_run_v2_service_iam_binding.invoker : b.members == toset(["serviceAccount:service-123@gcp-sa-iap.iam.gserviceaccount.com"])]) && length(google_cloud_run_v2_service_iam_binding.invoker) == length(local.services)
    error_message = "IAP's service agent alone invokes each service."
  }
  assert {
    condition = alltrue([for b in google_iap_web_cloud_run_service_iam_binding.accessor : b.members == toset([
      "user:developer@wales.nhs.uk",
      "serviceAccount:dev-app-deployer@example-project.iam.gserviceaccount.com",
    ])]) && length(google_iap_web_cloud_run_service_iam_binding.accessor) == length(local.services)
    error_message = "IAP admits the listed wales.nhs.uk accounts and dev-app-deployer alone to each service (STY-119 D28)."
  }
  assert {
    condition     = alltrue([for b in google_cloud_run_v2_service_iam_binding.developer : b.members == toset(["serviceAccount:dev-app-deployer@example-project.iam.gserviceaccount.com"])]) && length(google_cloud_run_v2_service_iam_binding.developer) == length(local.services)
    error_message = "dev-app-deployer alone deploys to each service."
  }
  assert {
    condition = length(setintersection(
      toset(["allUsers", "allAuthenticatedUsers"]),
      setunion(
        flatten([for b in google_cloud_run_v2_service_iam_binding.invoker : b.members]),
        flatten([for b in google_cloud_run_v2_service_iam_binding.developer : b.members]),
        flatten([for b in google_iap_web_cloud_run_service_iam_binding.accessor : b.members]),
        module.prod_images.writers, module.prod_images.readers,
        module.dev_tools_images.writers, module.dev_tools_images.readers,
        toset([google_artifact_registry_repository_iam_member.docker_hub_reader.member]),
      ),
    )) == 0
    error_message = "No grant to allUsers or allAuthenticatedUsers."
  }
}

run "dev_exposes_the_ingress_alone_and_holds_its_database_in_memory" {
  command = plan

  assert {
    condition     = alltrue([for s in google_cloud_run_v2_service.dev : s.template[0].containers[3].ports[0].container_port == 8080 && alltrue([for c in slice(s.template[0].containers, 0, 3) : length(c.ports) == 0])])
    error_message = "The ingress alone takes requests, on 8080, in each service."
  }
  assert {
    condition     = alltrue([for s in google_cloud_run_v2_service.dev : one([for e in s.template[0].containers[0].env : e.value if e.name == "POSTGRES_HOST_AUTH_METHOD"]) == "reject"])
    error_message = "PostgreSQL refuses every login from off loopback; its clients use loopback (DEF-048)."
  }
  assert {
    condition     = alltrue([for s in google_cloud_run_v2_service.dev : s.template[0].volumes[0].empty_dir[0].medium == "MEMORY" && tonumber(trimsuffix(s.template[0].volumes[0].empty_dir[0].size_limit, "Mi")) < tonumber(trimsuffix(s.template[0].containers[0].resources[0].limits.memory, "Mi"))])
    error_message = "PostgreSQL's data is in memory, within its own container's limit, which an in-memory volume counts against (STY-119 D19)."
  }
}

run "dev_holds_no_sign_in_client_and_no_database_outside_it" {
  command = plan

  assert {
    condition = alltrue(flatten([
      for s in google_cloud_run_v2_service.dev : [
        for c in s.template[0].containers : [
          for e in c.env : !can(regex("^ROADMAPS_(GOOGLE|ENTRA)_", e.name))
        ]
      ]
    ]))
    error_message = "No Google or Entra sign-in setting in dev (ADR-018 EPC-023 amendments)."
  }
  assert {
    condition = alltrue(flatten([
      for s in google_cloud_run_v2_service.dev : [
        for c in s.template[0].containers : [
          for e in c.env : can(regex("@127\\.0\\.0\\.1:5432/", e.value)) if can(regex("DATABASE_URL$", e.name))
        ]
      ]
    ]))
    error_message = "Every database URL names the loopback sidecar."
  }
}

# STY-163's contract: the public read's app and ingress hold public mode's settings and
# no editor one, which public mode refuses to start beside, and each service's app
# admits its own host alone, as its startup probe sends it.
run "the_public_read_holds_public_modes_settings_and_each_app_its_own_host" {
  command = plan

  assert {
    condition = alltrue([
      for c in slice(google_cloud_run_v2_service.dev["public"].template[0].containers, 2, 4) : (
        toset([for e in c.env : e.name]) == toset(["ROADMAPS_ENV", "ROADMAPS_SERVE_MODE", "ROADMAPS_DATABASE_URL", "ROADMAPS_ALLOWED_HOSTS"])
        && one([for e in c.env : e.value if e.name == "ROADMAPS_SERVE_MODE"]) == "public"
        && startswith(one([for e in c.env : e.value if e.name == "ROADMAPS_DATABASE_URL"]), "postgresql+psycopg://roadmaps_site_reader_login:")
      )
    ])
    error_message = "The public read's app and ingress run in public mode as roadmaps_site_reader_login, with no editor, session or sign-in setting (STY-163)."
  }
  assert {
    condition     = toset([for e in google_cloud_run_v2_service.dev["public"].template[0].containers[1].env : e.name]) == toset(["ROADMAPS_ENV", "ROADMAPS_ADMIN_DATABASE_URL"])
    error_message = "dev-seed takes ROADMAPS_ENV and the admin URL alone (STY-163)."
  }
  assert {
    condition = {
      for s in google_cloud_run_v2_service.dev : s.name => toset(concat(
        [for c in slice(s.template[0].containers, 2, 4) : one([for e in c.env : e.value if e.name == "ROADMAPS_ALLOWED_HOSTS"])],
        [s.template[0].containers[2].startup_probe[0].http_get[0].http_headers[0].value],
      ))
      } == {
      roadmaps          = toset(["roadmaps-123.europe-west2.run.app"])
      "roadmaps-public" = toset(["roadmaps-public-123.europe-west2.run.app"])
    }
    error_message = "Each service's app and ingress admit its own run.app host alone, the one its startup probe sends."
  }
}

# The placeholder's contract (README.md): each container deploy-dev later replaces starts
# on the pinned placeholder of its service's containers/<service>.json, listening where its
# startup probe looks.
run "the_first_revision_runs_the_pinned_placeholder_where_each_probe_looks" {
  command = plan

  assert {
    condition = alltrue([
      for s in google_cloud_run_v2_service.dev :
      toset([for c in slice(s.template[0].containers, 1, 4) : c.name]) == toset(keys(jsondecode(file("containers/${s.name}.json")).deployed))
    ])
    error_message = "The containers after PostgreSQL are those the service's containers/<service>.json has deploy-dev replace, by name."
  }
  assert {
    condition = alltrue(flatten([
      for s in google_cloud_run_v2_service.dev : [
        for c in slice(s.template[0].containers, 1, 4) :
        endswith(c.image, "/docker-hub/library/${jsondecode(file("containers/${s.name}.json")).placeholder}")
      ]
    ]))
    error_message = "Each service's sidecar, app and ingress start on the placeholder digest deploy-dev reads as never deployed."
  }
  assert {
    condition = alltrue([
      for s in google_cloud_run_v2_service.dev : [
        for c in slice(s.template[0].containers, 1, 4) :
        [c.command[0], c.command[1], c.args[0], tonumber(c.args[1])]
        ] == [
        ["python", "-c", "0.0.0.0", s.template[0].containers[1].startup_probe[0].http_get[0].port],
        ["python", "-c", "0.0.0.0", s.template[0].containers[2].startup_probe[0].http_get[0].port],
        ["python", "-c", "0.0.0.0", s.template[0].containers[3].startup_probe[0].tcp_socket[0].port],
      ]
    ])
    error_message = "The placeholder listens on each container's probed port, on the instance's interfaces, where Cloud Run's probes reach it (DEF-048)."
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
    condition     = google_cloudbuild_trigger.deploy_dev.git_file_source[0].revision == "refs/heads/main" && google_cloudbuild_trigger.deploy_dev.source_to_build[0].ref == "refs/heads/main"
    error_message = "deploy-dev runs main's config."
  }
  assert {
    condition     = google_cloudbuild_trigger.deploy_dev.pubsub_config[0].topic == "projects/example-project/topics/deploy-dev-wake"
    error_message = "deploy-dev wakes on its topic from bootstrap's relay, never on cloud-builds, which Cloud Build refuses (DEF-047)."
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
    target = data.external.org_policy["iam.managed.disableServiceAccountKeyCreation"]
    values = { result = { policy = "{\"spec\":{\"rules\":[{\"enforce\":true,\"condition\":{\"expression\":\"true\"}}]}}" } }
  }

  expect_failures = [terraform_data.org_policies_enforced]
}

run "an_unset_policy_fails_closed" {
  command = plan

  override_data {
    target = data.external.org_policy["iam.managed.disableServiceAccountKeyCreation"]
    values = { result = { policy = "{\"spec\":{}}" } }
  }

  expect_failures = [terraform_data.org_policies_enforced]
}

run "a_location_outside_the_uk_fails_closed" {
  command = plan

  override_data {
    target = data.external.org_policy["gcp.resourceLocations"]
    values = { result = { policy = "{\"spec\":{\"rules\":[{\"values\":{\"allowedValues\":[\"europe-west2\",\"europe-west2-a\",\"europe-west2-b\",\"europe-west2-c\",\"europe-west2-locations\",\"europe-west1\"]}}]}}" } }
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
    waived_org_policies = ["iam.managed.disableServiceAccountKeyCreation", "gcp.resourceLocations", "run.managed.requireInvokerIam"]
  }

  assert {
    condition     = length(data.external.org_policy) == 0
    error_message = "A waived constraint is not read (STY-126 D3)."
  }
}

# A constraint left unwaived stays required beside the waivers.
run "an_unwaived_policy_still_fails_closed_beside_waivers" {
  command = plan

  variables {
    waived_org_policies = ["iam.managed.disableServiceAccountKeyCreation", "gcp.resourceLocations"]
  }

  override_data {
    target = data.external.org_policy["run.managed.requireInvokerIam"]
    values = { result = { policy = "{\"spec\":{\"rules\":[{\"enforce\":false}]}}" } }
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
