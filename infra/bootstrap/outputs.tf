output "buckets" {
  description = "The state and config buckets' names, for the runbook's next steps."
  value       = { for k, b in google_storage_bucket.this : k => b.name }
}

output "service_accounts" {
  description = "Each service account's email."
  value       = { for k, sa in google_service_account.this : k => sa.email }
}
