# Judges a project's effective organisation policies against what its environment requires
# (infra/org-policies.json). It reads nothing itself and creates nothing: the stack reads
# each of `constraints` and refuses to go on unless every result here is true.

locals {
  restricted = [for policy in [var.required.locations, var.required.ingress] : policy if policy != null]

  constraints = concat(var.required.enforced, local.restricted[*].constraint)

  rules = {
    for constraint in local.constraints :
    constraint => try(jsondecode(var.effective[constraint]).spec.rules, [])
  }
}
