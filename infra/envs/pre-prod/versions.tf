terraform {
  required_version = ">= 1.17.3, < 2.0.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "8.12.0"
    }
    external = {
      source  = "hashicorp/external"
      version = "2.4.2"
    }
  }

  # The bucket is passed at init, never here (docs/operations/google-cloud-hosting.md).
  backend "gcs" {
    prefix = "pre-prod"
  }
}

provider "google" {
  project = var.project_id
  region  = local.region
}
