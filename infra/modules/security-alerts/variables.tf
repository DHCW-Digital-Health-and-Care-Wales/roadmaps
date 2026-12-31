variable "project_id" {
  description = "The project that holds the security alert policies and notification channels."
  type        = string
  nullable    = false
}

variable "environment" {
  description = "Which non-dev environment these alerts protect (`pre-prod` or `prod`)."
  type        = string
  nullable    = false

  validation {
    condition     = contains(["pre-prod", "prod"], var.environment)
    error_message = "security-alerts protects pre-prod or prod."
  }
}

variable "alert_emails" {
  description = "Private alert email addresses keyed by a non-sensitive label (such as `primary`, `secondary`). Zero addresses appear in committed files or Terraform resource addresses."
  type        = map(string)
  sensitive   = true
  nullable    = false

  validation {
    condition     = length(var.alert_emails) > 0 && alltrue([for _, addr in var.alert_emails : can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", addr))])
    error_message = "Provide at least one valid private alert email address."
  }
}

variable "policy_check_trigger_ids" {
  description = "Cloud Build trigger IDs for `policy-check` runs whose failures alert."
  type        = list(string)
  nullable    = false

  validation {
    condition     = length(var.policy_check_trigger_ids) > 0 && alltrue([for id in var.policy_check_trigger_ids : length(trimspace(id)) > 0])
    error_message = "Provide at least one policy-check trigger ID."
  }
}

variable "additional_notification_channels" {
  description = "Optional extra Cloud Monitoring notification channel resource IDs (for example mobile push channels added in STY-268)."
  type        = list(string)
  default     = []
  nullable    = false
}
