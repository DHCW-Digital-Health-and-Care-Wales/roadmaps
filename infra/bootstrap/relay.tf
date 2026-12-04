# The relay of Cloud Build's own notifications (DEF-047). Cloud Build refuses a trigger
# that listens on its `cloud-builds` topic, so Eventarc hands each of its messages to a
# workflow, which copies the pipeline's finished builds' to the relay topic that
# policy-check and deploy-dev wake on. Bootstrap owns it, so dev-infra-apply, which holds
# no Eventarc, Workflows or Pub/Sub IAM role, cannot change it; the policy-check guard
# alert fires on any change to or deletion of the workflow or its Eventarc trigger.
# Eventarc's and Workflows' service agents are created by hand first (runbook step 2).

resource "google_pubsub_topic" "cloud_builds_relay" {
  name = local.pipeline.relay_topic

  depends_on = [google_project_service.this]
}

resource "google_pubsub_topic_iam_member" "relay_publishes" {
  topic  = google_pubsub_topic.cloud_builds_relay.id
  role   = "roles/pubsub.publisher"
  member = local.sa_member["dev-build-relay"]

  depends_on = [google_service_account.this]
}

resource "google_workflows_workflow" "cloud_builds_relay" {
  name            = local.pipeline.relay_topic
  region          = var.region
  description     = "Copies the pipeline's finished builds' cloud-builds messages to the relay topic."
  service_account = local.sa_email["dev-build-relay"]
  source_contents = file("${path.module}/relay/cloud_builds_relay.yaml")
  user_env_vars = {
    RELAY_TOPIC       = google_pubsub_topic.cloud_builds_relay.id
    TERMINAL_STATUSES = join(",", local.pipeline.terminal_statuses)
    TRIGGERS          = join(",", keys(local.pipeline.triggers))
  }

  depends_on = [google_service_account.this, google_pubsub_topic_iam_member.relay_publishes]
}

resource "google_eventarc_trigger" "cloud_builds_relay" {
  name            = local.pipeline.relay_topic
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
    workflow = google_workflows_workflow.cloud_builds_relay.id
  }

  depends_on = [google_service_account.this, google_project_iam_member.service_account]
}
