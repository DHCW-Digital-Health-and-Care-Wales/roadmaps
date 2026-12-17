output "name_servers" {
  description = "The assigned nameservers to delegate to at the parent."
  value       = google_dns_managed_zone.this.name_servers
}

output "zone_name" {
  description = "The managed zone to use for subsequent record sets."
  value       = google_dns_managed_zone.this.name
}

output "dns_name" {
  description = "The zone apex."
  value       = google_dns_managed_zone.this.dns_name
}

output "child_delegations" {
  description = "The referrals to check against the child zones' assigned nameservers."
  value       = { for record in google_dns_record_set.child : record.name => record.rrdatas }
}
