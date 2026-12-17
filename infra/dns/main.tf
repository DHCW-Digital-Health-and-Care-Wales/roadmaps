resource "google_project_service" "dns" {
  project            = var.project_id
  service            = "dns.googleapis.com"
  disable_on_destroy = false
}

module "zone" {
  source = "../modules/dns-zone"

  project_id        = google_project_service.dns.project
  zone_name         = "roadmaps"
  dns_name          = var.dns_name
  child_delegations = var.child_delegations
}
