# The bootstrap stack with no Google credentials: the provider is mocked (STY-125 S3).
mock_provider "google" {}

variables {
  project_id                 = "example-project"
  project_number             = "123"
  github_app_installation_id = "1"
  config_writers             = ["group:operators@wales.nhs.uk"]
  alert_email                = "alerts@example.com"
  operator_bindings          = [{ role = "roles/owner", member = "group:operators@wales.nhs.uk" }]
}

run "dev_infra_apply_administers_no_iam_service_account_connection_or_deny_policy" {
  command = plan

  assert {
    condition = length(setintersection(toset(local.project_roles["dev-infra-apply"]), toset([
      "roles/owner", "roles/editor", "roles/iap.admin",
      "roles/cloudbuild.builds.editor", "roles/cloudbuild.builds.builder", "roles/cloudbuild.connectionViewer",
      "roles/resourcemanager.projectIamAdmin", "roles/iam.securityAdmin",
      "roles/iam.serviceAccountAdmin", "roles/iam.serviceAccountTokenCreator",
      "roles/cloudbuild.connectionAdmin", "roles/iam.denyAdmin",
      "roles/secretmanager.admin", "roles/secretmanager.secretAccessor",
    ]))) == 0
    error_message = "dev-infra-apply holds no role over IAM, service accounts, connections, deny policies or the token (STY-119 D26)."
  }
  assert {
    condition     = toset([for k, g in google_project_iam_member.service_account : g.role if g.member == "serviceAccount:dev-infra-apply@example-project.iam.gserviceaccount.com"]) == toset(local.project_roles["dev-infra-apply"])
    error_message = "dev-infra-apply's project roles are the declared ones."
  }
  assert {
    condition     = google_project_iam_custom_role.iap_service_policy_admin.permissions == toset(["iap.webServices.getIamPolicy", "iap.webServices.setIamPolicy"])
    error_message = "dev-infra-apply sets IAP policy on services alone, never at iap_web or iap_web/cloud_run-<region>."
  }
  assert {
    condition     = !contains(google_project_iam_custom_role.infra_apply_cloud_build.permissions, "cloudbuild.builds.update")
    error_message = "dev-infra-apply cannot cancel a build, a policy-check's included (STY-119 D30)."
  }
}

run "the_builders_neither_deploy_nor_act_as_anyone" {
  command = plan

  assert {
    condition = alltrue([
      for k, g in google_project_iam_member.service_account :
      g.role == "roles/logging.logWriter" if contains([
        "serviceAccount:dev-prod-builder@example-project.iam.gserviceaccount.com",
        "serviceAccount:dev-tools-builder@example-project.iam.gserviceaccount.com",
      ], g.member)
    ])
    error_message = "Builders hold logWriter alone at the project: no Cloud Run, deploy or serviceAccountUser (STY-119 S3)."
  }
  assert {
    condition = length([
      for k, g in google_service_account_iam_member.this : k
      if contains(["serviceAccount:dev-prod-builder@example-project.iam.gserviceaccount.com", "serviceAccount:dev-tools-builder@example-project.iam.gserviceaccount.com"], g.member)
    ]) == 0
    error_message = "Builders act as no service account."
  }
}

run "dev_app_deployer_acts_as_dev_runtime_alone_and_signs_only_as_itself" {
  command = plan

  assert {
    condition = toset([
      for k, g in local.service_account_grants : "${g.account} ${g.role}" if g.member == "dev-app-deployer"
      ]) == toset([
      "dev-runtime roles/iam.serviceAccountUser",
      "dev-app-deployer projects/example-project/roles/roadmapsSelfSignJwt",
    ])
    error_message = "dev-app-deployer holds serviceAccountUser on dev-runtime alone and signs as itself alone (STY-119 S3, D28)."
  }
  assert {
    condition     = google_project_iam_custom_role.self_sign_jwt.permissions == toset(["iam.serviceAccounts.signJwt"])
    error_message = "Its signing role signs JWTs and nothing else."
  }
  assert {
    condition = length(setintersection(toset(local.project_roles["dev-app-deployer"]), toset([
      "roles/artifactregistry.writer", "roles/artifactregistry.repoAdmin", "roles/artifactregistry.admin",
      "roles/run.admin", "roles/run.developer", "roles/iam.serviceAccountUser",
    ]))) == 0
    error_message = "dev-app-deployer holds no Artifact Registry write and no project-wide deploy or actAs."
  }
}

run "dev_policy_checker_reads_and_never_administers" {
  command = plan

  assert {
    condition     = alltrue([for r in local.project_roles["dev-policy-checker"] : !can(regex("[aA]dmin|[eE]ditor|owner|\\.writer$|TokenCreator|serviceAccountUser|secretAccessor", r))])
    error_message = "policy-check reads, never administers (STY-119 D27, D32)."
  }
  assert {
    condition     = alltrue([for p in google_project_iam_custom_role.iap_policy_reader.permissions : endswith(p, ".getIamPolicy")])
    error_message = "Its IAP role reads policies alone."
  }
}

run "the_token_is_read_by_cloud_builds_agent_alone" {
  command = plan

  assert {
    condition     = google_secret_manager_secret_iam_member.cloud_build_reads_token.member == "serviceAccount:service-123@gcp-sa-cloudbuild.iam.gserviceaccount.com" && google_secret_manager_secret_iam_member.cloud_build_reads_token.role == "roles/secretmanager.secretAccessor"
    error_message = "Cloud Build's service agent reads the token, by a grant on the secret alone (STY-119 D17)."
  }
  assert {
    condition     = length(google_secret_manager_secret_iam_member.cloud_build_refreshes_token) == 0
    error_message = "No version adder unless the browser flow needs it (STY-119 D14)."
  }
  assert {
    condition     = google_secret_manager_secret.github_token.replication[0].user_managed[0].replicas[0].location == "europe-west2"
    error_message = "The token stays in europe-west2."
  }
}

run "the_version_adder_is_opt_in" {
  command = plan

  variables {
    secret_version_adder = true
  }

  assert {
    condition     = length(google_secret_manager_secret_iam_member.cloud_build_refreshes_token) == 1
    error_message = "The variable grants the version adder."
  }
}

run "buckets_are_versioned_private_and_in_europe_west2" {
  command = plan

  assert {
    condition = alltrue([
      for b in google_storage_bucket.this :
      b.location == "EUROPE-WEST2" || b.location == "europe-west2"
    ]) && length(google_storage_bucket.this) == 3
    error_message = "Three buckets in europe-west2."
  }
  assert {
    condition = alltrue([
      for b in google_storage_bucket.this :
      b.uniform_bucket_level_access && b.public_access_prevention == "enforced" && b.versioning[0].enabled && !b.force_destroy
    ])
    error_message = "Each bucket is versioned, uniform-access and never public (STY-119 D17)."
  }
  assert {
    condition = toset([for g in google_storage_bucket_iam_member.config_reader : "${g.role} ${g.member}"]) == toset([
      "roles/storage.objectViewer serviceAccount:dev-infra-apply@example-project.iam.gserviceaccount.com",
      "roles/storage.objectViewer serviceAccount:dev-policy-checker@example-project.iam.gserviceaccount.com",
    ])
    error_message = "infra-apply and policy-check only read the config bucket (STY-119 D17)."
  }
  assert {
    condition = alltrue([
      for g in google_storage_bucket_iam_member.config_reader :
      g.condition[0].expression == "resource.name == \"projects/_/buckets/example-project-config/objects/dev.tfvars.json\""
    ])
    error_message = "They read dev's variables file alone, never the bootstrap's."
  }
  assert {
    condition     = toset([for g in google_storage_bucket_iam_member.config_writer : g.member]) == toset(["group:operators@wales.nhs.uk"])
    error_message = "The named writers alone write the config bucket (STY-119 D13)."
  }
}

run "audit_logs_cover_the_secret_cloud_build_storage_and_eventarc" {
  command = plan

  assert {
    condition = alltrue([
      for c in google_project_iam_audit_config.this :
      contains([for l in c.audit_log_config : l.log_type], "DATA_READ") && contains([for l in c.audit_log_config : l.log_type], "DATA_WRITE")
    ]) && toset(keys(google_project_iam_audit_config.this)) == toset(["secretmanager.googleapis.com", "cloudbuild.googleapis.com", "storage.googleapis.com", "eventarc.googleapis.com"])
    error_message = "Data Access audit logs for Secret Manager, Cloud Build and Cloud Storage (STY-119 D13, D17), and Eventarc, whose writes hold a trigger's change or deletion that the policy-check guard alert reads (DEF-047)."
  }
  assert {
    condition     = alltrue([for s in google_project_service.this : s.disable_on_destroy == false])
    error_message = "No API is disabled on destroy."
  }
}

run "infra_apply_runs_on_main_alone_and_policy_check_inline" {
  command = plan

  override_resource {
    target          = google_pubsub_topic.policy_check_schedule
    override_during = plan
    values          = { id = "projects/example-project/topics/policy-check-schedule" }
  }

  assert {
    condition     = google_cloudbuild_trigger.infra_apply[0].repository_event_config[0].push[0].branch == "^main$" && length(google_cloudbuild_trigger.infra_apply[0].repository_event_config[0].pull_request) == 0 && google_cloudbuild_trigger.infra_apply[0].included_files == null
    error_message = "infra-apply fires on a push to main alone, with no path filter (STY-119 D21)."
  }
  assert {
    condition     = google_cloudbuild_trigger.infra_apply[0].filename == "infra/cloudbuild/infra-apply.yaml"
    error_message = "infra-apply runs its repo-tracked config."
  }
  assert {
    condition = alltrue([
      for t in google_cloudbuild_trigger.policy_check :
      length(t.build) == 1 && t.filename == null && length(t.git_file_source) == 0 && length(t.source_to_build) == 0
    ])
    error_message = "policy-check's config is inline, never read from main (STY-119 D32)."
  }
  assert {
    condition     = strcontains(google_cloudbuild_trigger.policy_check["policy-check"].filter, "_UPSTREAM_TRIGGER.matches(\"^(infra-apply)$\")") && alltrue([for s in ["SUCCESS", "FAILURE", "INTERNAL_ERROR", "TIMEOUT", "CANCELLED", "EXPIRED"] : strcontains(google_cloudbuild_trigger.policy_check["policy-check"].filter, s)])
    error_message = "policy-check runs on every terminal infra-apply status (STY-119 D27)."
  }
  assert {
    condition     = toset(google_cloudbuild_trigger.policy_check["policy-check"].build[0].tags) == toset(["policy-check", "infra-apply-$_INFRA_BUILD_ID", "commit-$_COMMIT_SHA"])
    error_message = "policy-check tags its build with the infra-apply build and commit it checks (STY-119 D27)."
  }
  assert {
    condition     = google_cloud_scheduler_job.policy_check.paused == true
    error_message = "The schedule waits for the first infra-apply."
  }
  assert {
    condition     = google_cloudbuild_trigger.policy_check["policy-check-schedule"].pubsub_config[0].topic == "projects/example-project/topics/policy-check-schedule" && google_cloud_scheduler_job.policy_check.pubsub_target[0].topic_name == "projects/example-project/topics/policy-check-schedule"
    error_message = "policy-check also runs on the bootstrap-owned schedule."
  }
  assert {
    condition     = google_cloudbuild_trigger.policy_check["policy-check"].build[0].step[0].args[4] == base64gzip(jsonencode(local.policy_check_expected)) && google_cloudbuild_trigger.policy_check["policy-check"].build[0].step[0].args[3] == base64gzip(file("policy-check/policy_check.py"))
    error_message = "policy-check's step carries its evaluator and what bootstrap declares."
  }
  assert {
    condition = alltrue(flatten([
      for t in google_cloudbuild_trigger.policy_check : [for a in t.build[0].step[0].args : length(a) <= 10000]
    ]))
    error_message = "Every argument fits Cloud Build's 10,000 characters."
  }
  assert {
    condition = alltrue(flatten([
      for t in google_cloudbuild_trigger.policy_check : [for a in t.build[0].step[0].args : !strcontains(a, "$_")]
    ])) && google_cloudbuild_trigger.policy_check["policy-check"].build[0].step[0].env == tolist(["INFRA_BUILD_ID=$_INFRA_BUILD_ID", "CHECKED_COMMIT=$_COMMIT_SHA"])
    error_message = "The wake-up message's values reach the evaluator as environment variables, never as shell text."
  }
}

# Cloud Build refuses a trigger on its own `cloud-builds` topic (DEF-047): a relay the
# bootstrap owns copies each finished build to the wake topic of every trigger that wakes
# on it.
run "no_trigger_listens_on_cloud_builds_and_the_relay_wakes_each_on_its_upstreams" {
  command = plan

  override_resource {
    target          = google_pubsub_topic.cloud_builds
    override_during = plan
    values          = { id = "projects/example-project/topics/cloud-builds" }
  }
  override_resource {
    target          = google_pubsub_topic.policy_check_schedule
    override_during = plan
    values          = { id = "projects/example-project/topics/policy-check-schedule" }
  }
  override_resource {
    target          = google_pubsub_topic.wake["policy-check"]
    override_during = plan
    values          = { id = "projects/example-project/topics/policy-check-wake" }
  }
  override_resource {
    target          = google_pubsub_topic.wake["deploy-dev"]
    override_during = plan
    values          = { id = "projects/example-project/topics/deploy-dev-wake" }
  }
  override_resource {
    target          = google_workflows_workflow.relay
    override_during = plan
    values          = { id = "projects/example-project/locations/europe-west2/workflows/cloud-builds-relay" }
  }

  assert {
    condition = alltrue([
      for t in google_cloudbuild_trigger.policy_check : t.pubsub_config[0].topic != "projects/example-project/topics/cloud-builds"
    ]) && google_cloudbuild_trigger.policy_check["policy-check"].pubsub_config[0].topic == "projects/example-project/topics/policy-check-wake"
    error_message = "policy-check wakes on its own wake topic, never on cloud-builds, which Cloud Build refuses (DEF-047)."
  }
  assert {
    condition = jsondecode(google_workflows_workflow.relay.user_env_vars["ROUTES"]) == {
      "projects/example-project/topics/policy-check-wake" = ["infra-apply"]
      "projects/example-project/topics/deploy-dev-wake"   = ["build-dev-tools", "build-prod", "infra-apply", "policy-check"]
    }
    error_message = "The relay wakes policy-check on infra-apply alone, and deploy-dev on its four upstream builds."
  }
  assert {
    condition = alltrue([
      for name, wake in local.pipeline.wakes : !contains(wake.upstream, name)
    ])
    error_message = "No trigger wakes on its own builds, whose messages lack what its bindings read (a policy-check build carries no COMMIT_SHA)."
  }
  assert {
    condition     = google_workflows_workflow.relay.user_env_vars["TERMINAL_STATUSES"] == "SUCCESS,FAILURE,INTERNAL_ERROR,TIMEOUT,CANCELLED,EXPIRED"
    error_message = "The relay drops all but finished builds."
  }
  assert {
    condition = (
      google_eventarc_trigger.relay.transport[0].pubsub[0].topic == "projects/example-project/topics/cloud-builds"
      && google_eventarc_trigger.relay.destination[0].workflow == "projects/example-project/locations/europe-west2/workflows/cloud-builds-relay"
      && toset([for m in google_eventarc_trigger.relay.matching_criteria : "${m.attribute}=${m.value}"]) == toset(["type=google.cloud.pubsub.topic.v1.messagePublished"])
      && google_eventarc_trigger.relay.service_account == "dev-build-relay@example-project.iam.gserviceaccount.com"
      && google_eventarc_trigger.relay.location == "europe-west2"
    )
    error_message = "Eventarc hands each cloud-builds message to the relay workflow, as dev-build-relay, in europe-west2."
  }
  assert {
    condition     = google_workflows_workflow.relay.service_account == "dev-build-relay@example-project.iam.gserviceaccount.com" && google_workflows_workflow.relay.region == "europe-west2"
    error_message = "The relay workflow runs as dev-build-relay, in europe-west2."
  }
  assert {
    condition     = google_workflows_workflow.relay.source_contents == file("relay/workflow.yaml")
    error_message = "The relay workflow runs its committed source."
  }
  assert {
    condition     = alltrue([for api in ["eventarc.googleapis.com", "workflows.googleapis.com", "workflowexecutions.googleapis.com"] : contains(keys(google_project_service.this), api)])
    error_message = "Eventarc, Workflows and Workflow Executions are enabled."
  }
}

run "dev_build_relay_starts_workflows_and_acts_as_no_one" {
  command = plan

  override_resource {
    target          = google_pubsub_topic.wake["policy-check"]
    override_during = plan
    values          = { id = "projects/example-project/topics/policy-check-wake" }
  }
  override_resource {
    target          = google_pubsub_topic.wake["deploy-dev"]
    override_during = plan
    values          = { id = "projects/example-project/topics/deploy-dev-wake" }
  }

  assert {
    condition     = local.project_roles["dev-build-relay"] == ["roles/workflows.invoker"] && length([for k, g in google_service_account_iam_member.this : k if g.member == "serviceAccount:dev-build-relay@example-project.iam.gserviceaccount.com"]) == 0
    error_message = "dev-build-relay starts workflows and acts as no one."
  }
  assert {
    condition = {
      for k, g in google_pubsub_topic_iam_member.relay_publishes : g.topic => "${g.role} ${g.member}"
      } == {
      "projects/example-project/topics/policy-check-wake" = "roles/pubsub.publisher serviceAccount:dev-build-relay@example-project.iam.gserviceaccount.com"
      "projects/example-project/topics/deploy-dev-wake"   = "roles/pubsub.publisher serviceAccount:dev-build-relay@example-project.iam.gserviceaccount.com"
    }
    error_message = "dev-build-relay publishes to the wake topics alone."
  }
}

run "policy_check_allows_no_one_at_the_higher_iap_levels" {
  command = plan

  assert {
    condition     = local.policy_check_expected.allowed.iap_web == [] && local.policy_check_expected.allowed.iap_web_region == []
    error_message = "No grant at iap_web or iap_web/cloud_run-<region> is declared."
  }
  assert {
    condition     = local.policy_check_expected.allowed.iap_service == [{ role = "roles/iap.httpsResourceAccessor", member = "serviceAccount:dev-app-deployer@example-project.iam.gserviceaccount.com" }]
    error_message = "dev-app-deployer is the one declared accessor beside the variables file's people (STY-119 D28)."
  }
  assert {
    condition     = contains(local.policy_check_expected.allowed.project, { role = "roles/owner", member = "group:operators@wales.nhs.uk" })
    error_message = "The operators' declared grants are allowed."
  }
}

run "six_guard_alerts_rate_limited_and_closing_on_their_own" {
  command = plan

  override_resource {
    target          = google_cloudbuild_trigger.policy_check["policy-check"]
    override_during = plan
    values          = { trigger_id = "t-policy-check" }
  }
  override_resource {
    target          = google_cloudbuild_trigger.policy_check["policy-check-schedule"]
    override_during = plan
    values          = { trigger_id = "t-policy-check-schedule" }
  }

  assert {
    condition = length(google_monitoring_alert_policy.guard) == 6 && alltrue([
      for a in google_monitoring_alert_policy.guard :
      a.alert_strategy[0].notification_rate_limit[0].period != null && a.alert_strategy[0].auto_close != null && length(a.conditions[0].condition_matched_log) == 1
    ]) && strcontains(google_monitoring_alert_policy.guard["policy-check"].conditions[0].condition_matched_log[0].filter, "CancelBuild$")
    error_message = "Six log-match alerts, rate-limited, auto-closing (STY-119 D30, STY-126 D3)."
  }
  assert {
    condition     = strcontains(google_monitoring_alert_policy.guard["service-account-key"].conditions[0].condition_matched_log[0].filter, "(CreateServiceAccountKey|UploadServiceAccountKey)$")
    error_message = "Creating or uploading any service account key alerts (STY-126 D3)."
  }
  assert {
    condition = alltrue([for m in ["(UpdateWorkflow|DeleteWorkflow)$", "(UpdateTrigger|DeleteTrigger)$", "workflows/cloud-builds-relay$", "triggers/cloud-builds-relay$"] :
      strcontains(google_monitoring_alert_policy.guard["policy-check"].conditions[0].condition_matched_log[0].filter, m)
    ])
    error_message = "A change to or deletion of the relay that wakes policy-check alerts (DEF-047)."
  }
  assert {
    condition     = strcontains(google_monitoring_alert_policy.guard["secret-access"].conditions[0].condition_matched_log[0].filter, "NOT protoPayload.authenticationInfo.principalEmail=\"service-123@gcp-sa-cloudbuild.iam.gserviceaccount.com\"") && strcontains(google_monitoring_alert_policy.guard["secret-access"].conditions[0].condition_matched_log[0].filter, "RepositoryManager\\.(FetchReadToken|FetchReadWriteToken)$")
    error_message = "Secret reads and token-access calls by anyone but Cloud Build's agent alert."
  }
}

run "policy_check_judges_every_organisation_policy_unless_waived" {
  command = plan

  assert {
    condition     = local.policy_check_expected.org_policies == jsondecode(file("../org-policies.json")) && length(local.policy_check_expected.waived_org_policies) == 0
    error_message = "With no waiver, policy-check judges every organisation policy infra/org-policies.json lists."
  }
}

run "a_waived_organisation_policy_is_left_out_of_policy_check" {
  command = plan

  variables {
    waived_org_policies = ["iam.disableServiceAccountKeyCreation", "gcp.resourceLocations", "run.managed.requireInvokerIam"]
  }

  assert {
    condition     = length(local.policy_check_expected.org_policies.enforced) == 0 && local.policy_check_expected.org_policies.locations == null
    error_message = "A waived constraint is neither read nor judged (STY-126 D3)."
  }
  assert {
    condition     = local.policy_check_expected.waived_org_policies == tolist(["gcp.resourceLocations", "iam.disableServiceAccountKeyCreation", "run.managed.requireInvokerIam"])
    error_message = "policy-check holds the waiver list, sorted, to compare with the dev variables file's."
  }
}

run "a_waiver_names_a_listed_organisation_policy" {
  command = plan

  variables {
    waived_org_policies = ["iam.allowedPolicyMemberDomains"]
  }

  expect_failures = [var.waived_org_policies]
}

run "nothing_connects_until_the_app_is_installed" {
  command = plan

  variables {
    github_app_installation_id = ""
  }

  assert {
    condition     = length(google_cloudbuildv2_connection.github) == 0 && length(google_cloudbuild_trigger.infra_apply) == 0
    error_message = "The connection and infra-apply wait for the App's installation."
  }
}

# IAM stores an address in lowercase, so policy-check could never match this grant
# (DEF-049); a type's own capitals, as in `serviceAccount:`, are IAM's.
run "an_operator_binding_with_a_capital_letter_is_refused" {
  command = plan

  variables {
    operator_bindings = [
      { role = "roles/owner", member = "group:operators@wales.nhs.uk" },
      { role = "roles/viewer", member = "user:Developer@wales.nhs.uk" },
    ]
  }

  expect_failures = [var.operator_bindings]
}

run "an_operator_binding_for_a_service_account_is_accepted" {
  command = plan

  variables {
    operator_bindings = [
      { role = "roles/owner", member = "serviceAccount:operator-deployer@example-project.iam.gserviceaccount.com" },
    ]
  }
}

run "a_service_account_cannot_write_the_config_bucket" {
  command = plan

  variables {
    config_writers = ["serviceAccount:dev-infra-apply@example-project.iam.gserviceaccount.com"]
  }

  expect_failures = [var.config_writers]
}

run "the_schedule_runs_once_dev_is_applied" {
  command = plan

  variables {
    dev_applied = true
  }

  assert {
    condition     = google_cloud_scheduler_job.policy_check.paused == false
    error_message = "dev_applied starts policy-check's schedule."
  }
}

run "bootstrap_owned_triggers_run_as_their_own_accounts" {
  command = plan

  assert {
    condition = {
      for name in ["infra-apply", "policy-check", "policy-check-schedule"] :
      name => local.pipeline.triggers[name].service_account
      } == {
      "infra-apply"           = "dev-infra-apply"
      "policy-check"          = "dev-policy-checker"
      "policy-check-schedule" = "dev-policy-checker"
    }
    error_message = "pipeline.json names each bootstrap-owned trigger's own account: a change here changes who the bootstrap's triggers run as."
  }
}
