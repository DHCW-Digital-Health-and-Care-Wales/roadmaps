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
