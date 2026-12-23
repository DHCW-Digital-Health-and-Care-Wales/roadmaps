# The private values come from the variables file in the project's config bucket
# (docs/operations/google-cloud-hosting.md); infra-apply passes commit_sha and
# state_bucket. None is ever committed (STY-119 D13, D17).

variable "project_id" {
  description = "The `dev` project's ID."
  type        = string
}

variable "project_number" {
  description = "The `dev` project's number, which names its service agents and its run.app host."
  type        = string

  validation {
    condition     = can(regex("^[0-9]+$", var.project_number))
    error_message = "A project number is digits alone."
  }
}

variable "region" {
  description = "Every resource's region (ADR-021)."
  type        = string
  default     = "europe-west2"

  validation {
    condition     = var.region == "europe-west2"
    error_message = "Every resource lives in europe-west2 (ADR-021)."
  }
}

variable "iap_members" {
  description = "The people IAP admits to `dev`: individual NHS Wales accounts as `user:<name>@wales.nhs.uk`, by primary address in lowercase, as IAM stores them (STY-119 D8, D12; DEF-049)."
  type        = list(string)
  # Staff email addresses: kept out of plans and infra-apply's build logs.
  sensitive = true

  validation {
    condition     = alltrue([for m in var.iap_members : can(regex("^user:[a-z0-9._%+-]+@wales\\.nhs\\.uk$", m))])
    error_message = "IAP admits only individual wales.nhs.uk accounts, written in lowercase as IAM stores them, so policy-check can match each grant (STY-119 D8, D12; DEF-049)."
  }
}

variable "commit_sha" {
  description = "The commit infra-apply applies, which must descend from the last one applied (STY-119 D21)."
  type        = string

  validation {
    condition     = can(regex("^[0-9a-f]{40}$", var.commit_sha))
    error_message = "A full commit SHA."
  }
}

variable "state_bucket" {
  description = "This stack's state bucket, read for the commit last applied."
  type        = string
}

variable "waived_org_policies" {
  description = "Organisation policies from `dev`'s part of infra/org-policies.json that this project does not require enforced: an exception the owner accepts for `dev` alone, with its compensating controls, recorded in DHCW's private governance record and never in this repository (STY-126 D3). bootstrap.tfvars.json and dev.tfvars.json list the same. pre-prod and prod waive none."
  type        = list(string)
  default     = []

  validation {
    condition     = alltrue([for c in var.waived_org_policies : contains(local.org_policy_constraints, c)])
    error_message = "A waiver names a constraint infra/org-policies.json lists for `dev`."
  }
}
