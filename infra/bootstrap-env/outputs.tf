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
