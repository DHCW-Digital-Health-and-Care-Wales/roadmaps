# DEF-048: `dev`'s sidecars listen where Cloud Run's startup probes cannot reach, so `dev` never starts

- **Status**: Done
- **Severity**: High — no `dev` revision can start: the first `infra-apply` fails creating
  the service
- **Area**: Infrastructure + API tooling + Docs
- **Epic**: [EPC-023-hosting-and-infrastructure-security](../../EPC-023-hosting-and-infrastructure-security/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-018 _EPC-023 amendments_ and _DEF-048 amendments_, ADR-021
  _STY-119 amendments_
- **Suggested model**: Opus — a security-relevant change to how `dev`'s sidecars listen
- **Delivered**: [#427](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/427)

## Summary

Found by `STY-126` Stage 1's first `infra-apply`. `dev`'s PostgreSQL, `dev-oidc` and `app`
containers listen on `127.0.0.1` alone, and each has a startup probe on its port. Cloud
Run's probes connect from outside the container's loopback interface, so they never
reach those listeners: PostgreSQL was ready within a second, its TCP probe failed 60
times, and Cloud Run stopped the instance. The service, and so `dev`, cannot start.
The HTTP probes on `dev-oidc` and `app` connect the same way, so they would fail alike.
`STY-125`'s tests mock Google's provider and run no container, so nothing could see it
before a live apply.

## Reproduce

At commit `e17d4312` on the default branch, with `dev` bootstrapped:

1. Push to `main`, which runs `infra-apply`.

**Expected**: `infra-apply` creates the `dev` service on the placeholder, healthy.
**Actual**: `Error waiting to create Service: … The user-provided container failed to
start and listen on the port …`; the revision's log shows PostgreSQL listening on
`127.0.0.1:5432` and ready, then `STARTUP TCP probe failed 60 times consecutively for
container "postgres" on port 5432`.

## Cause

Verified live. `infra/envs/dev/service.tf` starts PostgreSQL with
`listen_addresses=127.0.0.1` and the `dev-oidc` and `app` placeholders on `127.0.0.1`.
Once `deploy-dev` deploys, `containers.json` starts the API with `--host 127.0.0.1` and
`tools.mock_oidc` binds `127.0.0.1` in hosted `dev`. Every one of them has a TCP or HTTP
startup probe, and Cloud Run's probes did not connect over the instance's loopback.
CI's container proofs (`scripts/container/`) ran the same loopback-only commands, so
they could not see it either.

- `rg -n '127\.0\.0\.1' infra/envs/dev apps/api/tools scripts/container` — the three
  listeners above, the proofs' copies of them, and the clients' URLs, which stay on
  loopback.

## Acceptance criteria

### S1: Each probed container listens where its startup probe reaches it, and is reached on loopback

**Given** `dev`'s service and `containers.json`
**When** they are planned, and the hosted mock runner starts
**Then** PostgreSQL, `dev-oidc`'s placeholder and `app`'s placeholder and deployed
command listen on the instance's interfaces, as the hosted mock does
**And** every client still reaches them at `127.0.0.1` (the database and mock URLs
`policy-check` and the API's settings require), and only the ingress's port takes
Cloud Run's requests.

## Decisions

- **D1** (owner, 2026-12-04, delivery chat): bind the three sidecars on the instance's
  interfaces, over removing their startup probes. Their clients' URLs, and so
  `policy-check`'s and the API's literal-loopback checks (TM-05, RR-10), stay as they
  are. Cloud Run sends requests to the ingress container's port alone, so no request
  from outside the instance reaches a sidecar. Removing the probes would have lost
  Cloud Run's ordered start, and a revision could report ready before it was.
- **D2** (agent): on a developer's machine the mock still binds `127.0.0.1`; it binds
  the instance's interfaces only in hosted `dev`, where the ingress already does.
- **D3** (agent, from the security review): PostgreSQL in `dev` refuses every login from
  off loopback (`POSTGRES_HOST_AUTH_METHOD=reject`), so its passwords, published in this
  repository, open nothing to a peer on the instance's interfaces. Its clients, on
  loopback, connect as before, and its TCP probe still connects. The app and the mock
  have no filter as cheap; for them the platform's routing is the one control, as
  ADR-018 _DEF-048 amendments_ records.

## Delivery

### Departures

- **The sidecars listen on the instance's interfaces, not on loopback alone**:
  `STY-124`'s sidecars and `STY-118`'s sidecar command (`--host 127.0.0.1`) now listen on
  the instance's interfaces in `dev`, where Cloud Run's probes connect, and are still
  reached on loopback alone. Recorded in ADR-018 _DEF-048 amendments_ and the threat
  model's RR-10. CI's container proofs run the new commands: both read the app's from
  `containers.json`, as the stack's proof does PostgreSQL's image, and CI runs them on
  any change to that file.

### Contract for dependents

- A sidecar with a startup probe on Cloud Run listens on `0.0.0.0`, and its clients reach
  it on `127.0.0.1`; only the container with `ports` takes Cloud Run's requests.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `infra/envs/dev/tests/dev.tftest.hcl` (`dev_is_ephemeral_and_its_containers_start_in_order`, `the_first_revision_runs_the_pinned_placeholder`), `apps/api/tests/test_mock_oidc.py` (`test_the_mock_server_runs_hosted_in_dev`) and `infra/tests/test_deploy_dev.py` (`containers.json`'s command), each seen failing before the fix; `scripts/container/verify-image.sh` and `verify-dev-stack.sh` run `containers.json`'s app command, and the latter proves PostgreSQL refuses a login from off loopback (D3) |
