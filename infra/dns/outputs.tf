output "name_servers" {
  description = "The nameservers for the parent delegation."
  value       = module.zone.name_servers
}

output "zone_name" {
  description = "The managed zone name for IAM checks and edge records."
  value       = module.zone.zone_name
}

output "dns_name" {
  description = "The apex to query on each assigned nameserver."
  value       = module.zone.dns_name
}
