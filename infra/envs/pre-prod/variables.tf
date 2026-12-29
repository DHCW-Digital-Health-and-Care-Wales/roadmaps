# Every value comes from pre-prod.tfvars.json in the project's private config bucket, never
# a committed file (docs/operations/google-cloud-hosting.md). Those that default to null
# wait for the application: the database comes first, then the migration, then the
# services and the platform operator jobs.

variable "project_id" {
  description = "The `pre-prod` project's ID."
  type        = string
  nullable    = false
}

variable "migration_image" {
  description = "The production image, as the runbook's verified copy printed it, that api-migrate runs. Null until Phase 1 sign-off and bootstrap.sql."
  type        = string
  default     = null

  validation {
    condition     = var.migration_image == null || (startswith(var.migration_image, "${local.image_repository}@") && can(regex("^sha256:[0-9a-f]{64}$", trimprefix(var.migration_image, "${local.image_repository}@"))))
    error_message = "The migration's image is `<region>-docker.pkg.dev/<project>/roadmaps/roadmaps@sha256:<digest>`, this project's own copy (ADR-021)."
  }
}

variable "service_image" {
  description = "The production image, as the runbook's verified copy printed it, that both services run; the service module holds it to this project's repository. Null until api-migrate has succeeded from an image that holds every revision this one needs."
  type        = string
  default     = null

  validation {
    condition     = var.service_image == null || var.migration_image != null
    error_message = "Set migration_image, apply it and run api-migrate before setting service_image: no service starts on a database that has not been migrated."
  }
  validation {
    condition = var.service_image == null || alltrue([
      for setting in [var.editor_host, var.public_host, var.google_client_id, var.google_client_secret_version, var.google_allowed_hd, var.rate_limits] :
      setting != null
    ])
    error_message = "With service_image, set editor_host, public_host, google_client_id, google_client_secret_version, google_allowed_hd and rate_limits too."
  }
}

variable "platform_image" {
  description = "The production image, as the runbook's verified copy printed it, that the platform operator jobs run; their module holds it to this project's repository. Null until api-migrate has succeeded from an image that holds every revision this one needs."
  type        = string
  default     = null

  validation {
    condition = var.platform_image == null || alltrue([
      for setting in [var.migration_image, var.editor_host, var.google_allowed_hd] : setting != null
    ])
    error_message = "With platform_image, set migration_image, editor_host and google_allowed_hd too, and run api-migrate first."
  }
}

variable "editor_host" {
  description = "The editor's host name, with no scheme or port."
  type        = string
  default     = null

  validation {
    condition     = var.editor_host == null || can(regex("^[a-z0-9-]+([.][a-z0-9-]+)+$", var.editor_host))
    error_message = "A host name alone, in lowercase, with no scheme, port or path."
  }
}

variable "public_host" {
  description = "The public read's host name, with no scheme or port."
  type        = string
  default     = null

  validation {
    condition     = var.public_host == null || can(regex("^[a-z0-9-]+([.][a-z0-9-]+)+$", var.public_host))
    error_message = "A host name alone, in lowercase, with no scheme, port or path."
  }
}

variable "google_client_id" {
  description = "The client ID of `pre-prod`'s Internal Google Workspace sign-in client."
  type        = string
  default     = null
}

variable "google_client_secret_version" {
  description = "The number of the google-client-secret version the editor reads, never `latest`: changing it is what rolls a new secret out, or back."
  type        = string
  default     = null

  validation {
    condition     = var.google_client_secret_version == null || can(regex("^[1-9][0-9]*$", var.google_client_secret_version))
    error_message = "A secret version's number, never `latest`."
  }
}

variable "google_allowed_hd" {
  description = "The Google Workspace domains that may sign in, separated by commas."
  type        = string
  default     = null
}

variable "rate_limits" {
  description = "What one address may send, for each limit the edge module names. Never committed: a limit tells an attacker how fast to go."
  type = object({
    sign_in           = object({ count = number, interval_sec = number })
    callback          = object({ count = number, interval_sec = number })
    invitation_lookup = object({ count = number, interval_sec = number })
    editor            = object({ count = number, interval_sec = number })
    public_read       = object({ count = number, interval_sec = number })
  })
  default = null
}

variable "virtual_patches" {
  description = "Emergency Cloud Armor rules, as the runbook's emergency steps write them."
  type        = list(object({ expression = string, preview = bool }))
  default     = []
}

variable "request_log_readers" {
  description = "Who may always read the request logs. Empty while operators take time-bound grants."
  type        = set(string)
  default     = []
}

variable "audit_log_readers" {
  description = "Who may always read the audit logs: `user:` or `group:` members. Empty while operators take time-bound grants."
  type        = set(string)
  default     = []
  nullable    = false

  validation {
    condition     = alltrue([for member in var.audit_log_readers : can(regex("^(user|group):[^@]+@[^@]+$", member))])
    error_message = "Name people or groups, never a whole domain, a basic role's holders or everyone."
  }
}

variable "temporary_iap_members" {
  description = "Private IAP allow-list from stage 4 accepts domain:wales.nhs.uk or lowercase user:<name>@wales.nhs.uk members. Follow the hosting runbook before returning to null (STY-291)."
  type        = set(string)
  default     = null
  sensitive   = true

  validation {
    condition     = var.temporary_iap_members == null || length(var.temporary_iap_members) > 0
    error_message = "Supply at least one IAP member. To retire IAP, follow the hosting runbook and set the list to null."
  }
  validation {
    condition = var.temporary_iap_members == null || alltrue([
      for member in var.temporary_iap_members :
      member == "domain:wales.nhs.uk" || can(regex("^user:[a-z0-9._%+-]+@wales[.]nhs[.]uk$", member))
    ])
    error_message = "Use domain:wales.nhs.uk or an individual lowercase primary address in the form user:<name>@wales.nhs.uk for each IAP member."
  }
}
