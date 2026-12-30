# Moved to `infra/bootstrap-env/` in STY-267 D8. `destroy = false` ensures an apply of
# `infra/envs/pre-prod/` forgets these addresses from state instead of destroying live
# Data Access audit configs or the `audit-logs` bucket, sink, exclusion or view binding.
# Delete this file once `pre-prod`'s state has forgotten these addresses (after STY-267 S5).

removed {
  from = google_project_iam_audit_config.this

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_project_iam_audit_config.job_starts

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_logging_project_bucket_config.audit

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_logging_project_sink.audit

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_logging_project_exclusion.audit

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_logging_log_view_iam_binding.audit_readers

  lifecycle {
    destroy = false
  }
}
