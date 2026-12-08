resource "google_service_account" "this" {
  for_each = local.project_roles

  account_id   = each.key
  display_name = each.key

  depends_on = [google_project_service.this]
}

resource "google_project_iam_member" "service_account" {
  for_each = merge([
    for name, roles in local.project_roles : {
      for role in roles : "${name} ${role}" => { name = name, role = role }
    }
  ]...)

  project = var.project_id
  role    = each.value.role
  member  = local.sa_member[each.value.name]

  depends_on = [
    google_service_account.this,
    google_project_iam_custom_role.iap_policy_reader,
    google_project_iam_custom_role.iap_service_policy_admin,
    google_project_iam_custom_role.infra_apply_cloud_build,
  ]
}

resource "google_service_account_iam_member" "this" {
  for_each = local.service_account_grants

  service_account_id = google_service_account.this[each.value.account].name
  role               = each.value.role
  member             = local.sa_member[each.value.member]

  depends_on = [google_service_account.this, google_project_iam_custom_role.self_sign_jwt]
}

# Signing a JWT as itself, and nothing else of serviceAccountTokenCreator's
# (STY-119 D28).
resource "google_project_iam_custom_role" "self_sign_jwt" {
  role_id     = "roadmapsSelfSignJwt"
  title       = "Sign a JWT as itself"
  description = "Granted on dev-app-deployer to itself alone, for deploy-dev's check through IAP."
  permissions = ["iam.serviceAccounts.signJwt"]
}

# Reading IAP's policy and settings at each level, and nothing of IAP's admin
# (STY-119 D27; the settings STY-162 D2).
resource "google_project_iam_custom_role" "iap_policy_reader" {
  role_id     = "roadmapsIapPolicyReader"
  title       = "Read IAP policies and settings"
  description = "For policy-check, which reads every IAP level's policy and settings in dev."
  permissions = [
    "iap.web.getIamPolicy",
    "iap.webTypes.getIamPolicy",
    "iap.webServices.getIamPolicy",
    "iap.webServiceVersions.getIamPolicy",
    "iap.projects.getSettings",
    "iap.web.getSettings",
    "iap.webTypes.getSettings",
    "iap.webServices.getSettings",
  ]
}

# Setting IAP's policy on a service, the one IAP level infra/envs/dev/ grants at, and
# nothing of IAP's admin: a grant at `iap_web` or `iap_web/cloud_run-<region>` needs
# another role, which nothing holds (STY-119 D26, D27).
resource "google_project_iam_custom_role" "iap_service_policy_admin" {
  role_id     = "roadmapsIapServicePolicyAdmin"
  title       = "Set IAP policies on services"
  description = "For infra-apply, which grants IAP's accessor role on the dev service."
  permissions = [
    "iap.webServices.getIamPolicy",
    "iap.webServices.setIamPolicy",
  ]
}

# What infra-apply needs of Cloud Build to manage the `dev` stack's triggers (create,
# update and delete map to builds.create) and link them to the repository, and nothing
# that cancels a build or reads the connection (STY-119 D26, D30).
resource "google_project_iam_custom_role" "infra_apply_cloud_build" {
  role_id     = "roadmapsInfraApplyCloudBuild"
  title       = "Manage dev's Cloud Build triggers"
  description = "For infra-apply: the dev stack's triggers, never a build's cancellation."
  permissions = [
    "cloudbuild.builds.create",
    "cloudbuild.builds.get",
    "cloudbuild.builds.list",
    "cloudbuild.repositories.get",
    "cloudbuild.repositories.list",
  ]
}
