# The commands' own subnet, whose one way out besides the database is Secret Manager, where
# they leave an operator's output (ADR-019, STY-260 D4). The network has no default route
# and denies all other egress, so each part below opens that way and no other.

locals {
  # restricted.googleapis.com. One accepted risk: every Google API that VPC Service
  # Controls supports answers here, in any project, for whoever holds a token.
  secret_manager_vip = "199.36.153.4/30"
}

resource "google_compute_subnetwork" "this" {
  project                  = var.project_id
  name                     = "platform"
  network                  = var.network
  region                   = var.region
  ip_cidr_range            = var.subnet_cidr
  private_ip_google_access = true

  log_config {
    metadata = "INCLUDE_ALL_METADATA"
  }
}

# Google takes no other next hop for its APIs' addresses. The traffic stays inside Google.
resource "google_compute_route" "secret_manager" {
  project          = var.project_id
  name             = "secret-manager-vip"
  network          = var.network
  dest_range       = local.secret_manager_vip
  next_hop_gateway = "default-internet-gateway"
}

# By source range, not network tag, so no job is left out, or let in, by its tags.
resource "google_compute_firewall" "secret_manager" {
  project            = var.project_id
  name               = "allow-secret-manager-vip"
  network            = var.network
  direction          = "EGRESS"
  priority           = 1000
  source_ranges      = [google_compute_subnetwork.this.ip_cidr_range]
  destination_ranges = [local.secret_manager_vip]

  allow {
    protocol = "tcp"
    ports    = ["443"]
  }
}

# This one name, never `*.googleapis.com`: the zone answers for the whole network, and
# `PRIVATE_RANGES_ONLY` counts these addresses as internal. A workload on another subnet
# that called Secret Manager from its own code would be sent here and dropped by the
# firewall. None does: Cloud Run itself reads the secrets it mounts or sets.
resource "google_dns_managed_zone" "secret_manager" {
  project     = var.project_id
  name        = "secret-manager"
  dns_name    = "secretmanager.googleapis.com."
  description = "Secret Manager's restricted address, for the platform operator jobs"
  visibility  = "private"

  private_visibility_config {
    networks {
      network_url = var.network
    }
  }
}

resource "google_dns_record_set" "secret_manager" {
  project      = var.project_id
  managed_zone = google_dns_managed_zone.secret_manager.name
  name         = google_dns_managed_zone.secret_manager.dns_name
  type         = "A"
  ttl          = 300
  rrdatas      = [for host in range(4) : cidrhost(local.secret_manager_vip, host)]
}
