variable "project_id" {
  description = "The project that holds the repository."
  type        = string
}

variable "region" {
  description = "The repository's region: europe-west2, as every project uses (ADR-021)."
  type        = string

  validation {
    condition     = var.region == "europe-west2"
    error_message = "Every repository lives in europe-west2 (ADR-021)."
  }
}

variable "repository_id" {
  description = "The repository's name."
  type        = string
}

variable "description" {
  description = "What the repository holds."
  type        = string
}

variable "writers" {
  description = "The service accounts (`serviceAccount:` members) that may push to the repository: never a person."
  type        = list(string)

  validation {
    condition     = alltrue([for m in var.writers : startswith(m, "serviceAccount:")])
    error_message = "Only a service account may write to a repository, never a person or a group."
  }
}

variable "readers" {
  description = "The service accounts (`serviceAccount:` members) that may pull from the repository, beside the project's own Cloud Run service agent."
  type        = list(string)
  default     = []

  validation {
    condition     = alltrue([for m in var.readers : startswith(m, "serviceAccount:")])
    error_message = "Only a service account may be granted read on a repository here."
  }
}
