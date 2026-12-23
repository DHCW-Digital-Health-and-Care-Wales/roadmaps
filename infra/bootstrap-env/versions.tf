terraform {
  required_version = ">= 1.17.3, < 2.0.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "8.12.0"
    }
  }

  # Beside infra/dns/'s prefix, in the bucket this stack imports. Its name is passed at
  # init, never here (docs/operations/google-cloud-hosting.md).
  backend "gcs" {
    prefix = "bootstrap"
  }
}

provider "google" {
  project = var.project_id
}
