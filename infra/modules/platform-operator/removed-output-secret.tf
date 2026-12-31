# Moved to `infra/bootstrap-env/` in STY-312 S3. `destroy = false` ensures any existing
# environment stack forgets these addresses from state instead of destroying live
# `platform-operator-output`, its authoritative IAM bindings or `roadmapsPlatformOutputReader`.
# Delete this file once `pre-prod`'s state has forgotten these addresses (after STY-312 live).

# Both secret containers (`platform-config` and `platform-operator-output`) live in
# `infra/bootstrap-env/`; removing `this` forgets both without destroying them.
removed {
  from = google_secret_manager_secret.this

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_secret_manager_secret_iam_binding.output_writer

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_secret_manager_secret_iam_binding.no_output_readers

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_project_iam_custom_role.output_reader

  lifecycle {
    destroy = false
  }
}
