output "invoker" {
  description = "The per-job IAM binding that lets Cloud Scheduler invoke this job alone."
  value = {
    project  = google_cloud_run_v2_job_iam_binding.scheduler_invoker.project
    location = google_cloud_run_v2_job_iam_binding.scheduler_invoker.location
    job      = google_cloud_run_v2_job_iam_binding.scheduler_invoker.name
    role     = google_cloud_run_v2_job_iam_binding.scheduler_invoker.role
    members  = google_cloud_run_v2_job_iam_binding.scheduler_invoker.members
  }
}

output "job" {
  description = "Effective runtime identity, network, schedule, environment and CA secret of the scheduled job."
  value = {
    service_account = google_cloud_run_v2_job.this.template[0].template[0].service_account
    subnetwork      = google_cloud_run_v2_job.this.template[0].template[0].vpc_access[0].network_interfaces[0].subnetwork
    schedule        = google_cloud_scheduler_job.this.schedule
    env             = { for e in google_cloud_run_v2_job.this.template[0].template[0].containers[0].env : e.name => e.value }
    sql_ca_secret   = one(google_cloud_run_v2_job.this.template[0].template[0].volumes[*].secret[0].secret)
  }
}
