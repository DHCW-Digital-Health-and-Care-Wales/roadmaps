variable "project_id" {
  description = "The project that holds the jobs, their secrets and their network."
  type        = string
  nullable    = false
}

variable "region" {
  description = "The region of the jobs, their subnet and their secrets: europe-west2, as every project uses (ADR-021)."
  type        = string
  nullable    = false

  validation {
    condition     = var.region == "europe-west2"
    error_message = "Every job runs, and every secret is kept, in europe-west2 (ADR-021)."
  }
}

variable "image" {
  description = "The production image every job runs, by digest, from the project's own repository."
  type        = string
  nullable    = false

  validation {
    condition     = startswith(var.image, "${var.region}-docker.pkg.dev/${var.project_id}/roadmaps/roadmaps@") && can(regex("^sha256:[0-9a-f]{64}$", trimprefix(var.image, "${var.region}-docker.pkg.dev/${var.project_id}/roadmaps/roadmaps@")))
    error_message = "The image is `<region>-docker.pkg.dev/<project>/roadmaps/roadmaps@sha256:<digest>`: this project's own copy, promoted by digest and never rebuilt (ADR-021)."
  }
}

variable "service_account" {
  description = "The email of the platform operator commands' own service account."
  type        = string
  nullable    = false
}

variable "network" {
  description = "The ID of the network the jobs send from. It must have no default route and deny egress by default."
  type        = string
  nullable    = false
}

variable "subnet_cidr" {
  description = "The IPv4 range of the subnet the module makes for the jobs."
  type        = string
  nullable    = false

  validation {
    condition     = can(cidrnetmask(var.subnet_cidr)) && try(tonumber(split("/", var.subnet_cidr)[1]) <= 26, false)
    error_message = "An IPv4 range of a /26 at least, which Direct VPC egress needs."
  }
}

variable "sql_ca" {
  description = "The version of the secret that holds the Cloud SQL server's certificate authority, which the service account must already be able to read."
  type        = object({ secret = string, version = string })
  nullable    = false
}

variable "database_url" {
  description = "The service account's own database login, as the API takes it: no password (STY-254 S2)."
  type        = string
  nullable    = false
}

variable "editor_host" {
  description = "The editor's host name, with no scheme or port, which an invitation's link opens."
  type        = string
  nullable    = false
}

variable "google_allowed_hd" {
  description = "The Google Workspace domains that may sign in, separated by commas."
  type        = string
  nullable    = false
}
