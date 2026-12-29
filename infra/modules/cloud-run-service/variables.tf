variable "project_id" {
  description = "The project that holds the service."
  type        = string
}

variable "region" {
  description = "The service's region: europe-west2, as every project uses (ADR-021)."
  type        = string

  validation {
    condition     = var.region == "europe-west2"
    error_message = "Every service runs in europe-west2 (ADR-021)."
  }
}

variable "name" {
  description = "The service's name."
  type        = string
}

variable "service_account" {
  description = "The email of the user-managed service account the service runs as (EPC-023 F2)."
  type        = string
}

variable "image" {
  description = "The one container's image: the production image, by digest, from the project's own repository."
  type        = string

  validation {
    condition     = startswith(var.image, "${var.region}-docker.pkg.dev/${var.project_id}/roadmaps/roadmaps@") && can(regex("^sha256:[0-9a-f]{64}$", trimprefix(var.image, "${var.region}-docker.pkg.dev/${var.project_id}/roadmaps/roadmaps@")))
    error_message = "The image is `<region>-docker.pkg.dev/<project>/roadmaps/roadmaps@sha256:<digest>`: this project's own copy, promoted by digest and never rebuilt (ADR-021)."
  }
}

variable "env" {
  description = "The container's plain environment variables; never a secret's value."
  type        = map(string)

  validation {
    condition     = lookup(var.env, "ROADMAPS_ENV", "production") == "production"
    error_message = "ROADMAPS_ENV is `production` or left out: only `dev`'s own stack runs any other (ADR-018 EPC-023 amendments)."
  }
  validation {
    condition     = !contains(keys(var.env), "ROADMAPS_LOCAL_MOCK_OIDC_URL")
    error_message = "The mock sign-in runs in `dev` alone (ADR-018 EPC-023 amendments)."
  }
}

variable "secret_env" {
  description = "The environment variables Cloud Run reads from Secret Manager as an instance starts, each from one version of a secret in this project."
  type        = map(object({ secret = string, version = string }))

  validation {
    condition     = length(setintersection(keys(var.secret_env), ["ROADMAPS_ENV", "ROADMAPS_LOCAL_MOCK_OIDC_URL"])) == 0
    error_message = "ROADMAPS_ENV and the mock sign-in's URL are never set from a secret, whose value no check here sees (ADR-018 EPC-023 amendments)."
  }
}

variable "sql_ca" {
  description = "The version of the secret that holds the Cloud SQL server's certificate authority. Cloud Run mounts no regional secret, so it is a global one, replicated to europe-west2 alone."
  type        = object({ secret = string, version = string })
}

variable "vpc" {
  description = "The network and subnet the service sends from, and which traffic goes that way: `ALL_TRAFFIC`, or `PRIVATE_RANGES_ONLY`, which leaves the internet open to it."
  type        = object({ network = string, subnetwork = string, egress = string })
}

variable "port" {
  description = "The port the container listens on."
  type        = number
  default     = 8080
}

variable "cpu" {
  description = "The container's CPU limit."
  type        = string
  default     = "1"
}

variable "memory" {
  description = "The container's memory limit."
  type        = string
  default     = "512Mi"
}

variable "max_instances" {
  description = "The most instances the service scales to."
  type        = number
  default     = 1
}

variable "probe_host" {
  description = "The Host header the startup probe sends to /ready, the one HTTP probe: one of the API's allowed hosts (STY-118 D2)."
  type        = string
}

variable "invoker_iam_disabled" {
  description = "Whether Cloud Run skips the invoker check. Only pre-prod's temporary IAP mode needs the check (STY-291)."
  type        = bool
  default     = true
  nullable    = false
}

variable "invoker_members" {
  description = "The project's IAP service agent while the invoker check is on, nobody otherwise."
  type        = set(string)
  default     = []
  nullable    = false

  validation {
    condition     = length(var.invoker_members) == (var.invoker_iam_disabled ? 0 : 1)
    error_message = "Give exactly one invoker when Cloud Run checks IAM and none when it does not."
  }
  validation {
    condition     = alltrue([for member in var.invoker_members : can(regex("^serviceAccount:service-[0-9]+@gcp-sa-iap[.]iam[.]gserviceaccount[.]com$", member))])
    error_message = "Only an IAP service agent may invoke this service."
  }
}
