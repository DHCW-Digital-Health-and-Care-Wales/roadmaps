# Moved to `infra/bootstrap-env/` in STY-312 S3. `destroy = false` ensures any existing
# environment stack forgets these addresses from state instead of destroying live
# `platform-operator-output`, its authoritative IAM bindings or `roadmapsPlatformOutputReader`.
# Delete this file once `pre-prod`'s state has forgotten these addresses (after STY-312 live).

# `platform-config` moves to `google_secret_manager_secret.platform_config` (secrets.tf);
# removing `this` forgets the remaining `platform-operator-output` instance without destroying it.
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
