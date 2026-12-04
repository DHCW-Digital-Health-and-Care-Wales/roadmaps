# DEF-047: Cloud Build refuses the pipeline's triggers on its own topic, so `dev` cannot be bootstrapped

- **Status**: Done
- **Severity**: High — no `dev` deployment can happen: the bootstrap stops before
  `policy-check`'s trigger, and `deploy-dev`'s would be refused the same way
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: [EPC-023-hosting-and-infrastructure-security](../../EPC-023-hosting-and-infrastructure-security/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-021 (_STY-119 amendments_, _DEF-047 amendments_)
- **Suggested model**: Opus — a security-relevant pipeline change across both stacks
- **Delivered**: _(add on delivery)_

## Summary

Found running `STY-126` Stage 1's first bootstrap apply. Cloud Build refuses to create a
Pub/Sub trigger that listens on `cloud-builds`, the topic it publishes every build's
status to. `STY-119` wakes `policy-check` after each `infra-apply`, and `deploy-dev` after
each upstream build, from that topic, so neither trigger can exist and the pipeline
cannot run past its first builds. The bootstrap created everything else. `STY-125`'s
tests mock Google's provider, which accepts any topic, so nothing could see the refusal
before a live apply. There is no workaround within the existing design.

## Reproduce

At commit `a3e23a8d` on the default branch, with the owner's waivers and values:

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

### S1: No trigger listens on `cloud-builds`, and both still wake on the pipeline's finished builds

**Given** both stacks' Terraform
**When** they are planned
**Then** `policy-check` and `deploy-dev` subscribe to a relay topic, not `cloud-builds`
**And** an Eventarc trigger on `cloud-builds` hands each message to a workflow, which
copies to the relay topic only the finished builds of the pipeline's own triggers.

## Decisions

- **D1** (owner, 2026-12-04, delivery chat, after an independent Gemini 4 Neon opinion):
  fix it with a relay, "1A", over three other options. The rejected options were:
  push triggers that poll until their upstream builds finish; a webhook relay, which
  needs an API key and a secret; and dropping event chaining for one build per push,
  Cloud Deploy in `dev` or a scheduled-only `policy-check`. The relay keeps every
  `STY-119` control: separate build and deploy identities, `policy-check` after every
  `infra-apply` whatever its status, and `deploy-dev`'s gate. The owner also asked for
  a live test before the fix was built ("test it now").
- **D2** (agent): the relay runs as its own service account, `dev-build-relay`, which
  can start workflows and publish to the relay topic, and acts as no one. Bootstrap owns
  it, so `dev-infra-apply` cannot change it, and the `policy-check` guard alert fires
  on any change to or deletion of its workflow or Eventarc trigger. The workflow drops
  every message but a finished build of the pipeline's own triggers. Without that, a
  build no trigger started would reach a binding to `TRIGGER_NAME` it lacks, and fail
  the downstream build (seen live).
- **D3** (agent): Eventarc's and Workflows' service agents are created by hand in the
  runbook's step 2, as IAP's is. The provider's GA release has no service identity
  resource, and Workflows will not deploy a workflow until its agent exists.
  `policy-check` allows both agents' project roles as Google's own.

## Delivery

### Departures

- **A seventh service account**: `STY-119` D26 named six; `dev-build-relay` is the
  seventh (D2), recorded in ADR-021's _DEF-047 amendments_.

### Scenario evidence

- **S1**: `infra/bootstrap/tests/bootstrap.tftest.hcl`
  (`no_trigger_listens_on_cloud_builds_and_the_relay_wakes_policy_check`; the guard
  alert's relay clause in `six_guard_alerts_rate_limited_and_closing_on_their_own`) and
  `infra/envs/dev/tests/dev.tftest.hcl` (`deploy-dev`'s topic), each seen failing before
  the fix. `infra/tests/test_policy_check.py` gained the two agents as live, which failed
  until `policy-check` listed them.
- **Live, 2026-12-04, throwaway resources since deleted**:
  - An Eventarc trigger on `cloud-builds` → a workflow → a topic → a Cloud Build Pub/Sub
    trigger started the downstream build about 75 seconds after the upstream build
    finished, carrying its status.
  - This change's workflow source, deployed and run with crafted messages: a working
    build, a build from no trigger and a build from another trigger were dropped. A
    failed `infra-apply` build reached the publish call.
  - The deploy itself caught one fault the mocked tests could not: a `{}` literal, which
    Workflows' expressions reject.

### Contract for dependents

- `STY-126` Stage 1 re-applies `infra/bootstrap/` with this change. The first relayed
  `infra-apply` then wakes `policy-check`.
- `STY-121` (`pre-prod`, `prod`) wakes any trigger on a build's outcome through the same
  kind of relay, never on `cloud-builds`.
