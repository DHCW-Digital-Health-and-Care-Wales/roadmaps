terraform {
  required_version = ">= 1.17.3, < 2.0.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "8.12.0"
    }
  }

  # Pass the bootstrap bucket at init. Only infra/bootstrap-env/ imports and owns it.
  backend "gcs" {
    prefix = "dns"
  }
}

provider "google" {
  project = var.project_id
}
