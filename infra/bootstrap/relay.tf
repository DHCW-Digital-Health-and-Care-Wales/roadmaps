# The relay of Cloud Build's own notifications (DEF-047). Cloud Build refuses a trigger
# that listens on its `cloud-builds` topic, so Eventarc hands each of its messages to a
# workflow, which copies each finished build to the wake topic of every trigger that wakes
# on it (`wakes` in infra/cloudbuild/pipeline.json): policy-check on infra-apply, and
# deploy-dev on its upstream builds. Bootstrap owns it, so dev-infra-apply, which holds no
# Eventarc, Workflows or Pub/Sub IAM role, cannot change it; the policy-check guard alert
# fires on any change to or deletion of the workflow or its Eventarc trigger. Eventarc's
# and Workflows' service agents are created by hand first (runbook step 2).

# Cloud Build publishes each build's status here; Cloud Build's own name for it.
resource "google_pubsub_topic" "cloud_builds" {
  name = "cloud-builds"

  depends_on = [google_project_service.this]
}

resource "google_pubsub_topic" "wake" {
  for_each = local.pipeline.wakes

  name = each.value.topic

  depends_on = [google_project_service.this]
}

# Keyed on the static local map rather than google_pubsub_topic.wake so `terraform import`
# into an empty state knows every key before the wake topics exist in state.
resource "google_pubsub_topic_iam_member" "relay_publishes" {
  for_each = local.pipeline.wakes

  topic  = google_pubsub_topic.wake[each.key].id
  role   = "roles/pubsub.publisher"
  member = local.sa_member["dev-build-relay"]

  depends_on = [google_service_account.this]
}

resource "google_workflows_workflow" "relay" {
  name            = local.pipeline.relay
  region          = var.region
  description     = "Copies each finished build's cloud-builds message to the wake topics of the triggers that wake on it."
  service_account = local.sa_email["dev-build-relay"]
  source_contents = file("${path.module}/relay/workflow.yaml")
  user_env_vars = {
    ROUTES            = jsonencode({ for name, wake in local.pipeline.wakes : google_pubsub_topic.wake[name].id => wake.upstream })
    TERMINAL_STATUSES = join(",", local.pipeline.terminal_statuses)
  }

  depends_on = [google_service_account.this, google_pubsub_topic_iam_member.relay_publishes]
}

resource "google_eventarc_trigger" "relay" {
  name            = local.pipeline.relay
  location        = var.region
  service_account = local.sa_email["dev-build-relay"]

  matching_criteria {
    attribute = "type"
    value     = "google.cloud.pubsub.topic.v1.messagePublished"
  }

  transport {
    pubsub {
      topic = google_pubsub_topic.cloud_builds.id
    }
  }

  destination {
    workflow = google_workflows_workflow.relay.id
  }

  depends_on = [google_service_account.this, google_project_iam_member.service_account]
}
