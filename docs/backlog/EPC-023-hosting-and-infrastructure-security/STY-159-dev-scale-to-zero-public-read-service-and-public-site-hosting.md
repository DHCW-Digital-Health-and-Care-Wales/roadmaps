# STY-159: Scale-to-zero `dev` public-read service (`roadmaps-public`)

- **Status**: In progress — `feat/sty-159-dev-public-read-service`; code, tests and runbook
  delivered, the operator's live `dev` rollout (`infra-apply`, the two-service bootstrap
  apply, the push deploy of both services and `roadmaps-public`'s calibration) outstanding
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md)
  (hard),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (hard),
  [STY-161](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-161-bulk-public-read-api-headers-split-openapi-and-local-startup.md)
  (hard),
  [STY-162](../_archive/EPC-023-hosting-and-infrastructure-security/STY-162-bootstrap-gcs-policy-check-multi-level-iap-guard-and-audit-alert.md) (hard),
  [STY-163](../_archive/EPC-023-hosting-and-infrastructure-security/STY-163-public-mode-dev-tools-seed-sidecar-and-docker-stack-proof.md) (hard)
- **Binding ADRs**: ADR-021 §STY-159 amendments, ADR-020 §STY-118 & §STY-157 amendments, ADR-019
  §STY-157 amendments, ADR-018 §EPC-023 amendments, ADR-017 §The public read & §STY-157
  amendments, ADR-015 §STY-157 amendments
- **Suggested model**: Opus — multi-service `dev` Terraform, IAP-gated Cloud Run security
  boundaries, per-service `containers.json`, live two-service `policy-check` declaration and
  multi-service SLSA `deploy-dev`
- **Delivered**: _(PR link in merge history)_

## Summary

Adds a second IAP-gated, scale-to-zero (`0..1`) ephemeral Cloud Run service (`roadmaps-public`) to
`dev` running the production image in `ROADMAPS_SERVE_MODE=public` with its own deterministically
seeded in-memory PostgreSQL sidecar (`STY-163`'s `dev-seed` and cookie-stripping public
`dev_ingress`), connecting as `roadmaps_site_reader_login`. Switches `STY-162`'s multi-service
`policy-check` declaration to `["roadmaps", "roadmaps-public"]`, extends `deploy-dev` across both
`dev` services from one verified image digest with IAP smoke checks, calibrates `roadmaps-public`
memory/probes and updates the hosting runbook. Keeps `dev` to the public-read API alone (no static
public-site bundle in `dev`; CI proves the API-built site in `STY-158`).

## Scope

- `dev` environment & pipeline (`infra/cloudbuild/pipeline.json`, `infra/envs/dev/service.tf`,
  `access.tf`, per-service `containers.json`, `locals.tf`, `outputs.tf`,
  `infra/cloudbuild/scripts/deploy_dev.py`, `scripts/container/dev-containers.sh`,
  `scripts/container/verify-dev-stack.sh` updated to read per-service `containers.json`): second
  `0..1` IAP-gated service `roadmaps-public` sharing `dev-runtime` SA, per-service
  `containers.json` keeping the 4-container index layout, multi-service SLSA-verified deploy and
  IAP smoke checks.
- Live two-service `policy-check` declaration (`infra/bootstrap/policy-check.tf`,
  `infra/bootstrap/tests/bootstrap.tftest.hcl`): switches the declared `dev` service list from
  `["roadmaps"]` (`STY-162`) to `["roadmaps", "roadmaps-public"]`.
- Hosting runbook (`docs/operations/google-cloud-hosting.md`): `roadmaps-public` memory/probe
  calibration (including `dev-seed`'s memory floor), partial-deploy note and live `dev` operator
  verification.

## Acceptance criteria

### S2: Second IAP-gated scale-to-zero `dev` Cloud Run service (`roadmaps-public`)

**Given** `infra/envs/dev/`
**When** Terraform plans and applies `infra/envs/dev/`
**Then** `roadmaps-public` is provisioned alongside `roadmaps` in `europe-west2` with
`iap_enabled = true`, `invoker_iam_disabled = false`, `scaling { min_instance_count = 0, max_instance_count = 1 }`,
`EXECUTION_ENVIRONMENT_GEN2`, shared `dev-runtime` SA, in-memory `pgdata` sidecar, 4 containers in
the same index order (`postgres`, `dev-seed`, `app`, `ingress` via per-service `containers.json`
so `ignore_changes` indices hold), `ROADMAPS_SERVE_MODE=public`, `ROADMAPS_ALLOWED_HOSTS` pinned
to `roadmaps-public`'s exact `run.app` host, and identical authoritative IAM bindings (`roles/run.invoker`
to IAP service agent alone, `roles/run.developer` to `dev-app-deployer`, `roles/iap.httpsResourceAccessor`
to `var.iap_members` + `dev-app-deployer`).

### S4: Live `dev` `policy-check` enforces exact two-service declaration `["roadmaps", "roadmaps-public"]`

**Given** `STY-162`'s multi-service `policy-check` and `infra/bootstrap/policy-check.tf`
**When** `roadmaps-public` is declared in `infra/envs/dev/` and `policy-check` evaluates `dev`
**Then** the declared service list in `dev`'s region is exact `["roadmaps", "roadmaps-public"]`
(failing closed on any extra or missing service in any region), enforcing per-service
`invokerIamDisabled == false`, `iapEnabled == true`, loopback-only `DATABASE_URL`, zero
`ROADMAPS_(GOOGLE|ENTRA)_*` env vars, per-service IAM/IAP bindings, `dev-runtime` zero unexpected
project-level grants and multi-level IAP `allow_http_options` checks across both services.

### S5: Multi-service SLSA-verified `deploy-dev` and IAP smoke checks

**Given** a `^main$` commit passing `infra-apply`, `policy-check`, `build-prod` and
`build-dev-tools`
**When** `deploy-dev` (`deploy_dev.py`) runs
**Then** it verifies the SLSA v1.0 provenance of both images once, updates both `roadmaps` and
`roadmaps-public` from the same verified image digests (using per-service `containers.json`), and
runs IAP smoke checks against both services:

- for `roadmaps`: existing editor smoke checks;
- for `roadmaps-public`: unauthenticated `GET /api/v1/public/dhcw/roadmaps` refused (`302`/`401`/`403`),
  IAP-authenticated `GET /ready` (`200`), `GET /api/v1/public/dhcw/roadmaps` (`200` with
  `Access-Control-Allow-Origin: *`, `Cache-Control: public, max-age=300` and OGL `Link` header),
  and `404` on `/`, `/api/v1/auth/providers`, `/__dev-oidc/authorize` and `/_test/*`.

### S6: Runbook, `roadmaps-public` calibration and live `dev` verification

**Given** `docs/operations/google-cloud-hosting.md`
**When** this story delivers
**Then** the runbook documents `roadmaps-public` memory/probe calibration (including `dev-seed`'s
memory floor), the partial-deploy note (a mid-run failure in `dev` can temporarily leave
`roadmaps` and `roadmaps-public` on different digests until the next run), and the operator
`infra/bootstrap/` two-service `policy-check` update and live `dev` push deploy verification,
preserving all public-repo hygiene rules (`build/public-identifiers.test.ts`).

## Tests

- `infra/ci/verify.sh` (Terraform `fmt`/`validate`/mocked `bootstrap.tftest.hcl` & `dev` tests +
  `policy_check.py` & `deploy_dev.py` Python tests) and `pnpm repo:test` (public identifiers +
  step-image pins).
- `scripts/container/verify-dev-stack.sh`: confirm updated per-service `containers.json` layout
  still passes both editor and public Docker stacks.
- Live `dev` operator verification (post-merge bootstrap two-service declaration apply + push
  deploy proving both `roadmaps` and `roadmaps-public` IAP smoke checks) recorded in Delivery.

## Decisions

- **D1** (owner, 2026-12-07, skeleton planning Q1 & Q2 → 2a): `dev` public hosting uses a separate
  IAP-gated `0..1` scale-to-zero Cloud Run service with its own seeded in-memory PostgreSQL
  sidecar, over sharing `dev`'s editor service or adding Cloud SQL to `dev`.
- **D2** (owner, 2026-12-07, grilling R1 #10a, after consulting Opus): keep `dev` Cloud Run to the
  public-read API service only (no static `apps/public-site` hosted in `dev`); prove the API-built
  public site in CI (`STY-158`), dropping `STY-159`'s conditional dependency on `STY-158`.
- **D5** (owner, 2026-12-07, grilling R2 #16a, after consulting Opus): name the second service
  `roadmaps-public` sharing `dev-runtime` SA (asserting zero extra project grants in
  `policy-check`), use per-service `containers.json`, deploy & IAP-smoke-check both services from
  one verified image digest in `deploy-dev`, and amend `ADR-021`.
- **D7** (owner, 2026-12-08, refine-sizing `1a`): split `STY-159` into three focused stories —
  bootstrap GCS-pinned `policy_check.py`, multi-level IAP `allow_http_options` guard, IAP
  `DATA_WRITE` audit config and 7th alert (`S3` and bootstrap `S4`/`S6`, carrying original `D3`,
  `D4`, `D6`) moved verbatim to `STY-162`; `dev-seed` sidecar, cookie-stripping public
  `dev_ingress` and Docker stack proof (`S1`) moved verbatim to `STY-163`; this story delivers
  `roadmaps-public` Terraform, per-service `containers.json`, the live two-service `policy-check`
  declaration, multi-service `deploy-dev` and live `dev` calibration (keeping surviving scenario
  IDs `S2`, `S4`, `S5` and `S6` unrenumbered).

## Out of scope

- Bootstrap GCS `policy_check.py`, multi-level IAP `allow_http_options` checks, IAP `DATA_WRITE`
  audit config and 7th alert (`STY-162`).
- Public-mode `dev-seed` sidecar, cookie-stripping `dev_ingress` and Docker stack proof
  (`STY-163`).
- Hosting a built static `apps/public-site` bundle in `dev` (D2; proven in CI in `STY-158`).
- Custom domain, External HTTPS Load Balancer, Cloud Armor rate limits, Cloud CDN and anonymous
  internet-facing CORS proof (`STY-120` in `pre-prod`).
- Hosted OpenTelemetry export destination and sampling (`STY-122`).

## Delivery

### Departures

- **`pipeline.json`'s `services` names both services, by mode** (agent, path drift):
  `infra/cloudbuild/pipeline.json`'s `service` became
  `services: { editor: "roadmaps", public: "roadmaps-public" }`, the one list
  `infra/envs/dev/` makes, `deploy-dev` deploys and checks, and the bootstrap declares to
  `policy-check` (`local.policy_check_services = values(local.pipeline.services)`), so
  the three cannot drift. A change to it still reaches `policy-check` only through an
  operator's bootstrap apply. `deploy-dev` refuses a pipeline without exactly both modes.
- **Per-service `containers.json` is `infra/envs/dev/containers/<service>.json`**
  (agent, path drift): `containers.json` moved to `containers/roadmaps.json`, and
  `containers/roadmaps-public.json` holds `dev-seed`'s, the app's and the ingress's
  commands. Each file names the stock PostgreSQL and the placeholder it starts on, so a
  service's file is all it runs; `build/locksteps.test.ts` holds both files' PostgreSQL to
  the database image and their placeholders to each other, and
  `build/infra-step-images.test.ts` reads both.
- **One resource per kind, keyed by mode** (agent): `google_cloud_run_v2_service.dev` and
  its three IAM bindings take `for_each` over `services`, with `moved` blocks from the
  editor's old addresses to `["editor"]`, so its state moves without a change and both
  services take the same grants by construction.
- **`deploy-dev`'s state names each service** (agent): a failure line's parenthesis reads
  what this run knows each service it deployed to runs (`roadmaps updated to <commit>,
not yet checked; roadmaps-public runs <commit>, checked`), so a partial deploy is
  visible. Each post-deploy problem is prefixed with its service's name.
- **`roadmaps-public`'s limits start at `roadmaps`'s** (agent): measured calibration needs
  the live service, so it is the runbook's post-merge step (_Roll out `roadmaps-public`_,
  step 5), with `dev-seed`'s floor at `dev-oidc`'s.
- **The Docker proof also checks the public read's licence `Link`** (agent): S5's live
  check asserts it, so `verify-dev-stack.sh`'s `public` check asserts the same header,
  from one constant both import (`dev_stack_checks.LICENCE_LINK`).

### Contract for dependents

- A third `dev` service is a new mode in `pipeline.json`'s `services`, a
  `containers/<service>.json`, its entry in `service.tf`'s `dev_services` and its post-deploy
  check in `deploy_dev.SMOKES`; the bootstrap declares it to `policy-check` on its next
  operator apply.
- `deploy-dev` verifies both images once per commit and updates `roadmaps`, then
  `roadmaps-public`; a run failing between them leaves them on different commits until the
  next run deploys the other alone (runbook, _A partial deploy_).
- Post-merge (this story's live step): the operator's sequence is the runbook's _Roll out
  `roadmaps-public`_; its observed results, `roadmaps-public`'s measured peaks and cold
  start, are recorded here before this story is archived.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S2       | `infra/envs/dev/tests/dev.tftest.hcl` (`dev_is_reached_through_iap_alone`, `dev_exposes_the_ingress_alone_and_holds_its_database_in_memory`, `dev_holds_no_sign_in_client_and_no_database_outside_it`, `the_public_read_holds_public_modes_settings_and_each_app_its_own_host`, `the_first_revision_runs_the_pinned_placeholder_where_each_probe_looks`); observed run of `scripts/container/verify-dev-stack.sh` under Docker on 2026-12-09 with each stack's commands read from its service's file: both stacks passed every check; live `infra-apply` pending (post-merge) |
| S4       | `infra/bootstrap/tests/bootstrap.tftest.hcl` (`policy_check_declares_each_service_and_no_one_at_the_higher_iap_levels`); `infra/tests/test_policy_check.py` (`MultiServiceTest`, unchanged: `policy_check.py` was already multi-service); live bootstrap apply and `policy-check` pending (post-merge)                                                                                                                                                                                                                                                                        |
| S5       | `infra/tests/test_deploy_dev.py` (`DeployTest`, `LoadTest`, `PublicSmokeTest`, `SmokeTest`, `MainTest.test_deploy_is_handed_the_real_seams`); live push deploy pending (post-merge)                                                                                                                                                                                                                                                                                                                                                                                           |
| S6       | `docs/operations/google-cloud-hosting.md` (_Bootstrap a project_ step 9, _Roll out `roadmaps-public`_, _What else guards `dev`_); `build/public-identifiers.test.ts`; live calibration pending (post-merge)                                                                                                                                                                                                                                                                                                                                                                   |
