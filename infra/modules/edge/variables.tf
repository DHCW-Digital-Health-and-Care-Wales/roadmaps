locals {
  label = "[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?"
}

variable "project_id" {
  description = "The project that holds the edge, its Cloud Run services and its DNS zone."
  type        = string
  nullable    = false
}

variable "region" {
  description = "The region of the Cloud Run services and the request logs (ADR-021)."
  type        = string
  nullable    = false
}

variable "dns_zone" {
  description = "The name of the delegated Cloud DNS zone within the project (infra/dns/), not its DNS name."
  type        = string
  nullable    = false
}

variable "editor" {
  description = "The editor's host name, with no scheme or port, and the Cloud Run service behind it."
  type        = object({ host = string, service = string })
  nullable    = false

  validation {
    condition     = length(var.editor.host) <= 253 && can(regex("^${local.label}([.]${local.label})+$", var.editor.host))
    error_message = "A host name alone, in lowercase, with no scheme, port, path or wildcard."
  }
}

variable "public_read" {
  description = "The public read's host name, with no scheme or port, and the Cloud Run service behind it."
  type        = object({ host = string, service = string })
  nullable    = false

  validation {
    condition     = length(var.public_read.host) <= 253 && can(regex("^${local.label}([.]${local.label})+$", var.public_read.host))
    error_message = "A host name alone, in lowercase, with no scheme, port, path or wildcard."
  }
  validation {
    condition     = var.public_read.host != var.editor.host
    error_message = "The editor and the public read each have their own host (ADR-020)."
  }
}

# Private, so it has no default: no threshold or interval is ever committed
# (docs/operations/google-cloud-hosting.md).
variable "rate_limits" {
  description = "How many requests one address may make to each route or host, and in how many seconds. Google takes only certain intervals."
  type = object({
    sign_in           = object({ count = number, interval_sec = number })
    callback          = object({ count = number, interval_sec = number })
    invitation_lookup = object({ count = number, interval_sec = number })
    editor            = object({ count = number, interval_sec = number })
    public_read       = object({ count = number, interval_sec = number })
  })
  nullable = false

  validation {
    condition = alltrue([
      for limit in values(var.rate_limits) :
      try(alltrue([for n in [limit.count, limit.interval_sec] : n >= 1 && floor(n) == n]), false)
    ])
    error_message = "Give every limit a count and an interval_sec, each a whole number above zero."
  }
}

variable "virtual_patches" {
  description = "Emergency rules, in order, that refuse what each Cloud Armor expression matches on both hosts, or only log it in preview. Empty but in an emergency (docs/operations/google-cloud-hosting.md)."
  type        = list(object({ expression = string, preview = bool }))
  default     = []
  nullable    = false

  validation {
    condition     = alltrue([for patch in var.virtual_patches : try(trimspace(patch.expression) != "" && patch.preview != null, false)])
    error_message = "Give every patch an expression, since one without would match every request, and say whether it is a preview."
  }
  validation {
    condition     = length(var.virtual_patches) <= 1000
    error_message = "At most 1000, so that each comes before the rate limits."
  }
}

variable "request_log_readers" {
  description = "Who may always read the request logs, which hold addresses and sign-in codes: `user:` or `group:` members. Empty where people take a time-bound grant instead."
  type        = set(string)
  default     = []
  nullable    = false

  validation {
    condition     = alltrue([for member in var.request_log_readers : can(regex("^(user|group):[^@]+@[^@]+$", member))])
    error_message = "Name people or groups, never a whole domain, a basic role's holders or everyone."
  }
}

variable "temporary_iap_members" {
  description = "Temporary IAP on both pre-prod hosts accepts domain:wales.nhs.uk or lowercase user:<name>@wales.nhs.uk members. Null keeps normal access and Cloud CDN (STY-291)."
  type        = set(string)
  default     = null
  sensitive   = true

  validation {
    condition = var.temporary_iap_members == null || (
      length(var.temporary_iap_members) > 0 &&
      alltrue([
        for member in var.temporary_iap_members :
        member == "domain:wales.nhs.uk" || can(regex("^user:[a-z0-9._%+-]+@wales[.]nhs[.]uk$", member))
      ])
    )
    error_message = "Use null or a non-empty set of domain:wales.nhs.uk or individual lowercase user:<name>@wales.nhs.uk primary addresses."
  }
}
