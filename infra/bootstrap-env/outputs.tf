output "buckets" {
  description = "The state and config buckets' names."
  value       = { for k, b in google_storage_bucket.this : k => b.name }
}

output "service_accounts" {
  description = "Each service account's email, by what it runs."
  value       = { for k, sa in google_service_account.this : k => sa.email }
}

output "image_repository" {
  description = "Where a promoted image is copied to."
  value       = module.images.url
}

output "output_cleanup_role" {
  description = "Bootstrap-owned custom role for the scheduled unread-output clean-up job."
  value       = google_project_iam_custom_role.output_cleanup.id
}
