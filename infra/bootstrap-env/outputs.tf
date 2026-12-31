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

output "infra_apply_service_account" {
  description = "Bounded Terraform apply service account email for operator impersonation."
  value       = google_service_account.this["infra-apply"].email
}

output "policy_check_trigger_id" {
  description = "Cloud Build trigger ID of policy-check-schedule."
  value       = google_cloudbuild_trigger.policy_check_schedule.trigger_id
}
