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
  description = "The one container's image, by digest."
  type        = string

  validation {
    condition     = can(regex("@sha256:[0-9a-f]{64}$", var.image))
    error_message = "The image is pinned by digest (ADR-021: promoted by digest, never rebuilt)."
  }
}

variable "env" {
  description = "The container's plain environment variables; never a secret's value."
  type        = map(string)
  default     = {}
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

variable "invokers" {
  description = "The members granted roles/run.invoker on the service; never allUsers or allAuthenticatedUsers (EPC-023 F4)."
  type        = list(string)

  validation {
    condition     = length(setintersection(toset(var.invokers), toset(["allUsers", "allAuthenticatedUsers"]))) == 0
    error_message = "No service grants allUsers or allAuthenticatedUsers the invoker role (EPC-023 F4)."
  }
}
