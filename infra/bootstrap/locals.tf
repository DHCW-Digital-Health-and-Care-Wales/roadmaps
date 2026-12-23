locals {
  github_owner      = "DHCW-Digital-Health-and-Care-Wales"
  github_repository = "roadmaps"
  connected         = var.github_app_installation_id != ""

  # The pipeline's trigger names, accounts and configs, which deploy-dev reads too.
  pipeline = jsondecode(file("${path.module}/../cloudbuild/pipeline.json"))

  # The organisation policies `dev` requires enforced, less any the owner waived for
  # this project (STY-126 D3): what policy-check reads and judges.
  org_policies           = jsondecode(file("${path.module}/../org-policies.json")).dev
  org_policy_constraints = concat(local.org_policies.enforced, [local.org_policies.locations.constraint])
  required_org_policies = {
    enforced  = [for c in local.org_policies.enforced : c if !contains(var.waived_org_policies, c)]
    locations = contains(var.waived_org_policies, local.org_policies.locations.constraint) ? null : local.org_policies.locations
  }

  cloud_build_agent = "serviceAccount:service-${var.project_number}@gcp-sa-cloudbuild.iam.gserviceaccount.com"

  # Bucket names derive from the project's ID, so none is committed.
  buckets = {
    bootstrap-state = "${var.project_id}-bootstrap-state"
    dev-state       = "${var.project_id}-dev-state"
    config          = "${var.project_id}-config"
  }

  # The `dev` stack's private variables file in the config bucket, which infra-apply
  # applies and policy-check reads IAP's accessors from.
  dev_variables_object = "dev.tfvars.json"

  # policy-check's evaluator: the file in this repository, and the config bucket's object
  # its trigger fetches and checks against the file's hash (STY-162 D1).
  policy_check_source = "${path.module}/policy-check/policy_check.py"
  policy_check_object = "policy_check.py"

  # The seven user-managed service accounts (STY-119 D26; dev-build-relay, DEF-047), and
  # every project-level role each holds. dev-infra-apply holds no role that administers
  # IAM, service accounts, connections or deny policies (projectIamAdmin,
  # serviceAccountAdmin, connectionAdmin, denyAdmin): this stack, run by an operator, owns
  # those (STY-119 D26). Resource-level grants (a repository's writer, the service's
  # deployer, IAP's accessors) are infra/envs/dev/'s.
  project_roles = {
    dev-infra-apply = [
      "roles/run.admin",
      "roles/artifactregistry.admin",
      # IAP's policy on each `dev` service alone, never at a higher IAP level.
      local.custom_roles.iap_service_policy_admin,
      # Managing triggers needs builds.create, get and list alone; no role that can
      # cancel a build (builds.update), so it cannot stop a policy-check, nor read the
      # connection's details.
      local.custom_roles.infra_apply_cloud_build,
      "roles/orgpolicy.policyViewer",
      "roles/serviceusage.serviceUsageConsumer",
      "roles/logging.logWriter",
    ]
    # Builders write logs and their own repository, nothing else: no Cloud Run, no
    # deploy, no acting as anyone (STY-119 S3).
    dev-prod-builder  = ["roles/logging.logWriter"]
    dev-tools-builder = ["roles/logging.logWriter"]
    # Re-reads builds and reads provenance; deploys through its grant on the service.
    dev-app-deployer = [
      "roles/logging.logWriter",
      "roles/cloudbuild.builds.viewer",
      "roles/containeranalysis.occurrences.viewer",
    ]
    dev-runtime = []
    # Reads, within `dev` alone, what it checks (STY-119 D32): never IAP's or any
    # other admin role, and nothing above the project.
    dev-policy-checker = [
      "roles/logging.logWriter",
      "roles/cloudbuild.builds.viewer",
      "roles/iam.securityReviewer",
      "roles/run.viewer",
      "roles/orgpolicy.policyViewer",
      local.custom_roles.iap_policy_reader,
    ]
    # Starts the relay workflow on each cloud-builds message (DEF-047); it publishes to
    # the wake topics by a grant on each topic alone, and acts as no one.
    dev-build-relay = ["roles/workflows.invoker"]
  }

  # Who may act as, or sign as, each service account (STY-119 D26, D28):
  # dev-infra-apply creates the triggers that run as the builders and the deployer, and
  # the service that runs as dev-runtime; dev-app-deployer deploys that service and
  # signs its own JWT for the post-deploy check through IAP.
  service_account_grants = {
    "dev-infra-apply/dev-prod-builder"  = { account = "dev-prod-builder", role = "roles/iam.serviceAccountUser", member = "dev-infra-apply" }
    "dev-infra-apply/dev-tools-builder" = { account = "dev-tools-builder", role = "roles/iam.serviceAccountUser", member = "dev-infra-apply" }
    "dev-infra-apply/dev-app-deployer"  = { account = "dev-app-deployer", role = "roles/iam.serviceAccountUser", member = "dev-infra-apply" }
    "dev-infra-apply/dev-runtime"       = { account = "dev-runtime", role = "roles/iam.serviceAccountUser", member = "dev-infra-apply" }
    "dev-app-deployer/dev-runtime"      = { account = "dev-runtime", role = "roles/iam.serviceAccountUser", member = "dev-app-deployer" }
    "dev-app-deployer/self-sign"        = { account = "dev-app-deployer", role = local.custom_roles.self_sign_jwt, member = "dev-app-deployer" }
  }

  # Named here, not from the roles' resources, so each grant's key is known at plan.
  custom_roles = {
    self_sign_jwt            = "projects/${var.project_id}/roles/roadmapsSelfSignJwt"
    iap_policy_reader        = "projects/${var.project_id}/roles/roadmapsIapPolicyReader"
    iap_service_policy_admin = "projects/${var.project_id}/roles/roadmapsIapServicePolicyAdmin"
    infra_apply_cloud_build  = "projects/${var.project_id}/roles/roadmapsInfraApplyCloudBuild"
  }

  # Named from the project's ID, so each grant is known at plan; each grant waits for
  # its account to exist.
  sa_email  = { for name in keys(local.project_roles) : name => "${name}@${var.project_id}.iam.gserviceaccount.com" }
  sa_member = { for name, email in local.sa_email : name => "serviceAccount:${email}" }
}
