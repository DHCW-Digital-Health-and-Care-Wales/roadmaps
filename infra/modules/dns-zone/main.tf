# STY-240 D4: leave DNSSEC off until the parent can publish a DS record.
#trivy:ignore:AVD-GCP-0013
resource "google_dns_managed_zone" "this" {
  project    = var.project_id
  name       = var.zone_name
  dns_name   = var.dns_name
  visibility = "public"

  # Replacing a delegated zone can change the assigned nameservers.
  lifecycle {
    prevent_destroy = true
  }
}

resource "google_dns_record_set" "caa" {
  project      = google_dns_managed_zone.this.project
  managed_zone = google_dns_managed_zone.this.name
  name         = google_dns_managed_zone.this.dns_name
  type         = "CAA"
  ttl          = 300
  rrdatas = [
    "0 issue \"pki.goog\"",
    "0 issue \"letsencrypt.org\"",
    "0 issuewild \";\"",
  ]
}

resource "google_dns_record_set" "child" {
  for_each = var.child_delegations

  project      = google_dns_managed_zone.this.project
  managed_zone = google_dns_managed_zone.this.name
  name         = "${each.key}.${google_dns_managed_zone.this.dns_name}"
  type         = "NS"
  ttl          = 300
  rrdatas      = each.value
}
