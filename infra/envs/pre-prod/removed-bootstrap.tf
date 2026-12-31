# Moved to `infra/bootstrap-env/` in STY-312 S2 & S3. `destroy = false` ensures an apply
# of `infra/envs/pre-prod/` forgets these addresses from state instead of disabling
# `iap.googleapis.com`, dropping IAP `DATA_WRITE` audit logging, deleting the `platform`
# or `purge` service accounts, or destroying `google-client-secret` and its IAM bindings.
# Delete this file once `pre-prod`'s state has forgotten these addresses (after STY-312 live).

removed {
  from = google_project_service.iap

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_project_iam_audit_config.iap

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_service_account.operations

  lifecycle {
    destroy = false
  }
}

# `cloud-sql-server-ca` moves to `google_secret_manager_secret.cloud_sql_ca` (secrets.tf);
# removing `this` forgets the remaining `google-client-secret` instance without destroying it.
removed {
  from = google_secret_manager_secret.this

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_secret_manager_secret_iam_binding.readers

  lifecycle {
    destroy = false
  }
}

removed {
  from = google_secret_manager_secret_iam_binding.output_cleanup

  lifecycle {
    destroy = false
  }
}
