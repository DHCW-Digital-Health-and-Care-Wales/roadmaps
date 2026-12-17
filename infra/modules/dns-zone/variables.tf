locals {
  label = "[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?"
  fqdn  = "^(${local.label}\\.){2,}$"
}

variable "project_id" {
  description = "The project that owns the zone."
  type        = string
  nullable    = false
}

variable "zone_name" {
  description = "The managed zone's name within the project, not its DNS name."
  type        = string
  nullable    = false
}

variable "dns_name" {
  description = "The public zone apex, in lowercase with a trailing dot."
  type        = string
  nullable    = false

  validation {
    condition     = length(var.dns_name) <= 254 && can(regex(local.fqdn, var.dns_name))
    error_message = "Use a fully qualified domain name with a trailing dot and no wildcard."
  }
}

variable "child_delegations" {
  description = "Each direct child label and the absolute names of its authoritative servers."
  type        = map(list(string))
  default     = {}
  nullable    = false

  validation {
    condition = alltrue([
      for child, servers in var.child_delegations :
      can(regex("^${local.label}$", child)) && length("${child}.${var.dns_name}") <= 254
    ])
    error_message = "Each child must be a single lowercase DNS label that fits under the zone apex."
  }

  validation {
    condition = alltrue([
      for servers in var.child_delegations : servers != null && length(servers) > 0 && alltrue([
        for server in servers : server != null && length(server) <= 254 && can(regex(local.fqdn, server))
      ])
    ])
    error_message = "Give each child at least one fully qualified nameserver in lowercase with a trailing dot."
  }
}
