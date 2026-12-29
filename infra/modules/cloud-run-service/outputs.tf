output "name" {
  description = "The service's name, which the load balancer's network endpoint group takes. It has no run.app URL."
  value       = google_cloud_run_v2_service.this.name
}

output "invoker" {
  description = "The sole bound invoker when IAM is checked, null in normal mode."
  value       = google_cloud_run_v2_service.this.invoker_iam_disabled ? null : one(google_cloud_run_v2_service_iam_binding.invoker[0].members)
}
