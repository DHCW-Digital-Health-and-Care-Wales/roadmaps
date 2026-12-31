output "config" {
  description = "What the jobs' mounted file holds, none of it confidential. The stack outputs it too, so that a plan shows a change to it, which the secret's version hides."
  value       = local.config
}

output "subnet_id" {
  description = "The platform subnet's ID, shared with the scheduled unread-output clean-up job (STY-267 D6)."
  value       = google_compute_subnetwork.this.id
}
