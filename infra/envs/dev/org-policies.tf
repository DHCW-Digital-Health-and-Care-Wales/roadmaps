# Each organisation policy `dev` relies on is set by DHCW's organisation-policy
# administrators, not here: this stack reads each one's effective policy and fails
# closed, before it changes anything, when one is not enforced (EPC-023 F1, Design 2).
# One the owner waived for this project (STY-126 D3) is neither read nor judged.
# The script returns the policy alone; the token it reads it with stays in its process,
# never in state.

data "external" "org_policy" {
  for_each = toset(local.required_org_policy_constraints)

  program = ["sh", "${path.module}/scripts/effective-org-policy.sh"]
  query = {
    project    = var.project_id
    constraint = each.value
  }
}

locals {
  # Every listed constraint the owner has not waived for this project.
  required_org_policy_constraints = [for c in local.org_policy_constraints : c if !contains(var.waived_org_policies, c)]

  org_policy_rules = {
    for constraint, policy in data.external.org_policy :
    constraint => try(jsondecode(policy.result.policy).spec.rules, [])
  }

  # A boolean constraint is enforced when every rule enforces it unconditionally.
  org_policy_enforced = {
    for constraint in local.org_policies.enforced :
    constraint => length(local.org_policy_rules[constraint]) > 0 && alltrue([
      for rule in local.org_policy_rules[constraint] :
      try(rule.enforce, false) == true && try(rule.condition, null) == null
    ]) if contains(local.required_org_policy_constraints, constraint)
  }

  # Resource locations hold to the UK when every rule allows only UK values, or none
  # (a rule that allows every location lists no values).
  resource_locations_uk_only = !contains(local.required_org_policy_constraints, local.org_policies.locations.constraint) || (length(local.org_policy_rules[local.org_policies.locations.constraint]) > 0 && alltrue([
    for rule in local.org_policy_rules[local.org_policies.locations.constraint] :
    try(rule.condition, null) == null && (
      try(rule.denyAll, false) || (
        length(try(rule.values.allowedValues, [])) > 0 &&
        length(setsubtract(try(rule.values.allowedValues, []), local.org_policies.locations.allowed)) == 0
      )
    )
  ]))
}

# Every resource in this stack depends on this, so nothing changes while a policy is off.
resource "terraform_data" "org_policies_enforced" {
  input = local.org_policy_enforced

  lifecycle {
    precondition {
      condition     = alltrue(values(local.org_policy_enforced))
      error_message = "Not enforced on this project: ${join(", ", [for c, on in local.org_policy_enforced : c if !on])}. DHCW's organisation-policy administrators enforce it, or the owner waives it for `dev` (docs/operations/google-cloud-hosting.md, step 3)."
    }
    precondition {
      condition     = local.resource_locations_uk_only
      error_message = "${local.org_policies.locations.constraint} does not restrict this project to ${join(", ", local.org_policies.locations.allowed)}."
    }
  }
}
