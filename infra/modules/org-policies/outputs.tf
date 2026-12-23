output "constraints" {
  description = "Every constraint to read, known before any is read."
  value       = local.constraints
}

output "enforced" {
  description = "Whether each boolean constraint is enforced: every rule enforces it unconditionally."
  value = {
    for constraint in var.required.enforced :
    constraint => length(local.rules[constraint]) > 0 && alltrue([
      for rule in local.rules[constraint] :
      try(rule.enforce, false) == true && try(rule.condition, null) == null
    ])
  }
}

output "restricted" {
  description = "Whether each list constraint holds to its allowed values: every rule, unconditionally, allows only those (a rule that allows every value lists none). Locations may also be denied outright; ingress may not, since a service needs the one value it allows."
  value = {
    for policy in local.restricted :
    policy.constraint => length(local.rules[policy.constraint]) > 0 && alltrue([
      for rule in local.rules[policy.constraint] :
      try(rule.condition, null) == null && (
        (try(rule.denyAll, false) && policy.constraint != try(var.required.ingress.constraint, null)) || (
          length(try(rule.values.allowedValues, [])) > 0 &&
          length(setsubtract(try(rule.values.allowedValues, []), policy.allowed)) == 0
        )
      )
    ])
  }
}
