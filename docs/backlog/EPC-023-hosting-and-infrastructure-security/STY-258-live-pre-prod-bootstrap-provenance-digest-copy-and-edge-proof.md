# STY-258: Live `pre-prod` bootstrap, provenance-verified digest copy and end-to-end edge proof

- **Status**: Proposed — split from `STY-120` (D1–D16); non-API infra may run ahead of §7, API deploy and edge proof wait on owner's §7 Phase 1 entry and external `NS` publication
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md) (hard),
  [STY-254](STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md) (hard),
  [STY-255](STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md) (hard),
  [STY-256](STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md) (hard),
  [STY-257](STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md) (hard)
- **Binding ADRs**: ADR-015, ADR-016, ADR-017, ADR-018, ADR-020 §STY-120 amendments, ADR-021 §STY-120 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Runs the operator-assisted live bootstrap and edge proof on the `pre-prod` Google Cloud
project (holding zero real data and zero invitations): confirms effective organisation
policies and external DNS propagation, applies `infra/bootstrap-env/` and
`infra/envs/pre-prod/`, proves passwordless IAM `bootstrap.sql` execution over the Data
API, verifies SLSA v1.0 provenance and copies the immutable production image digest into
`pre-prod`'s registry, provisions `pre-prod`'s Internal Google Workspace OAuth client
after the owner's §7 Phase 1 sign-off entry, migrates the database, brings up the edge,
and proves every TLS, header, rate-limit, CDN, egress and restricted-logging control live.

## Scope

Operator-executed live `pre-prod` apply and verification strictly under `STY-121` D2 host
isolation (no live credentials on any agent host, clean checkout of `main`, reviewed saved
plans, before/after full IAM and key diffs recorded privately), runbook refinements from
live findings, and threat-model `Mitigated` promotions where proven (never editing
`identity-threat-model.md` §7).

## Acceptance criteria

### S1: Effective org policies, external `NS` propagation and non-API `pre-prod` foundation verified (STY-120 D2, D4, D5)

**Given** the `pre-prod` Google Cloud project and `STY-240`'s delegated Cloud DNS zones
**When** the operator reads `pre-prod`'s effective organisation policies (checking
`constraints/run.managed.requireInvokerIam`, legacy `constraints/run.requireInvokerIam`,
`constraints/iam.allowedPolicyMemberDomains`, `constraints/run.allowedIngress`,
`constraints/iam.disableServiceAccountKeyCreation` and `constraints/gcp.resourceLocations`),
checks external `NS` publication via `dig +trace`, and applies `infra/bootstrap-env/`
(importing `$PROJECT_ID-bootstrap-state` without touching prefix `dns`) and
`infra/envs/pre-prod/` with `migration_image = null` and `service_image = null`
**Then** all required `pre-prod` organisation policies are confirmed enforced (requesting
org-admin updates where needed before continuing), `dig +trace` resolves `pre-prod`'s
delegated zone cleanly from the public root, and VPC, Private Service Access, private-IP
Cloud SQL PG18, IAM DB users, CA secret and OAuth secret shell exist with zero API code
running.

### S2: Passwordless IAM `bootstrap.sql`, provenance-verified digest copy, OAuth secret and `api:migrate` succeed (STY-120 D2, D8, D10, D11)

**Given** owner-recorded Phase 1 sign-off in `docs/analysis/identity-threat-model.md` §7
(never edited by an agent) and S1's non-API foundation
**When** the operator runs `bootstrap.sql` via Cloud SQL Data API (`--auto-iam-authn`
under a temporary operator `CLOUD_IAM_USER` with `SET ROLE cloudsqlsuperuser`, falling
back to an ephemeral rotated `postgres` password or IAP-tunnelled private VM only if live
proof shows Data API or `cloudsqlsuperuser` cannot complete it), removes the temporary
admin login and disables Data API, grants each IAM service account its single caller role,
verifies a `main` production image digest's SLSA v1.0 DSSE signature and payload against
`infra/cloudbuild/provenance-key.json` and copies it into `pre-prod`'s `--immutable-tags`
Artifact Registry, populates `pre-prod`'s Internal Google Workspace OAuth client secret
out of band, and applies `migration_image` to run `api:migrate`
**Then** `bootstrap.sql` and `api:migrate` succeed cleanly over private IP with verified
`GOOGLE_MANAGED_INTERNAL_CA` TLS and IAM OAuth2 tokens (proving metadata-server IP
reachability on the isolated zero-egress subnet) and zero passwords or real data exist in
Cloud SQL.

### S3: Live edge proof confirms TLS, host isolation, headers, decoded-path rate limits, CDN and restricted logs (STY-120 D4, D6, D7, D12–D15)

**Given** `service_image` applied with `infra/modules/edge/` active on `pre-prod`
**When** the operator runs the live edge verification suite against `pre-prod`'s editor
and public-read custom hosts
**Then** all of the following are observed live (recording only public-safe proof, zero
unpublished domains, project IDs, numbers, emails or rate-limit thresholds):

- Certificate Manager DNS-01 certificates are `ACTIVE` with TLS 1.2+ modern cipher policy
  and HTTP→HTTPS redirect;
- editor `/` serves strict CSP, `frame-ancestors 'none'`, `Strict-Transport-Security:
max-age=31536000` (no `includeSubDomains`/`preload`) and `GET /api/v1/auth/providers`
  lists `google` only;
- public-read host serves `GET /api/v1/public/{tenantSlug}/roadmaps` with `404` for an
  unknown slug, `Access-Control-Allow-Origin: *`, `Cache-Control: public, max-age=300` on
  `200` (verified on an empty/synthetic or 404 check without introducing real staff data),
  Cloud CDN cache hit with query strings normalised (`?x=1` / `?x=2` hit the same cache
  entry) and `serve_while_stale = 0`;
- direct `*.run.app` addresses are disabled, unknown `Host` with valid SNI returns `404`,
  and `/health`, `/ready` and their URL-encoded forms return `404` at the edge;
- Cloud Armor `throttle` returns `429` on uncached bursts against `/api/v1/auth/sign-in`,
  its URL-encoded form `/api/v1/auth/sign%2Din`, `/api/v1/auth/callback/google`,
  `/api/v1/invitations/lookup`, and uncached public-read requests;
- both Load Balancer and Cloud Run `run.googleapis.com/requests` logs land in the
  restricted `europe-west2` log bucket and are confirmed absent from `_Default`.

### S4: Operator clean-up, IAM/key diff and host-isolation compliance (STY-121 D2, D8)

**Given** S1–S3 complete
**When** temporary operator roles are removed and before/after inventories are compared
**Then** full project IAM policies, service accounts, user-managed keys (`0`), state and
config bucket IAM, Secret Manager IAM and Cloud DNS zone IAM confirm zero lingering
grants (recorded privately), private temp dirs/plans are deleted, `gcloud` and ADC
credentials are revoked, `pre-prod` holds zero real user data or invitations, and any
live runbook lessons (including striking the `STY-240` hand-made `$PROJECT_ID-bootstrap-state`
entry for `pre-prod`) and verified threat-model rows are updated without touching §7.

## Tests

- Live operator verification commands (TLS, `dig +trace`, HTTP headers, valid-SNI unknown
  `Host` `404`, decoded-path `/api/v1/auth/sign%2Din` `429`, CDN cache-hit and
  query-string normalisation, Cloud Logging restricted-bucket vs `_Default` queries, and
  before/after IAM/key diffs), with only public-safe summaries recorded in Delivery and
  the PR body (`infra/AGENTS.md`).
- `pnpm repo:test` and `pnpm test:docs` (plus `pnpm infra:verify` if live proof prompts
  any Terraform/runbook adjustment).

## Decisions

- **D1** (owner, 2026-12-02 & 2026-12-21, `STY-120` D1, D2, D8): prove the edge live on
  `pre-prod` holding zero real data and zero invitations; non-API infrastructure may be
  applied ahead of §7, while the first API deployment, `api:migrate` and OAuth client
  strictly wait on the owner's §7 Phase 1 sign-off entry (owner confirmed Phase 1 signed
  off on 2026-12-15 and nothing since reopens it).
- **D2** (owner, 2026-12-17 & 2026-12-21, `STY-121` D2/D8, `STY-120` D11): full `STY-121`
  D2 host isolation applies (no `STY-240` D5 exception); prove passwordless IAM
  `bootstrap.sql` via Data API first, checking `cloudsqlsuperuser` attributes and
  single-transaction execution before falling back to an ephemeral `postgres` password or
  IAP private VM.

## Out of scope

- `prod` project bootstrap, foundation and edge (`STY-121`).
- Automated Cloud Deploy / promotion pipeline, `pre-prod`/`prod` `policy-check` and
  `infra/dns/` bounded re-apply (`STY-121`, `CHO-115`).
- First real human Google Workspace sign-in, platform operator jobs, scheduled retention
  purges, 2-year security-event export and security alerting (`STY-122`).
