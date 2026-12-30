# Every value comes from bootstrap.tfvars.json in the project's private config bucket,
# never a committed file (docs/operations/google-cloud-hosting.md).

variable "project_id" {
  description = "The environment's own project ID."
  type        = string
  nullable    = false
}

variable "environment" {
  description = "Which environment the project holds: it names the service accounts and the environment's state bucket. `dev` has its own bootstrap, infra/bootstrap/."
  type        = string
  nullable    = false

  validation {
    condition     = contains(["pre-prod", "prod"], var.environment)
    error_message = "This stack bootstraps pre-prod or prod; infra/bootstrap/ bootstraps dev."
  }
}

variable "region" {
  description = "Every regional resource's region (ADR-021)."
  type        = string
  default     = "europe-west2"
  nullable    = false

  validation {
    condition     = var.region == "europe-west2"
    error_message = "Every resource lives in europe-west2 (ADR-021)."
  }
}

variable "lock_audit_logs" {
  description = "Gates the irreversible 730-day lock on audit-logs and the project deletion lien (STY-267 D5). Keep false during synthetic proof at 30 days; flip to true only after every log class is verified."
  type        = bool
  default     = false
  nullable    = false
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

variable "request_log_readers" {
  description = "Who may always read the request logs, which hold addresses and sign-in codes: `user:` or `group:` members. Empty while operators take time-bound grants."
  type        = set(string)
  default     = []
  nullable    = false

  validation {
    condition     = alltrue([for member in var.request_log_readers : can(regex("^(user|group):[^@]+@[^@]+$", member))])
    error_message = "Name people or groups, never a whole domain, a basic role's holders or everyone."
  }
}
