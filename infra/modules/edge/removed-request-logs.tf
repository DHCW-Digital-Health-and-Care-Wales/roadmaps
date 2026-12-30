# Moved to `infra/bootstrap-env/` in STY-267 D8. `destroy = false` ensures any existing
# environment stack forgets these addresses from state instead of destroying the live
# `request-logs` bucket, sink, `_Default` exclusion or view binding.

removed {
  from = google_logging_project_bucket_config.requests

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_logging_project_sink.requests

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_logging_project_exclusion.requests

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_logging_log_view_iam_binding.readers

  lifecycle {
    destroy = false
  }
}
