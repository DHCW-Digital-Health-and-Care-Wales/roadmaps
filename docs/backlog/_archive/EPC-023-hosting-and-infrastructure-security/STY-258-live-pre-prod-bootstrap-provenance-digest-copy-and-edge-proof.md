# STY-258: Live `pre-prod` application: provenance-verified digest copy, migration and end-to-end edge proof

- **Status**: Done — live `pre-prod` provenance-verified digest copy, `api:migrate`,
  services and edge verified end to end under `STY-291` temporary IAP (2026-12-25 &
  2026-12-29)
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-126](STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md) (hard),
  [STY-254](STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md) (hard),
  [STY-255](STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md) (hard),
  [STY-256](STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md) (hard),
  [STY-257](STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md) (hard),
  [STY-259](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md) (hard),
  [STY-263](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md)
  (hard — with `STY-259`, transitively covering `STY-104` and `STY-262`, so the copied
  digest already holds all seven platform CLIs),
  [STY-264](STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md) (hard),
  [STY-291](STY-291-temporary-iap-toggle-for-pre-prod-load-balancer-backends.md) (hard while administrators settle the long-term invocation policy, D12),
  [DEF-085](../defects/DEF-085-cloud-armor-rejects-capture-group-in-hidden-probes-rule.md) (hard),
  [DEF-086](../defects/DEF-086-readiness-rejects-cloud-sql-iam-logins-owning-objects-in-cloudsqladmin.md) (hard)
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

D11 and D14 qualify the earlier D2 and the host-isolation references below for the
empty-project sessions only. Complete the D11/D14 audit, secret rotation and
re-qualification (`STY-121` D17, `STY-265` D6) before any real data enters.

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
  [STY-264](STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md): S1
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
  returns to `null` under the [retirement procedure](../../../operations/google-cloud-hosting.md#retire-temporary-iap).
- **D13** (owner, 2026-12-29, `DEF-085` D1): Stage 4 depends on `DEF-085` (replacing the
  RE2 capture group in `infra/modules/edge/security-policies.tf`'s hidden-probes rule with
  decoded-path `startsWith` checks) landing on `main` first, so Google Cloud accepts the
  `editor` and `public-read` Cloud Armor security policies.
- **D14** (owner, 2026-12-29 & 2026-12-30; extends D11): authorised the agent to
  complete Stage 4, the live edge proofs and the after-inventory under D11's zero-real-data
  exception (explicit owner approval before every `terraform apply`, `google-client-secret`
  v1 uploaded directly by the owner out of band, every temporary IAM binding removed on
  exit), with D11's credential-revocation and private-file-deletion timing following the
  owner's private direction and verified at the pre-real-data gate (D15). Because Stage 4
  plans and applies temporarily held `roles/secretmanager.admin`, `google-client-secret` v1
  is treated as exposed and must be rotated from an isolated host after verified host
  re-qualification, alongside a fresh post-revocation inventory diff and `CHO-147`'s
  continuous cross-scope audit-log review (`STY-121` D17, `STY-265` D6) before real data
  enters `pre-prod`.
- **D15** (owner, 2026-12-30): moves deferred live checks and closeout verifications to
  receiving live records so `STY-258` can close as `Done`: (i) inherited ancestor
  folder/organisation checks (secret readers, aggregated log sinks, inherited IAP accessor
  or Cloud Run invoker grants, and ancestor IAP `allowHttpOptions` settings — where the
  project-scoped operator account receives `PERMISSION_DENIED`) move to `STY-265` (D7)
  with platform-team confirmation before real data enters `pre-prod`; (ii) the four `D10`
  raw-path probes that IAP intercepts (`302`) when sent unauthenticated with
  `curl --path-as-is` (`/./health`, `/%2e/health`, `/x/../health` and
  `//api/v1/auth/sign-in` — browsers normalise `/%2e/health` to `/health` before sending)
  move to `STY-291` IAP retirement (the runbook's _Retire temporary IAP_ step 3 and
  `STY-261` D4); (iii) S4's credential-revocation and private temporary-directory/saved-plan
  deletion clauses follow the owner's private direction under D14 and are verified at the
  `STY-121` D17 and `STY-265` D6 pre-real-data gate.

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

## Delivery

### Departures

- **One-time host-isolation exception extended through Stage 4 (S2–S4, D11, D14)**: per
  D11 and D14, the agent ran Stage 3 (2026-12-25) and Stage 4 (2026-12-29) under explicit
  owner supervision and saved-plan approval while `pre-prod` held zero real data, zero
  tenants, zero users and zero invitations. The owner created the Internal Google Workspace
  OAuth client and uploaded `google-client-secret` v1 directly out of band. Every temporary
  IAM binding on `dev` and `pre-prod` was removed on exit (`0` conditional bindings
  remaining). Because Stage 4 temporarily held `roles/secretmanager.admin`,
  `google-client-secret` v1 is treated as exposed. Before any real data enters `pre-prod`,
  `STY-121` D17 and `STY-265` D6 gate on verified host re-qualification under `STY-121` D2
  (confirmed credential revocation, host browser sign-out, private temporary
  directories/saved plans deleted and staged evidence moved off the host and deleted), a
  fresh post-revocation `pre-prod` inventory diff, rotation of `google-client-secret` from
  an isolated host after revocation, and an independent `CHO-147` cross-scope audit-log
  review covering the continuous window from `2026-12-25` through verified revocation
  (initial capture by `2027-01-23`), listing every `AccessSecretVersion` on
  `google-client-secret` by any principal across the window (reconciled against expected
  `roadmaps` service starts) and reconciling every Cloud Run job execution's service
  account and command.
- **`D6` baseline pre-check expired bindings (S2, D6)**: the `D6` pre-check matched
  `STY-264`'s after-inventory except for two expired conditional `audit-log-review`
  project IAM bindings (recorded privately). Execution paused per D6, the owner confirmed
  both expired review grants were benign and approved their removal, and both were removed
  before any apply ran.
- **Temporary Load Balancer IAP bridge active (S3, D12, D15, `STY-291`)**: the Stage 3
  invocation check completed on 2026-12-25 and its answer is held privately. Stage 4
  proceeded under `STY-291`'s temporary Google-managed Load Balancer IAP bridge on
  `editor` and `public-read` while administrators settle the long-term invocation policy
  (both backend policies matched the approved private allow-list exactly, with no
  condition; `roles/run.invoker` granted on both services to the project's IAP service
  agent alone at service level; zero API auth changes so §7 Phase 1 sign-off stands). Per
  D12 and D15, S3's anonymous public-read check, Cloud CDN backend-configuration proof and
  the four IAP-intercepted `D10` raw-path probes (`/./health`, `/%2e/health`,
  `/x/../health`, `//api/v1/auth/sign-in`) are deferred until `temporary_iap_members`
  returns to `null` under the retirement procedure (`STY-261` D4).
- **Mid-session defects fixed on `main` (`DEF-085`, `DEF-086`)**: the first Stage 4 apply
  surfaced two live Google Cloud faults — Cloud Armor rejecting RE2 capture groups in
  `hidden_probes` (`DEF-085`, fixed in `76a0c57df`) and `/ready`'s `pg_shdepend` ownership
  check flagging a `cloudsqliamserviceaccount`-owned table inside Cloud SQL's internal
  `cloudsqladmin` database (`DEF-086`, fixed in `63b2282e3`). Both defects were delivered
  through full review and merged cleanly to `main`; the new `build-prod` image of
  `63b2282e3` was verified, Trivy-scanned and copied into `pre-prod`, both tainted Cloud
  Run services were untainted (`deletion_protection = true`), and Stage 4 completed cleanly
  with `0` destroys.
- **Ancestor folder/organisation checks moved to `STY-265` (S2–S3, D15)**: project-scoped
  operator checks for inherited ancestor secret readers, aggregated log sinks, inherited
  IAP accessor or Cloud Run invoker grants and ancestor IAP `allowHttpOptions` settings
  returned `PERMISSION_DENIED` as expected and are moved under D15 to `STY-265` (D7) for
  platform-team confirmation before real data enters `pre-prod`.

### Contract for dependents

- **`main` commits and verified image digest**:
  - Stage 3 (`api-migrate`, `D8` and `D9` proofs) ran on 2026-12-25 from clean `main`
    `8a27d08dd` using the verified `build-prod` image of `45bfe5672`.
  - Stage 4 (services, edge and temporary IAP) ran on 2026-12-29 from clean `main`
    `d989069ce` (carrying `STY-291`, `DEF-085` and `DEF-086`) using the provenance-verified
    and Trivy-scanned `build-prod` image of `63b2282e3` (all seven platform CLIs and
    `DEF-086` included). `bootstrap.sql` and database logins were unchanged since
    `STY-264`'s `cd3c61964`, so D7 did not require repeating Stage 2.
- **Live unknowns answered (`D8`, `D9`, `D10`)**:
  - `D8`: the GCE metadata server strictly narrowed the database OAuth2 token to
    `https://www.googleapis.com/auth/sqlservice.login` (`scope_exact_match: true`, no token
    recorded).
  - `D9`: from the isolated zero-egress subnet, `api:migrate` and diagnostic jobs (running
    the verified image digest with command overrides and deleted immediately after) reached
    Cloud SQL on TCP `5432` and the metadata server (`HTTP 200`), and every external and
    other-VPC address was blocked; both live services applied and run with
    `default_uri_disabled = true` and no launch stage (`defaultUriDisabled = true`,
    `url = None`).
  - `D10`: Certificate Manager global resources and DNS-01 certificates turned `ACTIVE`
    under the UK resource-location policy; `request-logs` accepted
    `request_log_readers = []` (`0` standing `_AllLogs` view bindings) and received both
    `http_load_balancer` and `run.googleapis.com/requests` entries via its project sink
    with no sink-writer grant while `_Default` received `0`; unknown-SNI and no-SNI clients
    were refused during the TLS handshake before any HTTP response; `/health`, `/ready`,
    percent-encoded variants, `%0A`-suffixed forms and `//health` (normalised by the load
    balancer to `/health` before Cloud Armor) returned `404` at Cloud Armor priority `100`
    (confirmed in `request-logs`); `/api/v1/auth/sign-in`, `/api/v1/auth/sign%2Din`,
    `/api/v1/auth/sign-in%0A`, `/api/v1/invitations/lookup` and
    `/api/v1/invitations/lookup%0A` all tripped `429` at their expected Cloud Armor
    priorities; and the post-apply no-op `terraform plan` ran cleanly with the runbook's
    roles alone (showing only Cloud SQL's cosmetic `backup_configuration[0].location` diff
    while automated backups remain off until `STY-266`). The four remaining `D10` raw-path
    probes (`/./health`, `/%2e/health`, `/x/../health`, `//api/v1/auth/sign-in`) returned
    IAP `302` unauthenticated and move under D15 to IAP retirement (`STY-261` D4).
- **Live `pre-prod` state (`STY-261`, `STY-265`)**: `api-migrate`, `roadmaps` and
  `roadmaps-public` all run the verified `63b2282e3` digest (both services single-container
  with `ROADMAPS_ENV` unset); `pre-prod.tfvars.json` is stored in the private config
  bucket; `STY-264`'s clean-empty `europe-west2` baseline backup is intact; `pre-prod`
  holds zero real data, zero tenants, zero users and zero invitations; private evidence
  was staged outside the checkout (`0700`/`0600`) for DHCW's private governance record.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S2 ✅    | Observed live on 2026-12-25 (initial image `45bfe5672`) and repeated on 2026-12-29 (image `63b2282e3` with `DEF-086`) with Phase 1 sign-off confirmed in `identity-threat-model.md` §7 (untouched) and `D6` baseline pre-check verified (two owner-confirmed expired `audit-log-review` bindings removed per Departures). `infra/cloudbuild/provenance-key.json` matched Cloud KMS verbatim; `verify_production_image.py` printed `VERIFIED` for SLSA v1.0 DSSE provenance; fail-closed `scripts/container/trivy-scan.sh` passed (`0` fixable `HIGH`/`CRITICAL`, `0` secrets); `docker buildx imagetools create --prefer-index=false` copied the exact immutable digest into `pre-prod`'s Artifact Registry. The owner created the Internal Google Workspace OAuth client and uploaded `google-client-secret` v1 (`europe-west2`) out of band. `api-migrate` succeeded cleanly (`migrate.done`) over private-IP TCP with `GOOGLE_MANAGED_INTERNAL_CA` `sslmode=verify-ca` and metadata-server IAM OAuth2 tokens (`D8` scope narrowing and `D9` isolated-subnet egress proved live) with zero real data in Cloud SQL.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| S3 ✅    | Observed live on 2026-12-29 under `STY-291` temporary IAP (D12, D15). Both Certificate Manager DNS-01 certificates are `ACTIVE` (`AUTHORIZED`); both hosts redirect HTTP→HTTPS (`301`), serve TLS 1.3 (`TLS_AES_256_GCM_SHA384`) and TLS 1.2 (`ECDHE-RSA-CHACHA20-POLY1305`), and refuse TLS 1.1, unknown SNI and missing SNI during the TLS handshake (`D10`). Both Cloud Run services are single-container with `ROADMAPS_ENV` unset, `defaultUriDisabled = true`, `url = None`, `ingress = internal-and-cloud-load-balancing`, and service-level `roles/run.invoker` granted to the project's IAP service agent alone; all five project/resource-level IAP settings (`project`, `iap_web`, `backend-services`, `editor`, `public-read`) read back empty (`allowHttpOptions` unset at project/backend level; ancestor IAP settings and inherited invoker/accessor grants moved to `STY-265` D7 under D15) and both IAP backend policies matched the approved private allow-list exactly with no condition. Unauthenticated checks confirmed `404` (`deny` policy) for valid SNI with unknown `Host` and IP-literal `Host`, `404` (`prio=100` in `request-logs`) for `/health`, `/ready`, percent-encoded forms, `%0A` forms and `//health` (normalised by the load balancer to `/health`) on both hosts, `302` IAP redirects for anonymous visits, and controlled Cloud Armor `429` bursts across `sign_in` (`sign-in`, `sign%2Din`, `sign-in%0A`, `prio=2000`), `callback` (`prio=2010`), `invitation_lookup` (`lookup`, `lookup%0A`, `prio=2020`) and `public_read` (`prio=3000`). Owner clean-browser checks past IAP confirmed editor `/` (`200`, strict CSP with `frame-ancestors 'none'` and `connect-src 'self'`, `Strict-Transport-Security: max-age=31536000` with no `includeSubDomains`/`preload`), `/api/v1/auth/providers` (`google` only), and public-read unknown-slug `404` (`Cache-Control: no-store`, `Access-Control-Allow-Origin: *`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin`). Both `http_load_balancer` and `run.googleapis.com/requests` (for both `roadmaps` and `roadmaps-public`) were confirmed in `request-logs` (`europe-west2`, 30d) and absent (`0`) from `_Default`. Deferred by owner decisions: anonymous public-read and Cloud CDN backend-config checks (D12) and the four IAP-intercepted `D10` raw-path probes (D15) to IAP retirement (`STY-261` D4); ancestor log-sink, secret-reader, IAP-settings and inherited-grant checks (D15) to `STY-265` (D7). |
| S4 ✅    | Observed live on 2026-12-29 & 2026-12-30 (under D11/D14 empty-project host-isolation exception and D15): every temporary project, service-account and log-view binding removed (`0` conditional bindings remaining on `pre-prod` and `dev`); full after-inventory compared against `STY-264` / `01-precheck` confirmed `14` expected standing project IAM bindings (matching `STY-264` baseline plus `iap.googleapis.com` `DATA_WRITE` audit config, zero project-wide roles on the IAP service agent), `6` service accounts with `0` user-managed keys, default project-only bucket IAM on state and config buckets, `0` bindings on Artifact Registry `roadmaps`, `audit-logs/_AllLogs`, `request-logs/_AllLogs` and Cloud DNS managed zone `roadmaps` (`gcloud dns managed-zones get-iam-policy`), expected Secret Manager IAM and versions (`cloud-sql-server-ca` v1, `google-client-secret` v1), `DISALLOW_DATA_API`, `6` expected SQL users byte-identical (including every `etag`) to `01-precheck` with both runtime logins passing `/ready`'s `LOGIN_IS_SAFE` role-membership check (full `cloudsqlsuperuser` non-change for dormant logins confirmed via `CHO-147` audit-log review and `STY-261` baseline reset), intact `STY-264` baseline backup in `europe-west2`, `2` Cloud Run services (`roadmaps`, `roadmaps-public`) and `1` job (`api-migrate`, `0` leftover diagnostic jobs), `0` Compute VMs, `0` `0.0.0.0/0` VPC routes and zero real data/tenants/users/invitations. Runbook lessons, `Changes made by hand`, `STY-121` D17, `STY-261` D4, `STY-265` D6–D7, `STY-269` and `identity-threat-model.md` evidence rows updated without touching §7. Per D15 (iii), S4's credential-revocation and private temporary-directory/saved-plan deletion clauses, fresh post-revocation inventory diff, `google-client-secret` rotation and `CHO-147` continuous cross-scope audit-log review are verified at the `STY-121` D17 and `STY-265` D6 pre-real-data gate.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
