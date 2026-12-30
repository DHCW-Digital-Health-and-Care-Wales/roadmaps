# `pre-prod`'s own network, and no default one (EPC-023 F3). Cloud Run sends from the two
# subnets here and the `platform` subnet (modules/platform-operator/, shared with the
# unread-output clean-up job), and Cloud SQL is peered in on a private range. There is no
# Cloud NAT and no external address (ADR-021 STY-120 amendments).

resource "google_compute_network" "this" {
  name                    = "roadmaps"
  auto_create_subnetworks = false
  # No way to the internet (STY-260 D4). Google acts on this only as it makes the network:
  # the runbook has an operator check for a default route, and delete one made before it.
  delete_default_routes_on_create = true

  depends_on = [terraform_data.org_policies_enforced]
}

# Neither reaches Google's APIs through this network, by decision (STY-120 D13).
#trivy:ignore:AVD-GCP-0075
resource "google_compute_subnetwork" "this" {
  for_each = {
    # Sends only what is bound for a private address this way. Its other traffic, to
    # Google's sign-in, goes straight to the internet, unrestricted: a named residual risk
    # until the project holds real data or Entra is added (STY-120 D13).
    editor = "10.10.0.0/26"
    # Sends everything this way (roadmaps-public, api-migrate and the three DB purge jobs).
    isolated = "10.10.0.64/26"
  }

  name                     = each.key
  network                  = google_compute_network.this.id
  region                   = local.region
  ip_cidr_range            = each.value
  private_ip_google_access = false

  log_config {
    metadata = "INCLUDE_ALL_METADATA"
  }
}

# Private Service Access: the range Google puts Cloud SQL in, peered with this network.
resource "google_compute_global_address" "cloud_sql" {
  name          = "cloud-sql"
  network       = google_compute_network.this.id
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  address       = "10.20.0.0"
  prefix_length = 20
}

resource "google_service_networking_connection" "cloud_sql" {
  network                 = google_compute_network.this.id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.cloud_sql.name]
}

# These let everything on this network connect to PostgreSQL and nothing else; the platform
# operator module adds its own subnet's one other way out. Neither rule names a target, so
# no service or subnet is left out for want of a tag. Both are IPv4, as every subnet is.
resource "google_compute_firewall" "deny_egress" {
  name               = "deny-egress"
  network            = google_compute_network.this.id
  direction          = "EGRESS"
  priority           = 65534
  destination_ranges = ["0.0.0.0/0"]

  deny {
    protocol = "all"
  }
}

resource "google_compute_firewall" "allow_cloud_sql" {
  name               = "allow-cloud-sql"
  network            = google_compute_network.this.id
  direction          = "EGRESS"
  priority           = 1000
  destination_ranges = ["${google_compute_global_address.cloud_sql.address}/${google_compute_global_address.cloud_sql.prefix_length}"]

  allow {
    protocol = "tcp"
    ports    = ["5432"]
  }
}
