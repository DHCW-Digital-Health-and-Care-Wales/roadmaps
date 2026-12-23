output "name" {
  description = "The service's name, which the load balancer's network endpoint group takes. It has no run.app URL."
  value       = google_cloud_run_v2_service.this.name
}
