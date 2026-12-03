terraform {
  required_version = ">= 1.17.2, < 2.0.0"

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

  # The bucket comes from infra-apply (-backend-config="bucket=..."), never this file
  # (EPC-023, Public-repository infrastructure hygiene).
  backend "gcs" {
    prefix = "dev"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}
