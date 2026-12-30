variable "project_id" {
  description = "The project that holds the Cloud Run job and Cloud Scheduler job."
  type        = string
  nullable    = false
}

variable "region" {
  description = "The region of both jobs: europe-west2, as every project uses (ADR-021)."
  type        = string
  nullable    = false

  validation {
    condition     = var.region == "europe-west2"
    error_message = "Every scheduled job runs in europe-west2 (ADR-021)."
  }
}

variable "name" {
  description = "The name shared by the Cloud Run v2 job and its Cloud Scheduler job."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,61}[a-z0-9]$", var.name))
    error_message = "A Cloud Run job name: lowercase letters, digits and inner hyphens, 2 to 63 characters."
  }
}

variable "description" {
  description = "What this scheduled job does, shown on the Cloud Scheduler job."
  type        = string
  nullable    = false
}

variable "image" {
  description = "The production image this job runs, by digest, from the project's own repository."
  type        = string
  nullable    = false

  validation {
    condition     = startswith(var.image, "${var.region}-docker.pkg.dev/${var.project_id}/roadmaps/roadmaps@") && can(regex("^sha256:[0-9a-f]{64}$", trimprefix(var.image, "${var.region}-docker.pkg.dev/${var.project_id}/roadmaps/roadmaps@")))
    error_message = "The image is `<region>-docker.pkg.dev/<project>/roadmaps/roadmaps@sha256:<digest>`: this project's own copy, promoted by digest and never rebuilt (ADR-021)."
  }
}

variable "command" {
  description = "The fixed isolated-mode command argv; args is left unset so nothing is appended."
  type        = list(string)
  nullable    = false

  validation {
    condition     = length(var.command) > 0 && alltrue([for part in var.command : trimspace(part) != ""])
    error_message = "Give a non-empty command argv with no blank elements."
  }
}

variable "service_account" {
  description = "The email of the service account the Cloud Run job runs as."
  type        = string
  nullable    = false
}

variable "scheduler_service_account" {
  description = "The email of the scheduler service account granted roles/run.invoker on this job alone."
  type        = string
  nullable    = false
}

variable "schedule" {
  description = "Standard five-field unix-cron schedule."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[0-9*/,-]+ [0-9*/,-]+ [0-9*/,-]+ [0-9*/,-]+ [0-9*/,-]+$", var.schedule))
    error_message = "Give a five-field unix-cron expression."
  }
}

variable "time_zone" {
  description = "The IANA time zone the schedule runs in."
  type        = string
  default     = "UTC"
  nullable    = false
}

variable "timeout" {
  description = "Maximum runtime of one task execution."
  type        = string
  default     = "600s"
  nullable    = false
}

variable "vpc" {
  description = "The VPC network and subnetwork for Direct VPC egress; egress is fixed to ALL_TRAFFIC."
  type = object({
    network    = string
    subnetwork = string
  })
  nullable = false
}

variable "env" {
  description = "Environment variables passed to the container; empty for jobs that need none."
  type        = map(string)
  default     = {}
  nullable    = false
}

variable "sql_ca" {
  description = "Pinned Cloud SQL server CA secret version mounted at /run/cloud-sql/server-ca.pem, or null for jobs with no database access."
  type = object({
    secret  = string
    version = string
  })
  default = null

  validation {
    condition     = var.sql_ca == null || can(regex("^[1-9][0-9]*$", var.sql_ca.version))
    error_message = "Pin the Cloud SQL CA secret to a numeric version, never `latest`."
  }
}
