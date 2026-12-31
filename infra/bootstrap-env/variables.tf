# Every value comes from bootstrap.tfvars.json in the project's private config bucket,
# never a committed file (docs/operations/google-cloud-hosting.md). Zero `waived_org_policies`
# variable exists here: pre-prod and prod waive no organisation policy (STY-121 D6).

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

variable "alert_emails" {
  description = "Private notification email addresses for security guard alerts, keyed by non-sensitive label (such as `primary`, `secondary`). Never committed."
  type        = map(string)
  sensitive   = true
  nullable    = false

  validation {
    condition     = length(var.alert_emails) > 0 && alltrue([for _, addr in var.alert_emails : can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", addr))])
    error_message = "Provide at least one valid private alert email address."
  }
}

variable "policy_check_schedule" {
  description = "How often policy-check runs, as a cron schedule in UTC (default every 6 hours, matching STY-268 S3's 23.5-hour absence-alert window)."
  type        = string
  default     = "0 */6 * * *"
  nullable    = false
}

variable "app_deployed" {
  description = "Whether the environment's application stack is deployed (`false` for prod's initial bootstrap until STY-121; `true` for pre-prod)."
  type        = bool
  default     = false
  nullable    = false
}

variable "iap_backends" {
  description = "Per-backend set of serving backends currently fronted by IAP (`[\"editor\", \"public-read\"]`, `[\"editor\"]`, or `[]`). `deny` always has IAP off."
  type        = set(string)
  default     = []
  nullable    = false

  validation {
    condition     = alltrue([for b in var.iap_backends : contains(["editor", "public-read"], b)])
    error_message = "iap_backends may name only `editor` and/or `public-read`; `deny` always keeps IAP off."
  }
  validation {
    condition     = var.app_deployed || length(var.iap_backends) == 0
    error_message = "iap_backends must be empty when app_deployed is false."
  }
}

variable "non_iap_invocation_mode" {
  description = "Explicit Cloud Run invocation mode for any serving backend not in `iap_backends`: `invoker_iam_disabled` (Path A) or `iam_invokers` (Path B). Never assumed."
  type        = string
  default     = null

  validation {
    condition     = var.non_iap_invocation_mode == null || contains(["invoker_iam_disabled", "iam_invokers"], var.non_iap_invocation_mode)
    error_message = "non_iap_invocation_mode must be `invoker_iam_disabled`, `iam_invokers`, or null when every serving backend uses IAP."
  }
  validation {
    condition     = !var.app_deployed || length(var.iap_backends) == 2 || var.non_iap_invocation_mode != null
    error_message = "Set non_iap_invocation_mode explicitly whenever app_deployed is true and any serving backend has IAP off."
  }
}

variable "non_iap_invokers" {
  description = "Explicit `roles/run.invoker` members per Cloud Run service when `non_iap_invocation_mode == \"iam_invokers\"` (Path B)."
  type        = map(list(string))
  default     = {}
  nullable    = false

  validation {
    condition     = alltrue([for svc, members in var.non_iap_invokers : contains(["roadmaps", "roadmaps-public"], svc) && alltrue([for m in members : can(regex("^[A-Za-z]+:[^A-Z]+$", m))])])
    error_message = "Name only `roadmaps` or `roadmaps-public` with lowercase IAM members."
  }
}

variable "expected_jobs" {
  description = "Optional override for expected Cloud Run jobs when `app_deployed` is true (defaults to `api-migrate` plus the 7 platform and 4 scheduled purge jobs). Must be null or empty when `app_deployed` is false."
  type        = list(string)
  default     = null

  validation {
    condition     = var.app_deployed || var.expected_jobs == null || length(var.expected_jobs) == 0
    error_message = "expected_jobs must be empty when app_deployed is false."
  }
}

variable "operator_bindings" {
  description = "Project-level grants that policy-check admits beside this stack's, as role and lowercase primary member (for example the owner's temporary standing projectIamAdmin in pre-prod until STY-269)."
  type = list(object({
    role   = string
    member = string
  }))
  default  = []
  nullable = false

  validation {
    condition     = alltrue([for b in var.operator_bindings : can(regex("^[A-Za-z]+:[^A-Z]+$", b.member))])
    error_message = "Each operator binding's member is a type and an address in lowercase, as IAM stores it (DEF-049)."
  }
  validation {
    condition = alltrue([
      for b in var.operator_bindings :
      !contains(["roles/owner", "roles/editor", "roles/iam.serviceAccountTokenCreator"], b.role)
      && !endswith(b.role, "/roles/roadmapsInfraApplyImpersonator")
    ])
    error_message = "operator_bindings cannot admit project-level impersonation or basic roles; declare bounded impersonation via impersonation_operators alone (STY-312 S1, S3)."
  }
}

variable "impersonation_operators" {
  description = "Lowercase individual `user:` members admitted by policy-check for <=2h (7200s) conditional `roadmapsInfraApplyImpersonator` (`getAccessToken`) bindings on `<env>-infra-apply`."
  type        = set(string)
  default     = []
  nullable    = false

  validation {
    condition     = alltrue([for m in var.impersonation_operators : can(regex("^user:[a-z0-9._%+-]+@wales[.]nhs[.]uk$", m))])
    error_message = "impersonation_operators accepts only individual lowercase user:<name>@wales.nhs.uk accounts."
  }
}

variable "pubsub_topic_publishers" {
  description = "Expected exact `roles/pubsub.publisher` members per declared Pub/Sub topic (populated for `promote-check-start` and `promote-deploy-wake` in STY-265)."
  type        = map(list(string))
  default     = {}
  nullable    = false

  validation {
    condition     = alltrue(flatten([for _, members in var.pubsub_topic_publishers : [for m in members : can(regex("^[A-Za-z]+:[^A-Z]+$", m))]]))
    error_message = "Each Pub/Sub publisher member must use a lowercase address as IAM stores it."
  }
}
