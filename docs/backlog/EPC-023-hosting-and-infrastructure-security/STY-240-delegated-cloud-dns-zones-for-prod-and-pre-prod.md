# STY-240: Delegated Cloud DNS zones and CAA records for `prod` and `pre-prod`

- **Status**: Proposed — S1–S3 delivered; S4 awaits the owner-led apply from `main`
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md)
  (hard)
- **Binding ADRs**: ADR-021, ADR-018, ADR-016, ADR-020
- **Suggested model**: Sonnet — bounded Terraform Cloud DNS module, standalone
  operator-applied DNS stack, CI wiring and hosting runbook steps
- **Delivered**: _(PR link in merge history)_

## Summary

Adds a reusable Cloud DNS Terraform module and standalone operator-applied DNS stack, then
provisions the delegated public Cloud DNS zones in `prod` (root delegated subdomain) and
`pre-prod` (child subdomain) with explicit CAA records and the `prod` to `pre-prod` child
`NS` delegation. Running this first yields `prod`'s four Google-assigned nameservers
immediately so DHCW's DNS team can submit the single external parent-domain `NS` delegation
request without delaying edge rollout. No API code, Cloud Run services, load balancers or
TLS certificates are provisioned here; public DNS propagation after external `NS`
publication is verified in `STY-120`.

## Scope

- **Reusable module (`infra/modules/dns-zone/`)**: provisions a public
  `google_dns_managed_zone` with `prevent_destroy = true` (protecting against accidental
  zone replacement rotating Google's assigned nameserver shard), apex `CAA` records
  permitting Google Trust Services (`pki.goog`) and Let's Encrypt (`letsencrypt.org`) while
  refusing wildcard certificates (`issuewild ";"`), and optional child subdomain `NS`
  delegation record sets (`child_delegations`), with input validations and mocked
  `terraform test` coverage.
- **Standalone operator-applied stack (`infra/dns/`)**: enables `dns.googleapis.com`
  (`disable_on_destroy = false`), stores state in `$PROJECT_ID-bootstrap-state` under
  prefix `dns` without managing the bucket resource itself (so `infra/bootstrap/` later
  imports and owns the same bucket under prefix `bootstrap` with zero state conflict, and
  automated `infra-apply` cannot destroy a delegated zone), reads the unpublished domain
  name and child nameservers strictly from private untracked variables, adds `*.tfplan` to
  `infra/.gitignore`, and integrates into `infra/ci/verify.sh`.
- **Hosting runbook (`docs/operations/google-cloud-hosting.md`)**: documents creating
  `$PROJECT_ID-bootstrap-state` (and skipping bootstrap step 4's bucket creation once it
  exists), storing private `dns.tfvars.json` and the saved plan (`terraform plan -out=…`)
  in a private temporary directory (`umask 077; mktemp -d`) deleted immediately after apply
  (keeping `dns.tfvars.json` in DHCW's private governance store until `infra/bootstrap/`
  creates the config bucket), applying `infra/dns/` from a clean checkout of `main` on
  `pre-prod` then `prod` under time-bound temporary roles
  (`roles/serviceusage.serviceUsageAdmin`, `roles/storage.admin`, `roles/dns.admin`; zero
  `roles/owner`) — honouring `STY-121` D2's operator-host rule subject to D5's one-time
  empty-zone exception — comparing before/after full project IAM policies (every member),
  service accounts and user-managed keys, and state-bucket and DNS-zone IAM policies in
  both projects (recorded privately), verifying authoritative and referral answers directly
  against Google's assigned nameservers, handing `prod`'s four `NS` records to DHCW's DNS
  team, documenting safe teardown order (removing parent `NS` records and waiting out their
  TTL before deleting a zone or project), confirming every temporary role is removed, and
  revoking both `gcloud` credentials.
- **Live apply on `pre-prod` and `prod`**: runs zero API code (satisfying `STY-120` D2 and
  `ADR-018`), creates both Cloud DNS zones and the `prod` to `pre-prod` child `NS`
  delegation, verifies authoritative `SOA`, `NS` and `CAA` responses, and hands `prod`'s
  four nameservers to DHCW's DNS team for the parent-domain `NS` request.

## Acceptance criteria

### S1: Reusable Cloud DNS module enforces FQDN shape, CAA hardening, child delegation and destroy protection

**Given** `infra/modules/dns-zone/` with a valid trailing-dot FQDN and optional
`child_delegations` map
**When** `infra/ci/verify.sh` runs (`terraform fmt`, `validate`, `test`, TFLint and Trivy
config scan)
**Then** the module declares a public `google_dns_managed_zone` with
`prevent_destroy = true`, apex `CAA` records (`0 issue "pki.goog"`,
`0 issue "letsencrypt.org"` and `0 issuewild ";"`), one `NS` record set per entry in
`child_delegations`, and outputs `name_servers`, `zone_name` and `dns_name`
**And** invalid inputs (missing trailing dot, wildcard `dns_name`, malformed delegation
target or empty nameserver list) fail Terraform validation.

### S2: Standalone `infra/dns/` stack isolates DNS state and keeps all unpublished domain identifiers private

**Given** `infra/dns/` configured with GCS backend prefix `dns` and private untracked
variables
**When** `infra/ci/verify.sh`, `pnpm repo:test` and a manual public-hygiene read run
**Then** `infra/dns/` enables `dns.googleapis.com` (`disable_on_destroy = false`), passes
every domain name and project identifier strictly through variables with zero hardcoded
custom domains, project IDs, project numbers or email addresses
**And** `build/public-identifiers.test.ts` (fixed shapes), the manual read (unpublished
custom domains and project IDs) and `infra/ci/verify.sh` pass with zero warnings or
identifier findings.

### S3: Hosting runbook documents least-privilege operator apply, registrar handoff, teardown order and clean-up

**Given** `docs/operations/google-cloud-hosting.md`
**When** an operator follows the delegated Cloud DNS setup procedure for `pre-prod` and
`prod`
**Then** the procedure specifies creating `$PROJECT_ID-bootstrap-state` in `europe-west2`
(uniform bucket-level access, public access prevention and versioning, noting that
`infra/bootstrap/` step 4 is skipped once the bucket exists), writing both private
`dns.tfvars.json` and the saved plan (`terraform plan -out=…`) inside one private
temporary directory (`umask 077; mktemp -d`) deleted immediately after apply (keeping
`dns.tfvars.json` in DHCW's private governance store until `infra/bootstrap/` creates the
project's config bucket), running from a clean checkout of `main` with that reviewed saved
plan under time-bound temporary roles (`roles/serviceusage.serviceUsageAdmin`,
`roles/storage.admin`, `roles/dns.admin`; zero `roles/owner`) — requiring an operator
account with no live credential on any agent host (`STY-121` D2; one-time empty-zone
exception recorded in D5) — applying `pre-prod` first and then `prod` with `pre-prod`'s
child `NS` delegation, verifying responses directly against Google's assigned nameservers,
supplying only the four `NS` records (no glue, `CAA` or `DS` records needed at the parent)
for the external delegation request, removing parent `NS` records and waiting out their TTL
before deleting any zone or project (and treating any recreated zone as needing a new
delegation), removing every temporary role, comparing before/after full project IAM
policies (all members), service accounts and user-managed keys, and state-bucket and
DNS-zone IAM policies in both projects (recorded privately), and running
`gcloud auth application-default revoke && gcloud auth revoke` (plus signing out any
browser session on an agent host).

### S4: Live `pre-prod` and `prod` Cloud DNS zones and child delegation answer as expected (owner decision D1)

**Given** the `pre-prod` and `prod` Google Cloud projects
**When** the operator applies `infra/dns/` to `pre-prod` and then `prod` (passing
`pre-prod`'s four assigned nameservers into `prod`'s `child_delegations`)
**Then** `prod`'s zone answers authoritatively (`dig @<prod-ns>`) with its `SOA`, `NS` and
apex `CAA` (`pki.goog`, `letsencrypt.org`, `issuewild ";"`) and returns the `pre-prod`
child `NS` delegation referral pointing to `pre-prod`'s four nameservers
**And** `pre-prod`'s zone answers authoritatively (`dig @<preprod-ns>`) with its `SOA`,
`NS` and apex `CAA` records
**And** `pre-prod` holds zero IAM rights on `prod`'s zone, zero API code or Cloud Run
services are deployed, the before/after comparison of full project IAM policies (all
members), service accounts and user-managed keys, and state-bucket and DNS-zone IAM
policies in both projects confirms zero unexpected or lingering grants (recorded
privately), the private temp directory holding variables and saved plan is deleted,
`gcloud` credentials are revoked (and any browser session on an agent host signed out),
and `prod`'s four nameservers are recorded privately and handed to DHCW's DNS team
(leaving public propagation after external registrar publication to be verified in
`STY-120`).

## Tests

- Mocked `terraform test` suites in `infra/modules/dns-zone/tests/` and
  `infra/dns/tests/` covering validation refusals and `child_delegations` / `CAA` resource
  wiring (no literal-attribute copy tests, per `infra/AGENTS.md`).
- `infra/ci/verify.sh` (which auto-discovers every directory holding `versions.tf` and
  Trivy-scans all of `infra/`), plus `pnpm repo:test` and `pnpm test:docs`.
- Live `dig @<assigned-ns>` checks against Google's assigned nameservers for both
  `pre-prod` and `prod` (authoritative apex `SOA`/`NS`/`CAA` on each, and child `NS`
  referral from `prod`), recording only public-safe proof (zero unpublished domains,
  project IDs, numbers or emails) in Delivery and the PR body.

## Decisions

- **D1** (owner, 2026-12-17, `STY-120` grilling Q2 follow-up): DNS delegation topology →
  single external parent-domain `NS` delegation to `prod`'s Cloud DNS zone, with `prod`'s
  zone delegating the `pre-prod` child subdomain to `pre-prod`'s Cloud DNS zone (over two
  sibling external delegations or keeping all records externally), split into this priority
  story so the external `NS` delegation request starts immediately ahead of `STY-120`.
- **D2** (owner, 2026-12-17, `STY-120` grilling Q2): three-origin subdomain model (public
  site at the delegated apex, dedicated editor+API host, dedicated public-read API host)
  under a shared parent registrable domain; HSTS remains `max-age=31536000` without
  `includeSubDomains` or `preload`, and TLS uses Certificate Manager DNS-01 (`STY-120`).
- **D3** (agent, 2026-12-17): isolate Cloud DNS zones in a standalone operator-applied
  `infra/dns/` stack using `$PROJECT_ID-bootstrap-state` with backend prefix `dns` (not
  managing the bucket resource itself) and `prevent_destroy = true`, over placing them in
  `infra/envs/prod/` or `infra/bootstrap/`, so automated `infra-apply` cannot accidentally
  destroy a zone and rotate Google's assigned nameserver shard (`ns-cloud-a..e`), and so
  DNS can land before `STY-120` and `STY-121` create the full environment stacks.
  (`google_dns_managed_zone` is a global resource; `$PROJECT_ID-bootstrap-state` stays in
  `europe-west2`.)
- **D4** (owner, 2026-12-17, `STY-240` review Q1): leave Cloud DNS DNSSEC signing `off`
  until a chain of trust (`DS` record) to the parent domain is available, accepting the
  residual risk of unsigned DNS answers until then (mitigated by TLS + HSTS, CA
  multi-perspective issuance corroboration and explicit apex `CAA` records inside our
  Cloud DNS zones); requires `#trivy:ignore:AVD-GCP-0013` citing D4 on the zone resource,
  updates `EPC-023` _The edge_, and reopens signing once a parent chain of trust exists.
- **D5** (owner, 2026-12-17, `STY-240` review Q2): accept a one-time exception to
  `STY-121` D2's operator-host isolation rule strictly for `STY-240`'s initial empty-zone
  apply (zero API code, zero real data, zero live traffic); the exception ends when
  `STY-240`'s apply finishes (`STY-120` and `STY-121` follow the full `STY-121` D2 rule,
  recorded in `STY-121` D8). Every apply still runs from a clean checkout of `main` with a
  reviewed saved plan in the private temporary directory (deleted immediately afterwards),
  verifies before/after diffs of full project IAM (all members), service accounts and
  user-managed keys, and state-bucket and DNS-zone IAM in both projects, and revokes
  `gcloud` credentials (plus any browser session on an agent host).
- **D6** (agent, 2026-12-17): keep this record live until the owner confirms S4's
  checks, clean-up and external delegation request; record only public-safe evidence.

## Starting point

- Both `pre-prod` and `prod` projects exist; the operator uses the runbook's temporary
  roles (`roles/serviceusage.serviceUsageAdmin`, `roles/storage.admin`, `roles/dns.admin`;
  zero `roles/owner`), and Cloud DNS is permitted under the projects' effective
  organisation policies.
- `infra/ci/verify.sh` discovers every Terraform directory by its `versions.tf` and runs
  `trivy config --exit-code 1` across `infra/`; leaving DNSSEC `off` (D4) raises
  `AVD-GCP-0013`, so `google_dns_managed_zone` carries `#trivy:ignore:AVD-GCP-0013` citing
  D4 (matching `infra/bootstrap/storage.tf`'s suppression convention).
- Creating `$PROJECT_ID-bootstrap-state` here with the exact name and settings (`europe-west2`,
  uniform bucket-level access, public access prevention, versioning) used by
  `infra/bootstrap/` (prefix `bootstrap`) lets `STY-120` and `STY-121` adopt the same
  bucket with zero state conflict (skipping bootstrap step 4's bucket creation).

## Out of scope

- Load balancers, static IPs, `A` records, Certificate Manager DNS-01 authorisations
  (`_acme-challenge` `CNAME` records) and TLS certificates: `STY-120` (`pre-prod`) and
  `STY-121` (`prod`).
- Waiting on external registrar publication before closing this story: public resolution
  (`dig +trace`) is verified at the start of `STY-120`'s live `pre-prod` proof once the
  external `NS` records are live.
- Full `pre-prod`/`prod` project bootstrap (`infra/bootstrap/`), service accounts,
  `policy-check`, VPC, Cloud SQL and Cloud Run services: `STY-120` and `STY-121`.
- Guard alerts on Cloud DNS zone/record-set changes and project IAM changes, and bounded
  real-data re-apply of `infra/dns/` in both `pre-prod` and `prod` before either holds
  real data: handed off to `STY-121` (and `STY-122` for full security alert routing).
- Enabling Cloud DNSSEC signing and publishing a parent `DS` record: deferred until a
  parent chain of trust is available (D4).

## Delivery

### Departures

None for S1–S3. S4 remains required here: the owner's clean `main` rule (D5)
requires the stack to land before the operator applies it. No live plan, apply,
IAM change or DNS handoff has taken place.

### Contract for dependents

`STY-120` and `STY-121` still depend on S4. Import the existing bootstrap bucket
under `bootstrap`, leaving the `dns` state alone. Use `zone_name` and `dns_name` for
edge records; the DNS stack owns the zone, apex CAA and child NS sets. `STY-120`
checks public propagation; `STY-121` bounds subsequent applies before real data.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                         |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `infra/modules/dns-zone/tests/dns_zone.tftest.hcl`: `only_the_two_issuers_at_the_apex_and_no_wildcards`, `each_child_has_its_own_referral_in_the_parent_zone` and input refusals. Red with weakened validation or changed CAA or NS data.                                                                       |
| S2 ✅    | `infra/dns/tests/dns.tftest.hcl`: `parent_delegates_to_the_servers_returned_by_the_child` (red without the handoff). `infra/ci/verify.sh` discovered both directories; `build/infra-step-images.test.ts` checks Dependabot coverage. `build/public-identifiers.test.ts` and manual review cover public hygiene. |
| S3 ✅    | [Google Cloud hosting](../../operations/google-cloud-hosting.md), _Delegate Cloud DNS_ and _Bootstrap a project_ steps 4–5.                                                                                                                                                                                     |
| S4       | Pending owner-led live proof and delegation request (D6).                                                                                                                                                                                                                                                       |
