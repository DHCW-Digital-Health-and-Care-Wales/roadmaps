variable "required" {
  description = "One environment's part of infra/org-policies.json: the boolean constraints to be enforced, and the list constraints with the only values each may allow. `dev` leaves out any the owner waived (STY-126 D3); pre-prod and prod waive none (STY-121 D6)."
  type = object({
    enforced  = list(string)
    locations = optional(object({ constraint = string, allowed = list(string) }))
    ingress   = optional(object({ constraint = string, allowed = list(string) }))
  })
  nullable = false
}

variable "effective" {
  description = "Each constraint's effective policy on the project, as the Organization Policy API's JSON. One that is missing or malformed counts as not enforced."
  type        = map(string)
  nullable    = false
}
