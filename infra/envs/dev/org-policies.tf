# Each organisation policy `dev` relies on is set by DHCW's organisation-policy
# administrators, not here: this stack reads each one's effective policy and fails
# closed, before it changes anything, when one is not enforced (EPC-023 F1, Design 2).
# One the owner waived for this project (STY-126 D3) is neither read nor judged.
# The script returns the policy alone; the token it reads it with stays in its process,
# never in state.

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

  # Every listed constraint the owner has not waived for this project.
  required = {
    enforced  = [for c in local.org_policies.enforced : c if !contains(var.waived_org_policies, c)]
    locations = contains(var.waived_org_policies, local.org_policies.locations.constraint) ? null : local.org_policies.locations
  }
  effective = { for constraint, policy in data.external.org_policy : constraint => policy.result.policy }
}

# Every resource in this stack depends on this, so nothing changes while a policy is off.
resource "terraform_data" "org_policies_enforced" {
  input = module.org_policies.enforced

  lifecycle {
    precondition {
      condition     = alltrue(values(module.org_policies.enforced))
      error_message = "Not enforced on this project: ${join(", ", [for c, on in module.org_policies.enforced : c if !on])}. DHCW's organisation-policy administrators enforce it, or the owner waives it for `dev` (docs/operations/google-cloud-hosting.md, step 3)."
    }
    precondition {
      condition     = alltrue(values(module.org_policies.restricted))
      error_message = "${local.org_policies.locations.constraint} does not restrict this project to ${join(", ", local.org_policies.locations.allowed)}."
    }
  }
}
