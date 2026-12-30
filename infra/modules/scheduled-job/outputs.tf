output "job_name" {
  description = "The Cloud Run v2 job's name."
  value       = google_cloud_run_v2_job.this.name
}

output "scheduler_job_name" {
  description = "The Cloud Scheduler job's name."
  value       = google_cloud_scheduler_job.this.name
}
