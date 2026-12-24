# The load balancer's and Cloud Run's request logs, which hold each caller's address and
# the sign-in callback's `code` and `state`, go to a bucket of their own and never to
# `_Default`, which every project viewer reads (ADR-018, STY-120 D14).

locals {
  # One filter for both, so what the sink takes is what `_Default` leaves out.
  request_logs = "resource.type=\"http_load_balancer\" OR log_id(\"run.googleapis.com/requests\")"
}

# Unlocked: STY-267 settles how long these are kept.
resource "google_logging_project_bucket_config" "requests" {
  project        = var.project_id
  location       = var.region
  bucket_id      = "request-logs"
  description    = "Load balancer and Cloud Run request logs: callers' addresses and sign-in codes"
  retention_days = 30
  locked         = false
}

resource "google_logging_project_sink" "requests" {
  project     = var.project_id
  name        = "request-logs"
  destination = "logging.googleapis.com/${google_logging_project_bucket_config.requests.id}"
  filter      = local.request_logs
}

# A project's exclusions apply to its `_Default` sink alone. This one waits for the sink
# above, or a failed apply could leave the logs going nowhere: Google routes none again.
resource "google_logging_project_exclusion" "requests" {
  project     = var.project_id
  name        = "request-logs"
  description = "In the request-logs bucket instead"
  filter      = local.request_logs

  depends_on = [google_logging_project_sink.requests]
}

# `_AllLogs` is the view Google makes on every bucket. This is the whole list of who
# holds this role on it with no condition, nobody included: the next apply removes one added
# by hand. It leaves alone another role, and a condition such as the runbook's time limit.
resource "google_logging_log_view_iam_binding" "readers" {
  parent   = "projects/${var.project_id}"
  location = google_logging_project_bucket_config.requests.location
  bucket   = google_logging_project_bucket_config.requests.bucket_id
  name     = "_AllLogs"
  role     = "roles/logging.viewAccessor"
  members  = var.request_log_readers
}
