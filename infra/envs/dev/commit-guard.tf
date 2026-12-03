# infra-apply never applies an older commit over a newer one (STY-119 D21). The check
# runs inside the apply, under the state lock infra-apply waits for (-lock-timeout), so
# two overlapping merges apply in commit order: the commit last applied, kept in this
# state, must be an ancestor of (or the same as) the one being applied, and that one
# must be on main. The script reads the state object itself: terraform_remote_state
# fails when no state exists yet, as on the first apply.

data "external" "commit_order" {
  program = ["sh", "${path.module}/scripts/commit-guard.sh"]
  query = {
    repository   = local.github_repository
    state_bucket = var.state_bucket
    # The gcs backend's object for this stack's default workspace (versions.tf).
    state_object = "dev/default.tfstate"
    commit       = var.commit_sha
  }
}

resource "terraform_data" "applied_commit" {
  input = var.commit_sha

  lifecycle {
    precondition {
      condition     = data.external.commit_order.result.ok == "true"
      error_message = "Refusing to apply ${var.commit_sha}: ${data.external.commit_order.result.reason}"
    }
  }
}
