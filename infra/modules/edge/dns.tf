# Each host's address and certificate, proved by DNS-01 in the delegated zone (STY-240),
# whose apex keeps no address until the public site moves there (EPC-028).

locals {
  hosts = {
    editor      = var.editor
    public-read = var.public_read
  }
}

data "google_dns_managed_zone" "this" {
  project = var.project_id
  name    = var.dns_zone
}

# IPv4 alone, as the rate limits are written for: no AAAA record.
resource "google_compute_global_address" "this" {
  project    = var.project_id
  name       = "edge"
  ip_version = "IPV4"
}

resource "google_dns_record_set" "host" {
  for_each = local.hosts

  project      = var.project_id
  managed_zone = data.google_dns_managed_zone.this.name
  name         = "${each.value.host}."
  type         = "A"
  ttl          = 300
  rrdatas      = [google_compute_global_address.this.address]

  lifecycle {
    precondition {
      condition     = endswith("${each.value.host}.", ".${data.google_dns_managed_zone.this.dns_name}")
      error_message = "Each host is a name under the delegated zone's apex, never the apex itself."
    }
  }
}

resource "google_certificate_manager_dns_authorization" "this" {
  for_each = local.hosts

  project = var.project_id
  name    = each.key
  domain  = each.value.host
}

resource "google_dns_record_set" "authorization" {
  for_each = google_certificate_manager_dns_authorization.this

  project      = var.project_id
  managed_zone = data.google_dns_managed_zone.this.name
  name         = each.value.dns_resource_record[0].name
  type         = each.value.dns_resource_record[0].type
  ttl          = 300
  rrdatas      = [each.value.dns_resource_record[0].data]
}

resource "google_certificate_manager_certificate" "this" {
  for_each = local.hosts

  project = var.project_id
  name    = each.key

  managed {
    domains            = [each.value.host]
    dns_authorizations = [google_certificate_manager_dns_authorization.this[each.key].id]
  }
}

resource "google_certificate_manager_certificate_map" "this" {
  project = var.project_id
  name    = "edge"
}

# No primary entry: a client that names neither host is shown no certificate.
resource "google_certificate_manager_certificate_map_entry" "this" {
  for_each = local.hosts

  project      = var.project_id
  name         = each.key
  map          = google_certificate_manager_certificate_map.this.name
  hostname     = each.value.host
  certificates = [google_certificate_manager_certificate.this[each.key].id]
}
