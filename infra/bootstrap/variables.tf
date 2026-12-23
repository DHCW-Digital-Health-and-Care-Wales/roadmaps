# Every value comes from the bootstrap variables file in the project's private config
# bucket, never a committed file (docs/operations/google-cloud-hosting.md).

variable "project_id" {
  description = "The `dev` project's ID."
  type        = string
}

variable "project_number" {
  description = "The `dev` project's number, which names its service agents."
  type        = string

  validation {
    condition     = can(regex("^[0-9]+$", var.project_number))
    error_message = "A project number is digits alone."
  }
}

variable "region" {
  description = "Every regional resource's region (ADR-021)."
  type        = string
  default     = "europe-west2"

  validation {
    condition     = var.region == "europe-west2"
    error_message = "Every resource lives in europe-west2 (ADR-021)."
  }
}

variable "github_app_installation_id" {
  description = "The Google Cloud Build GitHub App's installation on this repository alone, taken out of band. Empty until the App is installed and the token's first version added; the connection, its repository link and the infra-apply trigger wait for it."
  type        = string
  default     = ""
}

variable "secret_version_adder" {
  description = "Whether Cloud Build's service agent may add versions to the token's secret: only if STY-126's bootstrap test shows an expiring, self-refreshing browser-flow token needs it (STY-119 D14)."
  type        = bool
  default     = false
}

variable "config_writers" {
  description = "Who may write the config bucket, by role in the runbook and by account in DHCW's private governance record: whoever writes the IAP list decides who reaches `dev` on the next apply (STY-119 D13)."
  type        = list(string)

  validation {
    condition     = length(var.config_writers) > 0 && alltrue([for m in var.config_writers : can(regex("^(user|group):", m))])
    error_message = "Named people or groups write the config bucket."
  }
}

variable "operator_bindings" {
  description = "The project's own grants that policy-check allows beside this stack's, as role and member: the operators' and the platform team's, from DHCW's private governance record, each member's primary address in lowercase (STY-119 D27; DEF-049)."
  type = list(object({
    role   = string
    member = string
  }))
  default = []

  validation {
    condition     = alltrue([for b in var.operator_bindings : can(regex("^[A-Za-z]+:[^A-Z]+$", b.member))])
    error_message = "Each operator binding's member is a type and an address in lowercase, as IAM stores it, so policy-check can match its grant (DEF-049)."
  }
}

variable "alert_email" {
  description = "Where the guard alerts go (STY-119 D30)."
  type        = string
  sensitive   = true
}

variable "policy_check_schedule" {
  description = "How often policy-check runs between merges, as a cron schedule in UTC (STY-119 D27)."
  type        = string
  default     = "0 */6 * * *"
}

variable "dev_applied" {
  description = "Whether infra-apply has made `dev`: until then policy-check's schedule stays paused, since every check would fail on a project with no `dev` to check (docs/operations/google-cloud-hosting.md, step 8)."
  type        = bool
  default     = false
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
