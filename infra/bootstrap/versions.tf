terraform {
  required_version = ">= 1.17.2, < 2.0.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "8.12.0"
    }
  }

  # The bucket is this stack's own, created by hand first and then imported
  # (docs/operations/google-cloud-hosting.md); its name is passed at init, never here.
  backend "gcs" {
    prefix = "bootstrap"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}
