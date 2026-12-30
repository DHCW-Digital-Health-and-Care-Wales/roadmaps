# The `pre-prod` stack with no Google credentials: the providers are mocked, and the
# effective organisation policies and the database's address are given.
mock_provider "google" {}
mock_provider "external" {}

variables {
  project_id = "example-project"
  # Placeholders: Google refuses every interval of one digit.
  rate_limits = {
    sign_in           = { count = 1, interval_sec = 5 }
    callback          = { count = 2, interval_sec = 6 }
    invitation_lookup = { count = 3, interval_sec = 7 }
    editor            = { count = 4, interval_sec = 8 }
    public_read       = { count = 5, interval_sec = 9 }
  }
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
  target = data.external.org_policy["run.allowedIngress"]
  values = { result = { policy = "{\"spec\":{\"rules\":[{\"values\":{\"allowedValues\":[\"internal-and-cloud-load-balancing\"]}}]}}" } }
}
override_resource {
  target          = google_sql_database_instance.roadmaps
  override_during = plan
  values = {
    private_ip_address = "database.example"
    server_ca_cert     = [{ cert = "the server's authority", common_name = "", create_time = "", expiration_time = "", sha1_fingerprint = "" }]
  }
}
override_resource {
  target          = google_compute_subnetwork.this["isolated"]
  override_during = plan
  values          = { id = "the isolated subnet" }
}

run "with_no_image_no_api_code_is_planned" {
  command = plan

  assert {
    condition = (
      length(module.service) == 0
      && length(google_cloud_run_v2_job.migrate) == 0
      && length(module.platform_operator) == 0
      && length(module.scheduled_job) == 0
      && length(google_secret_manager_secret_iam_binding.output_cleanup) == 0
    )
    error_message = "Before Phase 1 sign-off the stack plans nothing that runs the API (STY-120 D2)."
  }
}

run "through_the_network_everything_reaches_postgresql_alone" {
  command = plan

  assert {
    condition = (
      google_compute_firewall.deny_egress.destination_ranges == toset(["0.0.0.0/0"])
      && [for d in google_compute_firewall.deny_egress.deny : d.protocol] == ["all"]
      && google_compute_firewall.allow_cloud_sql.priority < google_compute_firewall.deny_egress.priority
      && google_compute_firewall.allow_cloud_sql.destination_ranges == toset(["10.20.0.0/20"])
      && [for a in google_compute_firewall.allow_cloud_sql.allow : "${a.protocol}:${join(",", a.ports)}"] == ["tcp:5432"]
    )
    error_message = "All egress is denied but tcp:5432 to Cloud SQL's peered range (STY-120 D13)."
  }
  assert {
    condition = alltrue([
      for rule in [google_compute_firewall.deny_egress, google_compute_firewall.allow_cloud_sql] :
      rule.direction == "EGRESS" && length(coalesce(rule.target_tags, [])) == 0 && length(coalesce(rule.target_service_accounts, [])) == 0
    ])
    error_message = "Neither rule names a target, so neither leaves a service or subnet out."
  }
  assert {
    condition     = alltrue([for s in google_compute_subnetwork.this : tonumber(split("/", s.ip_cidr_range)[1]) <= 26 && !s.private_ip_google_access])
    error_message = "Each subnet has the /26 Direct VPC egress needs, and no path to Google's APIs."
  }
}

run "each_login_and_secret_reader_is_named" {
  command = plan

  assert {
    condition = toset([for u in google_sql_user.service_account : "${u.type} ${u.name}"]) == toset([
      for name in ["editor-runtime", "public-runtime", "migrate", "platform", "purge"] :
      "CLOUD_IAM_SERVICE_ACCOUNT pre-prod-${name}@example-project.iam"
    ])
    error_message = "The five accounts log in to PostgreSQL, by IAM, under the name Cloud SQL gives each (STY-256 D3)."
  }
  assert {
    condition     = toset([for m in google_project_iam_member.database_login : m.member]) == toset([for u in google_sql_user.service_account : "serviceAccount:${u.name}.gserviceaccount.com"])
    error_message = "Each login's account, and no other, may log in."
  }
  assert {
    condition = { for name, b in google_secret_manager_secret_iam_binding.readers : name => b.members } == {
      cloud-sql-server-ca = toset([
        "serviceAccount:pre-prod-editor-runtime@example-project.iam.gserviceaccount.com",
        "serviceAccount:pre-prod-public-runtime@example-project.iam.gserviceaccount.com",
        "serviceAccount:pre-prod-migrate@example-project.iam.gserviceaccount.com",
        "serviceAccount:pre-prod-platform@example-project.iam.gserviceaccount.com",
        "serviceAccount:pre-prod-purge@example-project.iam.gserviceaccount.com",
      ])
      google-client-secret = toset(["serviceAccount:pre-prod-editor-runtime@example-project.iam.gserviceaccount.com"])
    }
    error_message = "The editor alone reads the sign-in client's secret; the five database logins (purge included) read the SQL CA; output-cleanup and scheduler hold neither (STY-267 S1, S2)."
  }
}

run "the_four_scheduled_jobs_are_scoped_to_their_own_accounts_and_subnets" {
  command = plan

  override_resource {
    target          = module.platform_operator[0].google_compute_subnetwork.this
    override_during = plan
    values          = { id = "the platform subnet" }
  }
  override_resource {
    target          = module.platform_operator[0].google_secret_manager_secret.this["platform-operator-output"]
    override_during = plan
    values          = { id = "projects/example-project/secrets/platform-operator-output" }
  }

  variables {
    migration_image   = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    platform_image    = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    purge_image       = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    editor_host       = "editor.example"
    google_allowed_hd = "example.com"
  }

  assert {
    condition = toset(keys(module.scheduled_job)) == toset(flatten(
      regexall("(?m)^(roadmaps-purge-[a-z-]+) = \"roadmaps_api[.]purge[.]", file("${path.module}/../../../apps/api/pyproject.toml"))
    )) && length(module.scheduled_job) == 4
    error_message = "All four purge/clean-up CLIs in apps/api/pyproject.toml are wired as scheduled jobs (STY-267 S1, S2)."
  }
  assert {
    condition = alltrue([
      for name in ["roadmaps-purge-transactions", "roadmaps-purge-sessions", "roadmaps-purge-invitations"] :
      module.scheduled_job[name].job.service_account == "pre-prod-purge@example-project.iam.gserviceaccount.com"
      && module.scheduled_job[name].job.subnetwork == "the isolated subnet"
      && endswith(module.scheduled_job[name].job.schedule, " */6 * * *")
      && module.scheduled_job[name].job.env == {
        ROADMAPS_PURGE_DATABASE_URL = "postgresql+psycopg://pre-prod-purge%40example-project.iam@database.example/roadmaps?sslmode=verify-ca&sslrootcert=/run/cloud-sql/server-ca.pem"
      }
      && module.scheduled_job[name].job.sql_ca_secret == "cloud-sql-server-ca"
    ])
    error_message = "The three DB purges run every 6 hours as pre-prod-purge on the isolated subnet with ROADMAPS_PURGE_DATABASE_URL and SQL CA alone (STY-267 S1)."
  }
  assert {
    condition = (
      module.scheduled_job["roadmaps-purge-operator-outputs"].job.service_account == "pre-prod-output-cleanup@example-project.iam.gserviceaccount.com"
      && module.scheduled_job["roadmaps-purge-operator-outputs"].job.subnetwork == "the platform subnet"
      && module.scheduled_job["roadmaps-purge-operator-outputs"].job.schedule == "0 */12 * * *"
      && length(module.scheduled_job["roadmaps-purge-operator-outputs"].job.env) == 0
      && module.scheduled_job["roadmaps-purge-operator-outputs"].job.sql_ca_secret == null
    )
    error_message = "Unread-output clean-up runs every 12 hours on the platform subnet as pre-prod-output-cleanup with zero DB env or SQL CA mount (STY-267 S2)."
  }
  assert {
    condition = (
      alltrue([
        for name, scheduled in module.scheduled_job :
        scheduled.invoker.project == "example-project"
        && scheduled.invoker.location == "europe-west2"
        && scheduled.invoker.job == name
        && scheduled.invoker.role == "roles/run.invoker"
        && scheduled.invoker.members == toset(["serviceAccount:pre-prod-scheduler@example-project.iam.gserviceaccount.com"])
      ])
      && length(setintersection(
        toset([for scheduled in module.scheduled_job : scheduled.invoker.job]),
        toset([
          google_cloud_run_v2_job.migrate[0].name,
          "roadmaps-create-tenant",
          "roadmaps-invite-admin",
          "roadmaps-revoke-invitation",
          "roadmaps-lookup-person",
          "roadmaps-disable-person",
          "roadmaps-enable-person",
          "roadmaps-remove-identity",
        ]),
      )) == 0
    )
    error_message = "pre-prod-scheduler holds roles/run.invoker on the four scheduled jobs alone, never api-migrate or any platform operator job (STY-267 S1, S4)."
  }
  assert {
    condition = (
      length(google_secret_manager_secret_iam_binding.output_cleanup) == 1
      && google_secret_manager_secret_iam_binding.output_cleanup[0].secret_id == "projects/example-project/secrets/platform-operator-output"
      && google_secret_manager_secret_iam_binding.output_cleanup[0].role == "projects/example-project/roles/roadmapsPlatformOutputCleaner"
      && google_secret_manager_secret_iam_binding.output_cleanup[0].members == toset(["serviceAccount:pre-prod-output-cleanup@example-project.iam.gserviceaccount.com"])
    )
    error_message = "pre-prod-output-cleanup holds the bootstrap-owned clean-up role on platform-operator-output alone (STY-267 S2, S4)."
  }
}

run "scheduled_jobs_without_platform_image_are_refused" {
  command = plan

  variables {
    migration_image = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    purge_image     = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  }

  expect_failures = [var.purge_image]
}

run "the_migration_comes_before_the_services" {
  command = plan

  variables {
    migration_image = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  }

  assert {
    condition     = length(google_cloud_run_v2_job.migrate) == 1 && length(module.service) == 0 && length(module.edge) == 0
    error_message = "With migration_image alone, the migration's job exists and neither a service nor a way in does."
  }
  assert {
    condition = { for e in google_cloud_run_v2_job.migrate[0].template[0].template[0].containers[0].env : e.name => e.value } == {
      ROADMAPS_MIGRATION_DATABASE_URL = "postgresql+psycopg://pre-prod-migrate%40example-project.iam@database.example/roadmaps?sslmode=verify-ca&sslrootcert=/run/cloud-sql/server-ca.pem"
    }
    error_message = "The migration alone holds the migration login's URL, in the one form the API admits (STY-254 S2)."
  }
  assert {
    condition = (
      "${google_cloud_run_v2_job.migrate[0].template[0].template[0].containers[0].volume_mounts[0].mount_path}/${google_cloud_run_v2_job.migrate[0].template[0].template[0].volumes[0].secret[0].items[0].path}" == "/run/cloud-sql/server-ca.pem"
      && google_cloud_run_v2_job.migrate[0].template[0].template[0].volumes[0].secret[0].secret == "cloud-sql-server-ca"
    )
    error_message = "The database's certificate authority is mounted where the URL names it."
  }
  assert {
    condition = [
      for v in google_cloud_run_v2_job.migrate[0].template[0].template[0].vpc_access : "${v.egress} ${v.network_interfaces[0].subnetwork}"
    ] == ["ALL_TRAFFIC the isolated subnet"]
    error_message = "The migration sends everything through the isolated subnet (STY-120 D13)."
  }
}

run "temporary_iap_for_both_services" {
  command = plan

  override_data {
    target = data.google_project.iap
    values = { number = "123" }
  }

  variables {
    migration_image              = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    service_image                = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    editor_host                  = "editor.example"
    public_host                  = "public.example"
    google_client_id             = "example-client"
    google_client_secret_version = "2"
    google_allowed_hd            = "example.com"
    temporary_iap_members        = ["domain:wales.nhs.uk", "user:developer@wales.nhs.uk"]
  }

  assert {
    condition = (
      one(google_project_service.iap).service == "iap.googleapis.com"
      && !one(google_project_service.iap).disable_on_destroy
      && one(google_project_iam_audit_config.iap).service == "iap.googleapis.com"
      && [for config in one(google_project_iam_audit_config.iap).audit_log_config : config.log_type] == ["DATA_WRITE"]
    )
    error_message = "Enable IAP without disabling it on retirement and audit only writes."
  }
  assert {
    condition = (
      module.edge[0].iap_backends == toset(["editor", "public-read"])
      && length(module.service) == 2
      && alltrue([for service in module.service : service.invoker == "serviceAccount:service-123@gcp-sa-iap.iam.gserviceaccount.com"])
    )
    error_message = "Both backends require IAP and both services check this project's IAP agent."
  }
}

run "each_service_takes_its_own_settings" {
  command = plan

  variables {
    migration_image              = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    service_image                = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    editor_host                  = "editor.example"
    public_host                  = "public.example"
    google_client_id             = "example-client"
    google_client_secret_version = "2"
    google_allowed_hd            = "example.com"
  }

  assert {
    condition = (
      length(google_project_service.iap) == 0 && length(google_project_iam_audit_config.iap) == 0
      && length(module.edge[0].iap_backends) == 0 && alltrue([for service in module.service : service.invoker == null])
    )
    error_message = "Normally stage 4 needs no IAP API, audit config or invoker."
  }
  assert {
    condition     = toset([for s in module.service : s.name]) == toset(["roadmaps", "roadmaps-public"])
    error_message = "With both images, both services exist."
  }
  assert {
    condition     = length(module.edge) == 1
    error_message = "The load balancer comes with the services it fronts."
  }
  assert {
    condition = local.services.roadmaps.env == {
      ROADMAPS_DATABASE_URL      = "postgresql+psycopg://pre-prod-editor-runtime%40example-project.iam@database.example/roadmaps?sslmode=verify-ca&sslrootcert=/run/cloud-sql/server-ca.pem"
      ROADMAPS_EDITOR_ORIGIN     = "https://editor.example"
      ROADMAPS_ALLOWED_HOSTS     = "editor.example"
      ROADMAPS_GOOGLE_CLIENT_ID  = "example-client"
      ROADMAPS_GOOGLE_ALLOWED_HD = "example.com"
      } && local.services.roadmaps.secret_env == {
      ROADMAPS_GOOGLE_CLIENT_SECRET = { secret = "google-client-secret", version = "2" }
    }
    error_message = "The editor takes every setting it needs to start, its client secret by reference."
  }
  assert {
    condition = local.services.roadmaps-public.env == {
      ROADMAPS_SERVE_MODE    = "public"
      ROADMAPS_DATABASE_URL  = "postgresql+psycopg://pre-prod-public-runtime%40example-project.iam@database.example/roadmaps?sslmode=verify-ca&sslrootcert=/run/cloud-sql/server-ca.pem"
      ROADMAPS_ALLOWED_HOSTS = "public.example"
    } && length(local.services.roadmaps-public.secret_env) == 0
    error_message = "The public read takes public mode's settings alone, which refuses to start beside another."
  }
  assert {
    condition     = local.services.roadmaps-public.vpc.subnetwork == "the isolated subnet" && local.services.roadmaps-public.vpc.egress == "ALL_TRAFFIC"
    error_message = "The public read sends everything through the isolated subnet (STY-120 D13)."
  }
}

run "the_platform_operator_jobs_take_their_own_login" {
  command = plan

  variables {
    migration_image   = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    platform_image    = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    editor_host       = "editor.example"
    google_allowed_hd = "example.com"
  }

  assert {
    condition = output.platform_config == {
      database_url           = "postgresql+psycopg://pre-prod-platform%40example-project.iam@database.example/roadmaps?sslmode=verify-ca&sslrootcert=/run/cloud-sql/server-ca.pem"
      editor_origin          = "https://editor.example"
      google_allowed_hd      = "example.com"
      operator_output_secret = "projects/example-project/secrets/platform-operator-output"
    }
    error_message = "The jobs log in as the platform account, open links on the editor's host, and a plan shows it all."
  }
  assert {
    condition     = length(module.service) == 0
    error_message = "The jobs need the migration, not the services."
  }
}

run "platform_operator_jobs_with_no_migration_are_refused" {
  command = plan

  variables {
    platform_image    = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    editor_host       = "editor.example"
    google_allowed_hd = "example.com"
  }

  expect_failures = [var.platform_image]
}

run "platform_operator_jobs_with_a_setting_missing_are_refused" {
  command = plan

  variables {
    migration_image = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    platform_image  = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    editor_host     = "editor.example"
  }

  expect_failures = [var.platform_image]
}

run "services_with_no_migration_are_refused" {
  command = plan

  variables {
    service_image                = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    editor_host                  = "editor.example"
    public_host                  = "public.example"
    google_client_id             = "example-client"
    google_client_secret_version = "2"
    google_allowed_hd            = "example.com"
  }

  expect_failures = [var.service_image]
}

run "services_with_a_setting_missing_are_refused" {
  command = plan

  variables {
    migration_image              = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    service_image                = "europe-west2-docker.pkg.dev/example-project/roadmaps/roadmaps@sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    editor_host                  = "editor.example"
    public_host                  = "public.example"
    google_client_id             = "example-client"
    google_client_secret_version = "2"
    google_allowed_hd            = "example.com"
    rate_limits                  = null
  }

  expect_failures = [var.service_image]
}

run "a_migration_image_from_another_project_is_refused" {
  command = plan

  variables {
    migration_image = "europe-west2-docker.pkg.dev/example-project-dev/roadmaps/roadmaps@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  }

  expect_failures = [var.migration_image]
}

run "a_migration_digest_with_no_repository_is_refused" {
  command = plan

  variables {
    migration_image = "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  }

  expect_failures = [var.migration_image]
}

run "a_host_that_is_not_a_bare_name_is_refused" {
  command = plan

  variables {
    editor_host = "https://editor.example"
    public_host = ""
  }

  expect_failures = [var.editor_host, var.public_host]
}

run "a_secret_version_by_alias_is_refused" {
  command = plan

  variables {
    google_client_secret_version = "latest"
  }

  expect_failures = [var.google_client_secret_version]
}

run "a_project_that_admits_service_account_keys_fails_closed" {
  command = plan

  override_data {
    target = data.external.org_policy["iam.managed.disableServiceAccountKeyCreation"]
    values = { result = { policy = "{\"spec\":{\"rules\":[{\"enforce\":false}]}}" } }
  }

  expect_failures = [terraform_data.org_policies_enforced]
}

run "a_project_that_admits_any_ingress_fails_closed" {
  command = plan

  override_data {
    target = data.external.org_policy["run.allowedIngress"]
    values = { result = { policy = "{\"spec\":{\"rules\":[{\"allowAll\":true}]}}" } }
  }

  expect_failures = [terraform_data.org_policies_enforced]
}

run "allow_the_workspace_domain_alone_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["domain:wales.nhs.uk"]
  }
}

run "allow_an_individual_user_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["user:operator@wales.nhs.uk"]
  }
}

run "refuse_everyone_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["user:operator@wales.nhs.uk", "allUsers"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_all_signed_in_users_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["user:operator@wales.nhs.uk", "allAuthenticatedUsers"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_another_domain_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["domain:wales.nhs.uk", "domain:example.com"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_an_uppercase_domain_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["domain:WALES.NHS.UK"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_a_subdomain_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["domain:sub.wales.nhs.uk"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_a_suffix_domain_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["domain:wales.nhs.uk.example.com"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_a_group_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["user:operator@wales.nhs.uk", "group:developers@wales.nhs.uk"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_uppercase_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["user:operator@wales.nhs.uk", "user:Developer@wales.nhs.uk"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_a_user_from_another_domain_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["user:operator@wales.nhs.uk", "user:outsider@example.com"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_an_empty_list_for_iap" {
  command = plan
  variables {
    temporary_iap_members = []
  }
  expect_failures = [var.temporary_iap_members]
}
