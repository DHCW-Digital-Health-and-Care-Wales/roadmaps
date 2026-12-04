# DEF-047: Cloud Build refuses the pipeline's triggers on its own topic, so `dev` cannot be bootstrapped

- **Status**: Done
- **Severity**: High — no `dev` deployment can happen: the bootstrap stops before
  `policy-check`'s trigger, and `deploy-dev`'s would be refused the same way
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: [EPC-023-hosting-and-infrastructure-security](../../EPC-023-hosting-and-infrastructure-security/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-021 (_STY-119 amendments_, _DEF-047 amendments_)
- **Suggested model**: Opus — a security-relevant pipeline change across both stacks
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/425

## Summary

Found running `STY-126` Stage 1's first bootstrap apply. Cloud Build refuses to create a
Pub/Sub trigger that listens on `cloud-builds`, the topic it publishes every build's
status to. `STY-119` wakes `policy-check` after each `infra-apply`, and `deploy-dev` after
each upstream build, from that topic, so neither trigger can exist and the pipeline
cannot run past its first builds. The bootstrap created everything else. `STY-125`'s
tests mock Google's provider, which accepts any topic, so nothing could see the refusal
before a live apply. There is no workaround within the existing design.

## Reproduce

At commit `a3e23a8d` on the default branch, with the owner's private variables files:

1. Apply `infra/bootstrap/` as the runbook's step 5 says.

**Expected**: the apply creates both `policy-check` triggers, beside the rest.
**Actual**: `Error creating Trigger: googleapi: Error 400: trigger should not listen on
cloud-builds topic` for `policy-check`; 72 of 73 resources are created.

## Cause

Verified live. `google_cloudbuild_trigger.policy_check["policy-check"]` subscribes to
`google_pubsub_topic.cloud_builds`, and `google_cloudbuild_trigger.deploy_dev` to
`projects/<project>/topics/cloud-builds`. Cloud Build refuses a trigger on that topic,
on create and on update. Google's own way to send a build's notifications elsewhere,
`options.pubsubTopic`, takes no substitution, so it would commit the project's ID to this
public repository (`STY-126` S5). The provider cannot set it on `policy-check`'s inline
build either.

- `rg -n 'cloud-builds|cloud_builds' infra` — 2 trigger sites: `infra/bootstrap/policy-check.tf`
  (`policy-check`), `infra/envs/dev/triggers.tf` (`deploy-dev`). No other trigger uses
  Pub/Sub but the schedule, on its own topic, which Cloud Build accepted.

## Acceptance criteria

### S1: No trigger listens on `cloud-builds`, and each still wakes on its upstream builds

**Given** both stacks' Terraform
**When** they are planned
**Then** `policy-check` and `deploy-dev` each subscribe to its own wake topic, not
`cloud-builds`
**And** an Eventarc trigger on `cloud-builds` hands each message to a workflow, which
copies each finished build to the wake topic of every trigger that wakes on that build's
trigger, and of no trigger that wakes on its own builds.

## Decisions

- **D1** (owner, 2026-12-04, delivery chat, after an independent Gemini 4 Neon opinion):
  fix it with a relay, over three other options:
  - push triggers that poll until their upstream builds finish;
  - a webhook relay, which needs an API key and a secret;
  - dropping event chaining for one build per push, Cloud Deploy in `dev` or a
    scheduled-only `policy-check`.

  The relay keeps every `STY-119` control: separate build and deploy identities,
  `policy-check` after every `infra-apply` whatever its status, and `deploy-dev`'s gate.
  The owner asked for the live test before the fix was built ("test it now").

- **D2** (agent): the relay runs as its own service account, `dev-build-relay`. It can
  start workflows and publish to the wake topics, and acts as no one. The bootstrap owns
  the relay, so `dev-infra-apply` cannot change it. The `policy-check` guard alert fires
  on any change to or deletion of its workflow or Eventarc trigger, so Eventarc logs its
  writes.
- **D3** (agent): Eventarc's, Workflows' and Pub/Sub's service agents are created by hand
  in the runbook's step 2, as IAP's is. The provider's GA release has no service identity
  resource, and Workflows will not deploy a workflow until its agent exists.
  `policy-check` allows the Eventarc and Workflows agents' project roles as Google's own.
- **D4** (agent, from review): each trigger has its own wake topic, and the relay copies
  a build only to the triggers that wake on its trigger (`wakes` in
  `infra/cloudbuild/pipeline.json`). A trigger's binding to a field its message lacks
  fails the downstream build (seen live). A `policy-check` build carries no `COMMIT_SHA`,
  which `policy-check`'s trigger binds. So one shared topic could have turned each check
  into a failing one, and that one into the next. The relay tries each topic even when
  another fails, then fails the run, naming the topics it could not reach, so
  `deploy-dev`'s route cannot stop `policy-check`'s.
- **D5** (owner, 2026-12-04, delivery chat, from review): accept the relay's residual
  risk as ADR-021's _DEF-047 amendments_ state it. Nothing alerts when a finished
  `infra-apply`'s notification does not reach `policy-check`, and a failed relay run is
  not retried; `deploy-dev` stays closed, and the next scheduled `policy-check` reads
  `dev`'s state. Not done, unless the owner asks: an alert on a failed relay run, or
  `policy-check` failing when a wake trigger's subscription is gone.

## Delivery

### Departures

- **A seventh service account**: `STY-119` D26 named six; `dev-build-relay` is the
  seventh (D2), recorded in ADR-021's _DEF-047 amendments_.
- **A residual risk, accepted by the owner (D5)**: nothing alerts when a finished
  `infra-apply`'s notification does not reach `policy-check`. `deploy-dev` then stays
  closed, and that `infra-apply` goes unchecked until the next scheduled run.

### Contract for dependents

- `STY-126` Stage 1 re-applies `infra/bootstrap/` with this change. The first relayed
  `infra-apply` then wakes `policy-check`.
- A trigger that wakes on a build's outcome subscribes to its own wake topic, listed in
  `pipeline.json`'s `wakes`, never to `cloud-builds`. It never wakes on its own builds.
  `STY-121` (`pre-prod`, `prod`) follows the same.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `infra/bootstrap/tests/bootstrap.tftest.hcl` (`no_trigger_listens_on_cloud_builds_and_the_relay_wakes_each_on_its_upstreams`; the alert's relay clause in `six_guard_alerts_rate_limited_and_closing_on_their_own`; Eventarc's writes in `audit_logs_cover_the_secret_cloud_build_storage_and_eventarc`) and `infra/envs/dev/tests/dev.tftest.hcl` (`deploy-dev`'s topic), each seen failing before the fix. Letting `policy-check` wake on its own builds fails the first.                                                                                                                                   |
| S1       | `infra/tests/test_policy_check.py`: the two agents as live failed until `policy-check` listed them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| S1       | observed run, 2026-12-04, with throwaway resources since deleted: an Eventarc trigger on `cloud-builds`, a workflow, a topic and a Cloud Build Pub/Sub trigger started the downstream build about 75 seconds after the upstream one finished, with its status. The upstream build ran as a user-managed account, and its message still reached `cloud-builds`.                                                                                                                                                                                                                                                |
| S1       | observed run, 2026-12-04: this change's workflow, deployed and run with crafted messages. A working build, a build from no trigger and a `policy-check-schedule` build woke nothing. A `policy-check` build went to `deploy-dev`'s topic alone, and a failed `infra-apply` build reached the publish call. The first deploy caught a `{}` literal, which Workflows rejects and the mocked tests cannot see. Run again after review, with each topic tried on its own: a failed `infra-apply` build still reached `policy-check`'s topic after `deploy-dev`'s publish failed, and the run failed, naming both. |
