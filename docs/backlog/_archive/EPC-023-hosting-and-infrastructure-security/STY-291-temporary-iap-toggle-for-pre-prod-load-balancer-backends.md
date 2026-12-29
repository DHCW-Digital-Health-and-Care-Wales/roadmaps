# STY-291: Temporary opt-in IAP toggle for `pre-prod` Load Balancer backends

- **Status**: Done
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-256](STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md)
  (hard),
  [STY-257](STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md)
  (hard)
- **Binding ADRs**: ADR-018 §EPC-023 amendments, ADR-020 §STY-120 amendments, ADR-021
  §STY-120 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Adds an opt-in, explicitly temporary Identity-Aware Proxy (IAP) mode to `pre-prod` so
`STY-258` Stage 4 and downstream `pre-prod` testing can proceed while DHCW's GCP
organisation administrators settle the long-term invocation policy. Default behaviour
stays unchanged (`invoker_iam_disabled = true`, Cloud CDN enabled on `public-read`,
no IAP), and `prod` never takes this toggle.
Application sign-in in `apps/api` is untouched, keeping Phase 1 cyber security sign-off
intact.

## Scope

Infrastructure Terraform modules (`infra/modules/cloud-run-service/`,
`infra/modules/edge/`), `infra/envs/pre-prod/` wiring and mocked Terraform tests, and
operator runbook updates in `docs/operations/google-cloud-hosting.md`. Zero changes to
`apps/api/`, `apps/editor/`, `infra/bootstrap-env/`, or `identity-threat-model.md` §7.

## Acceptance criteria

### S1: Default behaviour is unchanged when `temporary_iap_members` is unset (`null`)

**Given** `temporary_iap_members` is omitted or `null` in `infra/envs/pre-prod/` (and the
module inputs take their defaults)
**When** Terraform plans `infra/modules/cloud-run-service/`, `infra/modules/edge/`, and
`infra/envs/pre-prod/`
**Then** both Cloud Run services keep `invoker_iam_disabled = true` with zero
`roles/run.invoker` IAM bindings, `public-read` keeps `enable_cdn = true` with its
`cdn_policy` (`USE_ORIGIN_HEADERS`, `serve_while_stale = 0`,
`include_query_string = false`), no backend service configures an `iap` block or IAP IAM
binding, and `infra/envs/pre-prod/` does not declare `iap.googleapis.com` or its audit
configuration.

### S2: Setting `temporary_iap_members` in `pre-prod` switches Cloud Run and Load Balancer backends to Google-managed IAP and pauses Cloud CDN

**Given** `service_image` is set and `temporary_iap_members` holds one or more individual
lowercase `user:<name>@wales.nhs.uk` accounts in `infra/envs/pre-prod/`
**When** Terraform plans `infra/envs/pre-prod/`
**Then** all of the following hold:

- `infra/envs/pre-prod/` enables `iap.googleapis.com` (`disable_on_destroy = false`), turns
  on `iap.googleapis.com` `DATA_WRITE` Data Access audit logging (routed by the existing
  `audit-logs` sink), and ensures IAP API enablement precedes the IAP bindings and service
  invoker grants;
- both `roadmaps` and `roadmaps-public` set `invoker_iam_disabled = false`, keep
  `INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER` and `default_uri_disabled = true`, and bind
  authoritative `roles/run.invoker` (`google_cloud_run_v2_service_iam_binding`)
  exclusively to `serviceAccount:service-<project_number>@gcp-sa-iap.iam.gserviceaccount.com`
  (zero `allUsers` or human principals);
- in `infra/modules/edge/`, the `editor` and `public-read` backend services enable
  Google-managed IAP (`iap { enabled = true }`), `public-read` sets `enable_cdn = false`
  and omits `cdn_policy` (since Google Cloud forbids IAP and Cloud CDN on the same backend
  service), and the `deny` backend service keeps no `iap` block (Cloud Armor `deny(404)`
  evaluates ahead of IAP);
- authoritative `google_iap_web_backend_service_iam_binding` binds
  `roles/iap.httpsResourceAccessor` on `editor` and `public-read` exclusively to
  `temporary_iap_members`;
- no `TESTING`-support custom IAM role (such as `dev`'s `roadmapsIapPolicyReader`) is
  created (`STY-121` D7).

### S3: Fail-closed input validation rejects unsafe or inconsistent IAM / IAP inputs

**Given** mocked Terraform variable validation runs on `infra/modules/cloud-run-service/`,
`infra/modules/edge/`, and `infra/envs/pre-prod/`
**When** invalid inputs are supplied
**Then** Terraform refuses every one of:

- `infra/modules/cloud-run-service/`: `invoker_iam_disabled = true` paired with non-empty
  `invoker_members`; `invoker_iam_disabled = false` paired with empty `invoker_members`; or
  any `invoker_members` entry that is not a `serviceAccount:` IAP service agent (refusing
  `allUsers`, `allAuthenticatedUsers`, `user:`, `group:`, `domain:`, and arbitrary service
  accounts);
- `infra/modules/edge/` and `infra/envs/pre-prod/`: `temporary_iap_members = []` (empty
  set instead of `null`), or any entry that is not a lowercase individual
  `user:<name>@wales.nhs.uk` address (refusing `allUsers`, `allAuthenticatedUsers`,
  `domain:wales.nhs.uk`, `group:`, uppercase characters, and non-`wales.nhs.uk` domains).

### S4: Clearing `temporary_iap_members` back to `null` restores normal non-IAP + Cloud CDN mode cleanly

**Given** `infra/envs/pre-prod/` was configured with `temporary_iap_members` populated
**When** `temporary_iap_members` is returned to `null` once DHCW org admins enable
`invoker_iam_disabled` (Path A)
**Then** the plan restores `invoker_iam_disabled = true` on both Cloud Run services,
removes the `roles/run.invoker` and `roles/iap.httpsResourceAccessor` bindings and the
backend `iap` blocks, and restores `enable_cdn = true` with `cdn_policy` on `public-read`,
without touching `infra/bootstrap-env/`.

### S5: Operator runbook and public-repository hygiene

**Given** an operator applying Stage 4 of `pre-prod` with `temporary_iap_members` set
**When** they follow `docs/operations/google-cloud-hosting.md`
**Then** the runbook documents the temporary IAP bridge cleanly: the extra time-bound Stage
4 operator roles needed (including enabling `iap.googleapis.com`, creating its service
agent with `gcloud beta services identity create --service=iap.googleapis.com` if absent,
and managing IAP backend accessors), how to verify `editor` and `public-read` responses
through IAP (while unauthenticated bursts still exercise Cloud Armor `429` and `deny(404)`
ahead of IAP), what stays deferred while IAP is active (`public-read` Cloud CDN and
anonymous public-read checks), and how to retire the toggle once Path A (or Path B) lands,
with zero private identifiers committed anywhere (`infra/AGENTS.md`).

## Tests

- Extend mocked `terraform test` suites in `infra/modules/cloud-run-service/tests/`,
  `infra/modules/edge/tests/`, and `infra/envs/pre-prod/tests/` for S1–S4 (default non-IAP
  - CDN mode, opt-in IAP + CDN-off mode, IAP service-agent invoker binding, `deny` backend
    without IAP, and every S3 validation refusal).
- Run `infra/ci/verify.sh` (`terraform fmt`, `validate`, `test`, `tflint`, `trivy config`,
  Python script unit tests), `pnpm repo:test` (public-identifier check), `pnpm test:docs`,
  and `pnpm format:check`.

## Decisions

- **D1** (owner, 2026-12-29): unblock `pre-prod` Stage 4 with a temporary opt-in Load
  Balancer IAP toggle (`temporary_iap_members`, `null` by default, `pre-prod` only, never
  `prod`) while DHCW's GCP org admins settle Path A (Cloud Run accepts the
  disabled invoker check) or Path B (a different invocation policy). Keep the
  policy details private. Zero changes to `apps/api/` auth
  (accepting double Google sign-in in `pre-prod` for now rather than trusting
  `X-Goog-IAP-JWT-Assertion`), so the 2026-12-15 Phase 1 cyber sign-off in
  `docs/analysis/identity-threat-model.md` §7 is not reopened.
- **D2** (agent, 2026-12-29): keep `iap.googleapis.com` enablement and `DATA_WRITE` audit
  logging conditionally inside `infra/envs/pre-prod/` (not `infra/bootstrap-env/`) so
  `pre-prod` needs no bootstrap re-apply and `prod` never enables IAP. Read the project
  number via `data "google_project"` in `infra/envs/pre-prod/` (when IAP is active) rather
  than adding a committed or duplicate `project_number` variable, keeping `hashicorp/google`
  provider lockfiles unchanged without adding `google-beta`.
- **D3** (agent, 2026-12-29): restrict `temporary_iap_members` to lowercase individual
  `user:<name>@wales.nhs.uk` accounts (matching `dev`'s `STY-119` D8/D12 & `DEF-049`
  pattern) and require `serviceAccount:service-<number>@gcp-sa-iap.iam.gserviceaccount.com`
  alone on `cloud-run-service`'s `invoker_members`, failing closed against `allUsers`,
  `domain:`, or broad grants.
- **D4** (agent, 2026-12-29): follow `STY-121` D7 strictly — declare no `TESTING`-support
  IAP custom roles in `pre-prod`. Verify `terraform graph` edges (`infra/AGENTS.md`) so
  `iap.googleapis.com` enablement orders cleanly before IAP IAM bindings and audit config.
- **D5** (owner, 2026-12-29): for PR #895, amend D3, S2 and S3 to allow
  `domain:wales.nhs.uk` (which Google IAM scopes to every account in the Workspace
  customer that owns `wales.nhs.uk`) alone or alongside lowercase
  `user:<name>@wales.nhs.uk` entries in `temporary_iap_members`. Behind IAP,
  `pre-prod` protects editor access with real OIDC sign-in, single-use invitations
  and forced row-level security, unlike `dev`'s mock picker. `roadmaps-public`
  serves only published roadmaps.

## Starting point

Audited at `187faea8e` (2026-12-29). `STY-258` D12 records why stage 4 needs a
temporary invocation path. Keep the live validation output and effective policy
answers in the private governance record.
`infra/envs/pre-prod/versions.tf` pins `hashicorp/google` `8.12.0` (no `google-beta`).
Verify against `hashicorp/google` `8.12.0`'s schema whether `google_compute_backend_service`
`iap { enabled = true }` accepts Google-managed OAuth with no `oauth2_client_id` /
`oauth2_client_secret` fields (and add any needed `trivy:ignore` only with a documented
reason if `trivy config` raises a false positive on the conditional IAP/CDN block).

## Out of scope

- Live `pre-prod` Stage 4 apply and edge verification (resumes in `STY-258`).
- Picking up `X-Goog-IAP-JWT-Assertion` inside `apps/api/` (would reopen Phase 1 cyber
  sign-off and conflicts with Phase 2 NHS Wales Microsoft Entra ID in `EPC-028`).
- `prod` IAP (never enabled; `prod` requires anonymous CDN-cached public read and waits for
  DHCW org admins to settle Path A or Path B).
- `STY-265` `policy-check` IAP checks (wait for `STY-265` grilling; `STY-121` D7 still
  forbids `TESTING` IAP permissions without owner sign-off).

## Delivery

### Departures

S4 needs one operator step before clearing the list. In an offline plan against
synthetic state, Google provider 8.12.0 kept IAP enabled when its block was omitted,
even as it planned to enable Cloud CDN. The agent added a postcondition to reject
that plan and documented explicit IAP disablement while Cloud Run still checks
invokers. Allow a short interruption. The owner should review this retirement step.

The source branch also records the earlier operator-host exception (`STY-258`
D11 and `STY-121` D17). `STY-265` D6 carries its audit obligations. Stage 4
requires isolation because the apply roles can read the OAuth secret.

### Contract for dependents

`STY-258` can apply stage 4 with the private allow-list once the operator has ensured
the service agent exists. Both hosts accept lowercase `user:<name>@wales.nhs.uk`
entries, `domain:wales.nhs.uk` or both (D5). Only the IAP service agent can
invoke Cloud Run. IAP is separate from application sign-in. Follow
[the hosting runbook](../../../operations/google-cloud-hosting.md#retire-temporary-iap)
before clearing the list. The API stays enabled after Terraform releases it.
`STY-258` D12 and `STY-261` D4 defer anonymous reads and CDN proof until then.
Path B needs a separate approved invocation policy before retirement. No change to the shared data contract.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `one_container_that_only_the_load_balancer_reaches`, `the_public_read_alone_is_cached_and_never_stale` and `each_service_takes_its_own_settings` in the three Terraform suites |
| S2 (D5) | `allow_the_workspace_domain_alone_for_iap` runs in both suites. The edge checks exact grants in `only_named_hosts_use_iap_and_neither_is_cached` and `allow_the_workspace_domain_and_a_user_for_iap`. The mixed stack plan (`temporary_iap_for_both_services`) and service test (`only_iap_invokes_the_service`) cover service-agent invocation. The backend-free graph orders both pairs of grants behind audit configuration and API enablement. |
| S3 (D5) | Edge and stack refusal runs cover other domains, subdomains (`domain:sub.wales.nhs.uk`), suffix domains (`domain:wales.nhs.uk.example.com`), users outside the domain, uppercase entries, groups, `allUsers`, `allAuthenticatedUsers` and empty sets. `refuse_another_domain_for_iap` includes the allowed domain too. The service suite still refuses domain invokers, other invalid principals and both inconsistent invoker settings. |
| S4 | `retiring_iap_removes_the_invoker` and `the_public_read_alone_is_cached_and_never_stale` after mocked applies check the configuration only. An isolated stack re-plan removed all four grants. The pinned provider with synthetic state refused still-enabled IAP under the guard and accepted disabled IAP. |
| S5 | [Operator steps](../../../operations/google-cloud-hosting.md#temporary-iap-on-the-two-pre-prod-hosts), `build/public-identifiers.test.ts` and manual review of public text. Live verification belongs to `STY-258`. |
