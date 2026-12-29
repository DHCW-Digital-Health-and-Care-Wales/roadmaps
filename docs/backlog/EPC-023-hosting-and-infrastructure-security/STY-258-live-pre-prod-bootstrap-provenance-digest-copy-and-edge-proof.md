# STY-258: Live `pre-prod` application: provenance-verified digest copy, migration and end-to-end edge proof

- **Status**: Proposed — split from `STY-120` (D1–D16); its live foundation moved to
  `STY-264` (owner, 2026-12-23, D5)
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md) (hard),
  [STY-254](../_archive/EPC-023-hosting-and-infrastructure-security/STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md) (hard),
  [STY-255](../_archive/EPC-023-hosting-and-infrastructure-security/STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md) (hard),
  [STY-256](../_archive/EPC-023-hosting-and-infrastructure-security/STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md) (hard),
  [STY-257](../_archive/EPC-023-hosting-and-infrastructure-security/STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md) (hard),
  [STY-259](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md) (hard), [STY-263](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md)
  (hard — with `STY-259`, transitively covering `STY-104` and `STY-262`, so the copied
  digest already holds all seven platform CLIs),
  [STY-264](../_archive/EPC-023-hosting-and-infrastructure-security/STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md) (hard),
  `STY-291` (hard while administrators settle the long-term invocation policy, D12),
  [DEF-085](../_archive/defects/DEF-085-cloud-armor-rejects-capture-group-in-hidden-probes-rule.md) (hard),
  [DEF-086](../_archive/defects/DEF-086-readiness-rejects-cloud-sql-iam-logins-owning-objects-in-cloudsqladmin.md) (hard)
- **Binding ADRs**: ADR-015, ADR-016, ADR-017, ADR-018, ADR-020 §STY-120 amendments, ADR-021 §STY-120 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Runs the operator-assisted live application deployment and edge proof on the `pre-prod`
Google Cloud project (holding zero real data and zero invitations), on the foundation
`STY-264` left: verifies SLSA v1.0 provenance and copies the immutable production image
digest into `pre-prod`'s registry, provisions `pre-prod`'s Internal Google Workspace OAuth
client, migrates the database, brings up the edge, and proves every TLS, header,
rate-limit, CDN, egress and restricted-logging control live.

## Scope

D11 qualifies the earlier D2 and the host-isolation references below for the
empty-project sessions only. The operator must use an isolated host and account
once the OAuth secret is in place. Complete the D11 audit and re-qualification
before any real data enters.

Operator-executed live `pre-prod` apply and verification strictly under `STY-121` D2 host
isolation (no live credentials on any agent host, clean checkout of `main`, reviewed saved
plans, before/after full IAM and key diffs recorded privately), runbook refinements from
live findings, and threat-model `Mitigated` promotions where proven (never editing
`identity-threat-model.md` §7).

## Acceptance criteria

### S2: Provenance-verified & scanned digest copy, OAuth secret and `api:migrate` succeed (STY-120 D2, D8, D10, D11; STY-121 D2, D5)

**Given** owner-recorded Phase 1 sign-off in `docs/analysis/identity-threat-model.md` §7
(never edited by an agent) and `STY-264`'s non-API foundation, caller-role grants and
clean-empty baseline backup
**When** the operator — acting directly as the owner under
`STY-121` D2 host isolation (independent of GitHub and out of agent reach) — cross-checks
`infra/cloudbuild/provenance-key.json` against Cloud KMS per the runbook's pin procedure,
verifies a `main` production image digest's SLSA v1.0 DSSE signature and payload against
that pinned key, runs a fail-closed Trivy vulnerability scan
matching `STY-121` D5 (refusing any fixable `HIGH`/`CRITICAL` findings under
`.trivyignore.yaml`), copies the digest into `pre-prod`'s `--immutable-tags` Artifact
Registry under a time-bound operator grant, populates `pre-prod`'s Internal Google
Workspace OAuth client secret out of band (`user_managed` replication exclusively in
`europe-west2`), and applies `migration_image` (with `service_image = null`) to run
`api:migrate`
**Then** `api:migrate` succeeds
cleanly over direct private-IP TCP with `GOOGLE_MANAGED_INTERNAL_CA` `sslmode=verify-ca`
and GCE metadata-server IAM OAuth2 tokens (proving metadata-server IP reachability on the
isolated zero-egress subnet) with zero real data in Cloud SQL.

### S3: Live edge proof confirms TLS, host isolation, headers, decoded-path rate limits, CDN and restricted logs (STY-120 D4, D6, D7, D12–D15)

**Given** S2's verified `api:migrate` execution and `service_image` applied with
`infra/modules/edge/` active on `pre-prod`
**When** the operator runs the live edge verification suite against `pre-prod`'s editor
and public-read custom hosts
**Then** all of the following are observed live (recording only public-safe proof, zero
unpublished domains, project IDs, numbers, emails or rate-limit thresholds):

- Certificate Manager DNS-01 certificates are `ACTIVE` with TLS 1.2+ modern cipher policy
  and HTTP→HTTPS redirect;
- editor `/` serves strict CSP, `frame-ancestors 'none'`,
  `Strict-Transport-Security: max-age=31536000` (no `includeSubDomains`/`preload`) and
  `GET /api/v1/auth/providers` lists `google` only;
- public-read host returns `404` (`Cache-Control: no-store`,
  `Access-Control-Allow-Origin: *`) for an unknown tenant slug, and live Cloud CDN
  backend configuration is confirmed (`USE_ORIGIN_HEADERS`, `serve_while_stale = 0`,
  `include_query_string = false`, deferring the live `200` cache-hit and `?x=1`/`?x=2`
  query-string normalisation proof to `STY-122` once `create-tenant` creates the first
  tenant through the supported ADR-019 path);
- direct `*.run.app` addresses are disabled, both unknown `Host` with valid SNI and an
  IP-literal `Host` return `404` at the edge, and `/health`, `/ready` and their
  URL-encoded forms return `404` at the edge;
- Cloud Armor `throttle` returns `429` on uncached bursts against `/api/v1/auth/sign-in`,
  its URL-encoded form `/api/v1/auth/sign%2Din`, `/api/v1/auth/callback/google`,
  `/api/v1/invitations/lookup`, and uncached public-read requests;
- both Load Balancer and Cloud Run `run.googleapis.com/requests` logs land in the
  restricted `europe-west2` log bucket and are confirmed absent from `_Default` (and
  checked against any inherited folder/organisation aggregated log sinks).

### S4: Operator clean-up, full inventory diff and host-isolation compliance (STY-121 D2, D8, D15)

**Given** S1–S3 complete
**When** temporary operator roles are removed and before/after inventories are compared
**Then** full project IAM policies, service accounts, user-managed keys (`0`), state and
config bucket IAM, Artifact Registry repository IAM, restricted log-bucket IAM, Secret
Manager IAM, Cloud DNS zone IAM, Cloud SQL user list (`cloudsqlsuperuser` memberships
equal to the expected built-in set alone, `postgres` password rotated to a discarded
value if the fallback ran), `data_api_access = DISALLOW_DATA_API`, and (if the
IAP-tunnelled private-VM fallback ran) Compute Engine instances (`0`), VPC firewall rules
and IAP tunnel IAM confirm zero unexpected or lingering resources or grants (recorded
privately), private temp dirs/plans are deleted, `gcloud` and ADC credentials are
revoked, `pre-prod` holds zero real user data and zero invitations, and any live runbook
lessons and verified threat-model rows are updated without touching §7.

## Tests

- Live operator verification commands (TLS, HTTP headers, valid-SNI unknown
  `Host` and IP-literal `Host` `404`, decoded-path `/api/v1/auth/sign%2Din` `429`, public
  `404`/`no-store` and CDN backend-service config check, Cloud Logging restricted-bucket
  vs `_Default` queries, and before/after IAM/key/SQL/compute diffs), with only
  public-safe summaries recorded in Delivery and the PR body (`infra/AGENTS.md`).
- `pnpm repo:test` and `pnpm test:docs` (plus `pnpm infra:verify` if live proof prompts
  any Terraform/runbook adjustment).

## Decisions

- **D1** (owner, 2026-12-02 & 2026-12-21, `STY-120` D1, D2, D8): prove the edge live on
  `pre-prod` holding zero real data and zero invitations; non-API infrastructure may be
  applied ahead of §7, while the first API deployment, `api:migrate` and OAuth client
  strictly wait on the owner's §7 Phase 1 sign-off entry (owner confirmed Phase 1 signed
  off on 2026-12-15 and nothing since reopens it).
- **D2** (owner, 2026-12-17 & 2026-12-21, `STY-121` D2/D8/D15, `STY-120` D11): full `STY-121`
  D2 host isolation applies (no `STY-240` D5 or `STY-264` D11 exception); before starting
  `STY-258`, confirm `STY-121` D15's operator re-qualification (no live `gcloud`, ADC or
  browser credential on any agent host, and `STY-264`'s staged private evidence moved off
  the host and deleted). Prove passwordless IAM `bootstrap.sql` via Data API first (done in
  `STY-264`), checking `cloudsqlsuperuser` attributes and single-transaction execution
  before falling back to an ephemeral `postgres` password or IAP private VM.
- **D3** (owner, 2026-12-22, with Opus; refines D1): owner confirmed that `STY-104` and
  `STY-259`'s platform CLI additions (including platform-Admin member promotion in
  `redeem_invitation`, nullable `sessions.identity_id` and audited `lookup-person`) are
  not material to the 2026-12-15 Phase 1 sign-off and do not reopen it (`identity-threat-model.md`
  §7 remains owner-only).
- **D4** (owner, 2026-12-22, with Opus; refines S2, S3, S4): within S2's single Data API /
  `bootstrap.sql` admin session, also grant `roadmaps_platform` and `roadmaps_purge` to
  `STY-256`'s dormant platform and purge IAM logins (and verify all five logins in S4's
  SQL user inventory); immediately after removing the temporary admin login and confirming
  `DISALLOW_DATA_API` — and **before** running `api:migrate` — take one on-demand
  `europe-west2` Cloud SQL clean-empty baseline backup (`--location=europe-west2`) for
  `STY-261`'s `pre-prod` reset; copy a provenance-verified `main` digest that already
  includes `STY-104` and `STY-259` (declared via `Depends on` on `STY-259`) so `STY-261`
  reuses the same migrated image; move S3's deferred live `200` Cloud CDN cache-hit and
  `?x=1`/`?x=2` query-string normalisation proof from `STY-122` to `STY-261`.
- **D5** (owner, 2026-12-23, refine-sizing 2a): move the live foundation to
  [STY-264](../_archive/EPC-023-hosting-and-infrastructure-security/STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md): S1
  whole; S2's `bootstrap.sql`, caller-role grants, Data API shutdown and fallback; S4's
  `STY-240` runbook entry; and D4's single admin session, five grants and baseline backup,
  which no longer happen here. The hard dependency on `STY-264` satisfies S4's "S1".
- **D6** (agent, 2026-12-23, security review): before any apply, compare live `pre-prod` with
  `STY-264`'s privately recorded after-inventory (IAM, service accounts, keys, SQL users and
  `cloudsqlsuperuser` members, `DISALLOW_DATA_API`, and the baseline backup's identity, time
  and location) and stop on any difference. S4 compares against `STY-264`'s "before", so no
  change made while `pre-prod` stood idle is absorbed into the comparison.
- **D7** (agent, 2026-12-23, security review): if `bootstrap.sql` or a database login changed
  since the commit `STY-264` recorded, repeat `STY-264` S2 and S3 whole and in order before
  `api:migrate`, while the database is still empty, then delete the superseded backup. S4
  confirms its absence and privately records the new backup's identity, time and location.
  The retaken backup is then `STY-264`'s baseline wherever a record names it.
- **D8** (agent, 2026-12-23, `STY-254` security review): prove that the metadata server
  narrows the API's database token to `sqlservice.login`, as `STY-254` asks of it and Cloud
  Run's documentation does not state, recording no token.
- **D9** (agent, 2026-12-23, `STY-256` delivery and reviews): prove live what `STY-256` could
  not. From the isolated subnet, `api:migrate` and `roadmaps-public` reach PostgreSQL and the
  metadata server, and a connection to any other address fails, since Google does not say
  plainly that a firewall rule with no target covers Cloud Run. Before the services'
  first apply, ask Cloud Run with `validateOnly=true` whether it takes
  `default_uri_disabled` with no launch stage.
- **D10** (agent, 2026-12-23, `STY-257` delivery): prove live what `STY-257` could not,
  since a mocked test cannot see Google refuse a configuration. Google takes one endpoint
  group behind two backend services and Certificate Manager's global resources under
  `gcp.resourceLocations`. `STY-264` already proved live on `audit-logs` that Google accepts
  a log-view IAM binding with nobody in it (`audit_log_readers = []`) and that a project log
  sink fills its own log bucket with no grant of its own; confirm the same for `request-logs`
  when the edge applies. `/health`, `/ready`, sign-in and invitation
  lookup meet the same rules with `%0A` at the end of the path, and `//health`, `/./health`,
  `/%2e/health`, `/x/../health` and `//api/v1/auth/sign-in` reach no route. A client that names neither host in its TLS
  handshake is refused there, before any `404`. A plan that changes nothing runs with the
  runbook's roles alone; drop from later applies any that it shows are not needed.
- **D11** (owner, 2026-12-25, session start): accept a one-time exception to `STY-121` D2's
  operator-host isolation rule strictly for `STY-258`'s zero-real-data `pre-prod` session
  (zero tenants, zero users, zero invitations, mirroring `STY-264` D11 and recorded in
  `STY-121` D17): explicit owner approval before every `terraform apply`, the Internal
  Google Workspace OAuth client secret created and uploaded directly by the owner out of
  agent reach, private evidence staged outside the checkout (`0700`/`0600`), temporary IAM
  clean-up and `gcloud`/ADC credential revocation whenever paused or closed, and `STY-121`
  D15's re-qualification, browser sign-out and `CHO-147` cross-scope audit-log review
  extended to cover `STY-258`'s session window(s) before real data enters `pre-prod`.
- **D12** (owner, 2026-12-29): after Stage 3's `validateOnly` check, keep its output
  private. While administrators settle the long-term invocation policy, Stage 4 proceeds
  through `STY-291`'s temporary `pre-prod` Load Balancer IAP toggle (`temporary_iap_members`
  set; zero API auth changes so §7 Phase 1 sign-off stands). S3's `public-read` Cloud CDN
  backend-config proof and anonymous public-read check are deferred until `temporary_iap_members`
  returns to `null` under the [retirement procedure](../../operations/google-cloud-hosting.md#retire-temporary-iap).
- **D13** (owner, 2026-12-29, `DEF-085` D1): Stage 4 depends on `DEF-085` (replacing the
  RE2 capture group in `infra/modules/edge/security-policies.tf`'s hidden-probes rule with
  decoded-path `startsWith` checks) landing on `main` first, so Google Cloud accepts the
  `editor` and `public-read` Cloud Armor security policies.

## Out of scope

- `prod` project bootstrap (`STY-265`), foundation and edge (`STY-121`).
- Automated Cloud Deploy / promotion pipeline, `pre-prod` `policy-check` and `infra/dns/`
  bounded re-apply (`STY-265`), `prod`'s (`STY-121`) and the strict IAM allow-list
  (`CHO-115`).
- `pre-prod` platform operator Cloud Run Jobs Terraform (`STY-260`), Python operator
  wrapper (`STY-270`) and live zero-real-data platform CLI proof, live `200` Cloud CDN
  cache-hit and query-string normalisation proof, and clean baseline reset (`STY-261`).
- First real human Google Workspace sign-in (`STY-269`), scheduled retention purges, 12-hourly
  unread Secret Manager version backstop (>12h threshold, ≤24h max age) and 2-year
  security-event export (`STY-267`),
  security alerting (`STY-268`) and `prod` platform jobs (`STY-122`). While `pre-prod` awaits
  `STY-267`'s 1-day
  `sign_in_transactions` purge, anonymous sign-in starts remain bounded by Cloud Armor
  `throttle` and zero real data, and the operator may optionally restrict editor source
  ranges if `pre-prod` sits idle between `STY-258` and `STY-267`.
