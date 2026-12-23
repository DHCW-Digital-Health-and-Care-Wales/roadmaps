# Each organisation policy `pre-prod` relies on is set by DHCW's organisation-policy
# administrators, not here: this stack reads each one's effective policy and fails closed,
# before it changes anything, when one is not enforced. It has no waiver (STY-121 D6).

data "external" "org_policy" {
  for_each = toset(module.org_policies.constraints)

  program = ["sh", "${path.module}/../../scripts/effective-org-policy.sh"]
  query = {
    project    = var.project_id
    constraint = each.value
  }
}

module "org_policies" {
  source = "../../modules/org-policies"

  required  = jsondecode(file("${path.module}/../../org-policies.json")).pre-prod
  effective = { for constraint, policy in data.external.org_policy : constraint => policy.result.policy }
}

# Every resource in this stack depends on this, so nothing changes while a policy is off.
resource "terraform_data" "org_policies_enforced" {
  input = merge(module.org_policies.enforced, module.org_policies.restricted)

  lifecycle {
    precondition {
      condition     = alltrue(values(merge(module.org_policies.enforced, module.org_policies.restricted)))
      error_message = "Not held to infra/org-policies.json on this project: ${join(", ", [for c, held in merge(module.org_policies.enforced, module.org_policies.restricted) : c if !held])}. DHCW's organisation-policy administrators set it; pre-prod waives none (docs/operations/google-cloud-hosting.md)."
    }
  }
}
