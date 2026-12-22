# STY-120: Custom domain, HTTPS load balancer, Cloud Armor rate limits and public-read CDN

- **Status**: Superseded — DNS delegation split to `STY-240` (Done) and remaining scope
  split into `STY-254`–`STY-258` by owner decision on 2026-12-21 (D16)
- **Type**: Feature + Docs
- **Area**: Infrastructure
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md) (hard),
  [STY-126](STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (hard),
  [STY-240](STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md) (hard — delegated
  Cloud DNS zones provisioned and external `NS` delegation submitted)
- **Binding ADRs**: ADR-021, ADR-018 §EPC-023 amendments, ADR-015 Option 2, ADR-016,
  ADR-017 §CHO-049 amendments, ADR-020

## Summary

Adds the edge security layer that ADR-016 and ADR-020 require before any environment holds
real data (`pre-prod` and `prod`): the editor's custom domain with a Google-managed TLS
1.2+ certificate, an External HTTPS Load Balancer routing the editor host and public-read
host with no default backend (and Cloud Run `*.run.app` addresses disabled), Cloud Armor
per-address rate limits on sign-in and public-read routes, and Cloud CDN caching with
invalidation for the public-read host. Provisions the `pre-prod` environment stack,
holding no real data, with the first hosted Cloud SQL, private network and migration job
(`dev` is ephemeral, `STY-119` D7), and proves the edge there first (D1); `STY-121` adds
`prod`, promotion and sign-in. Leaves `dev` on IAP-protected Cloud Run without a load
balancer. Split into five `Proposed` stories (`STY-254`–`STY-258`) once grilling finished
(D3, D16).

## Why this is a placeholder

All three external inputs are now settled (D4, D5, D6, D12) and split into `STY-240`
(Done) and `STY-254`–`STY-258` (`Proposed`, D16):

1. ~~**Custom domain & DNS ownership**~~ — settled in D4 and split to
   [STY-240](STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md): a single
   delegated Cloud DNS zone in `prod` delegating a child zone to `pre-prod`, three-origin
   subdomain model (public site apex, dedicated editor+API host, dedicated public-read API
   host), Certificate Manager DNS-01 TLS certificates, and HSTS kept at `max-age=31536000`
   (no `includeSubDomains`/`preload` on the shared parent registrable domain).
2. ~~**`constraints/iam.allowedPolicyMemberDomains` exception pattern**~~ — settled in D5:
   `invoker_iam_disabled = true` paired with `INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER`,
   `default_uri_disabled = true`, `constraints/run.allowedIngress` =
   `internal-and-cloud-load-balancing`, and per-environment `infra/org-policies.json`
   keeping `constraints/run.managed.requireInvokerIam` on `dev` alone.
3. ~~**Cloud Armor scope**~~ — settled in D6, D12 and D15: decoded-path per-`IP`
   `throttle` rate limits (concrete thresholds strictly in untracked private config),
   OWASP ASVS / API Security Top 10 / NCSC TLS mapped without preconfigured ModSecurity
   WAF rules, IPv4-only, and both Load Balancer and Cloud Run request logs routed to a
   restricted `europe-west2` bucket excluded from `_Default` (D14).

## Rough shape of the work

_Historical candidate scope from before grilling; superseded by
[STY-254](../../EPC-023-hosting-and-infrastructure-security/STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md)–[STY-258](../../EPC-023-hosting-and-infrastructure-security/STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md):_

- `infra/envs/pre-prod/`, holding no real data (skipping bootstrap step 4's bucket
  creation where `STY-240` already created `$PROJECT_ID-bootstrap-state`), with the modules
  `dev` does not need:
  a standalone VPC, subnet and Private Service Access (`STY-119` D4); private-IP Cloud SQL
  PostgreSQL 18 (SSL required, IAM database authentication, `bootstrap.sql` run once
  under the Cloud SQL administrator, whose holder and audit trail the runbook names, and
  connector/wait deadlines per ADR-017 _CHO-049 amendments_); the API runtime and
  migration SAs, whose IAM database logins hold `roadmaps_app` and `roadmaps_migrator`;
  the `api:migrate` Cloud Run job before each revision takes traffic; and Cloud Run on the
  VPC.
- A Terraform check, first on this stack, that fails on `ROADMAPS_ENV` other than
  `production` or unset, on `ROADMAPS_LOCAL_MOCK_OIDC_URL`, and on more than one container
  (ADR-018 _EPC-023 amendments_). The API refuses to start on Cloud Run without the
  `ROADMAPS_GOOGLE_*` settings, so grilling settles how `pre-prod`'s API first starts here
  before `STY-121`'s Google client (for example, by provisioning `pre-prod`'s client here
  once Phase 1 is signed off), never by `ROADMAPS_ENV=dev`.
- Reusable Terraform edge module (`infra/modules/edge/`): Global External Application Load
  Balancer, Certificate Manager DNS-01 Google-managed TLS 1.2+ certificates (authorisation
  `CNAME` and `A` records managed in `STY-240`'s delegated Cloud DNS zone, verifying
  external `NS` publication via `dig +trace` before live `pre-prod` proof), modern SSL
  policy, HTTP-to-HTTPS redirect, host-based URL map naming only the editor host and
  public-read host (backed by two separate Cloud Run services per `STY-118` D3; the
  delegated apex stays reserved for the public site until `EPC-028` cut-over) with no
  default backend, blocking direct public routing to `/health` and `/ready` (`STY-118` D2),
  and keeping HSTS at `max-age=31536000` without `includeSubDomains` or `preload` (D4,
  `ADR-020` _STY-120 amendments_; also update the stale "until `STY-120`" HSTS comment in
  `apps/api/src/roadmaps_api/middleware.py` in `STY-120`'s API story).
- Cloud Run ingress tightened to internal + load balancing and default `*.run.app` URLs
  disabled once fronted by the load balancer (ADR-020).
- Cloud Armor security policy with per-address rate limits on the sign-in start and
  callback routes (`POST /api/v1/auth/sign-in` and `GET /api/v1/auth/callback/*` — keeping
  `GET /api/v1/auth/providers`, which every editor load calls beside `/me` per `STY-123` /
  `STY-118` D5, under the global ceiling only), the public invitation lookup
  (`POST /api/v1/invitations/lookup`, `STY-172`, `TM-36`), and the public-read host, plus
  a global per-address ceiling and request logging enabled (restricted access per ADR-018,
  since OIDC callback URLs carry single-use `code` and `state`).
- Cloud CDN on the public-read backend caching published roadmaps, with cache invalidation
  wired for publish, unpublish, redaction and tenant-list changes (ADR-015 Option 2) —
  reversed to 5-minute TTL only with `serve_while_stale = 0` and manual emergency
  invalidation in D7.
- Egress decision recorded (VPC routing to pinned Google/Microsoft endpoints vs accepted
  risk) — settled in D13.

## Decisions

- **D1** (owner, 2026-12-02): where the edge is first applied and proven → `pre-prod`,
  which this story creates holding no real data, over fake-data `dev`, whose
  no-public-endpoint rule could not prove the public read or anonymous rate limits; Phase 1
  sign-off comes before the `pre-prod` edge is first exposed (ADR-018).
- **D2** (owner, 2026-12-02, refining D1): Phase 1 sign-off comes before `pre-prod`'s first
  API deployment (its Cloud Run service, `api:migrate` job or any revision), not only
  before its edge is exposed (`identity-threat-model.md` §7, `STY-119` D10). Before
  sign-off this story may apply only infrastructure that runs no API code.
- **D3** (owner, 2026-12-17, grilling Q1): split `STY-120` along the code → Terraform/CI →
  live `pre-prod` bootstrap and edge-proof seam (mirroring `STY-124`–`STY-126`). Owner
  noted Phase 1 cyber security sign-off on 2026-12-15; `D2`'s gate stays closed until the
  owner updates `docs/analysis/identity-threat-model.md` §7 with status, disposition, date
  and reviewed revision.
- **D4** (owner, 2026-12-17, grilling Q2): three-origin subdomain model under a single
  delegated subdomain of the shared parent registrable domain (`prod` Cloud DNS owns the
  delegated root zone and delegates a child zone to `pre-prod` Cloud DNS; TLS via
  Certificate Manager DNS-01; HSTS remains `max-age=31536000` without `includeSubDomains`
  or `preload`, amending `ADR-020`). Initial Cloud DNS zone provisioning split out to
  [STY-240](STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md); `STY-120` owns
  verifying external `NS` publication (`dig +trace`) before its live `pre-prod` proof and
  provisioning `pre-prod`'s DNS-01 authorisation `CNAME` and `A` records in `STY-240`'s
  `pre-prod` zone.
- **D5** (owner, 2026-12-21, grilling Round 1 Q1, Opus consulted): Cloud Run backend-auth
  pattern under `constraints/iam.allowedPolicyMemberDomains` → `invoker_iam_disabled = true`
  on `pre-prod` and `prod`'s LB-fronted Cloud Run services (keeping
  `iam.allowedPolicyMemberDomains` intact everywhere with zero `allUsers` exceptions),
  paired with `INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER`, `default_uri_disabled = true`, and
  requesting DHCW org-policy admins enforce `constraints/run.allowedIngress` =
  `internal-and-cloud-load-balancing` on `pre-prod` and `prod`; split
  `infra/org-policies.json` per environment so `constraints/run.managed.requireInvokerIam`
  stays `dev`-only (not a waiver, preserving `STY-121` D6), checking `pre-prod`'s live
  effective policies before writing Terraform.
- **D6** (owner, 2026-12-21, grilling Round 1 Q2, Opus consulted): Cloud Armor baseline →
  per-address rate limits with `request.path.urlDecode()`, keyed on `IP` (never `XFF_IP`),
  `throttle` (not `rate_based_ban`) on the editor host (owner confirmed DHCW staff likely
  share corporate NAT egress IPs), IPv4-only matching D4's `A` records, and edge request
  logs routed to a restricted `europe-west2` bucket excluded from `_Default` in `STY-120`
  (OWASP/standards protocol-rule preview nuance settled in Round 2, D12).
- **D7** (owner, 2026-12-21, grilling Round 1 Q3, Opus consulted): public-read Cloud CDN →
  `USE_ORIGIN_HEADERS` keeping existing `Cache-Control: public, max-age=300` (5-minute
  window already accepted in `ADR-020` _STY-157 amendments_), `serve_while_stale = 0`
  (overriding Google's 86,400 s default), query strings excluded from the cache key, no
  `ETag` (closing `ADR-020`'s deferral), and no runtime `invalidateCache` calls from the
  editor API (reversing `STY-120`'s rough shape and `EPC-023` _The edge_ "purged on
  publish"); document manual `gcloud compute url-maps invalidate-cdn-cache` in the runbook
  for emergency PII redaction.
- **D8** (owner, 2026-12-21, grilling Round 1 Q4, Opus consulted): first `pre-prod` editor
  start → once the owner enters the 2026-12-15 Phase 1 sign-off row in
  `docs/analysis/identity-threat-model.md` §7 (owner confirmed nothing since 2026-12-15
  reopens Phase 1), provision `pre-prod`'s real Internal DHCW Google Workspace OAuth client
  and `europe-west2` Secret Manager secret in `STY-120` (out of band, per-secret IAM to
  `pre-prod`'s editor runtime SA only, bringing Secret Manager Data Access audit logs and
  rotation runbook forward from `STY-121`), while keeping `pre-prod` free of invitations
  and real user data until `STY-122`.
- **D9** (owner, 2026-12-21, grilling Round 1 Q5, Opus consulted): `pre-prod` Cloud SQL
  PostgreSQL 18 sizing → explicit `edition = "ENTERPRISE"` (avoiding PG16+'s
  `ENTERPRISE_PLUS` default), smallest dedicated-core tier (`db-custom-1-3840`, avoiding
  shared-core IAM-login latency against `database.py`'s 2 s deadline), `ZONAL` in `STY-120`
  (HA/PITR/restore drill in `STY-121`).
- **D10** (agent, 2026-12-21, Round 1–2 technical design, Opus consulted): Cloud SQL
  Private IP + IAM database auth in the single container uses direct Private-IP TCP with
  `psycopg` 3, `GOOGLE_MANAGED_INTERNAL_CA` + `sslmode=verify-ca` (per-instance 10-year
  CA mounted via a standard Secret Manager volume with `user_managed` replication
  exclusively in `europe-west2` — never a regional secret, which Cloud Run does not
  support) and short-lived IAM OAuth2
  tokens from `169.254.169.254` via stdlib `urllib.request` with `ProxyHandler({})` in one
  shared SQLAlchemy `do_connect` hook across API, `migrate` and `purge` (derived when on
  Cloud Run with a non-loopback DB host, zero new `ROADMAPS_*` variables, exact
  `{sslmode, sslrootcert}` query allow-list, refusing missing TLS args, embedded passwords
  and `PGHOSTADDR`/`PGSERVICE`, raising `psycopg.OperationalError` on token failure so
  `/ready` returns `503`), plus wider startup probe (`timeout_seconds = 3`,
  `period_seconds = 5`, `failure_threshold = 48`), bounded connect retry in CLI jobs only,
  `migration_image`-before-`service_image` apply-order guards pinned to `pre-prod`'s own
  registry, enforcing catch-all `deny(404)` backend service on the `roadmaps-public` NEG,
  and copying the provenance-verified, Trivy-scanned digest into `pre-prod`'s own
  `--immutable-tags` Artifact Registry repo rather than granting cross-project pull access
  on `dev`'s repo.
- **D11** (owner, 2026-12-21, grilling Round 2 Q1, Opus consulted): `bootstrap.sql`
  execution on private-IP-only Cloud SQL → try passwordless IAM first via Cloud SQL Data
  API (`--auto-iam-authn`) as a temporary operator `CLOUD_IAM_USER` granted
  `cloudsqlsuperuser` (`SET ROLE cloudsqlsuperuser`, small tested transitive-runner
  exemption in `bootstrap.sql`, temporary IAM DB user deleted and Data API disabled
  immediately afterwards); fallback to built-in `postgres` with an ephemeral rotated
  Secret Manager password (deleted immediately after) only if live proof shows
  `cloudsqlsuperuser` lacks `CREATEROLE`/`CREATEDB` or Data API rejects the script;
  temporary private-IP VM over IAP TCP tunnel only if DHCW blocks the Data API.
- **D12** (owner, 2026-12-21, grilling Round 2 Q2, Opus consulted): OWASP and NCSC
  standards at the edge → map OWASP ASVS, OWASP API Security Top 10 and NCSC TLS guidance
  explicitly to our code and edge controls with no preconfigured ModSecurity WAF rules
  (avoiding `methodenforcement` rejecting `PUT`/`PATCH`/`DELETE` and `protocolattack`
  body-inspection false positives on bilingual JSON), noting in the runbook that
  `infra/modules/edge/` accepts an emergency virtual-patch WAF rule if ever needed.
- **D13** (owner, 2026-12-21, grilling Round 2 Q3, Opus consulted): VPC egress posture →
  `roadmaps-public` and `api:migrate` run on their own subnet with Direct VPC Egress
  `ALL_TRAFFIC`, no Cloud NAT, Private Google Access OFF and a VPC firewall allowing only
  `tcp:5432` to the Cloud SQL PSA range (zero internet egress; metadata-server IP
  reachability verified live); `roadmaps` (editor) stays on `PRIVATE_RANGES_ONLY` with
  unrestricted outbound internet egress accepted as a named residual risk, revisiting
  destination-pinned egress (Cloud NGFW Standard FQDN rules + Cloud NAT) before any
  environment (`pre-prod` or `prod`) holds real data or when Entra is added.
- **D14** (owner, 2026-12-21, grilling Round 2 Q4, Opus consulted): restricted request-log
  bucket → route both Load Balancer request logs and Cloud Run
  `run.googleapis.com/requests` logs (both log OIDC callback `code`/`state`) to a single
  restricted `europe-west2` log bucket excluded from `_Default` with 30-day unlocked
  retention in `STY-120`; add a note in `STY-122` to reconsider whether raw IP/callback
  request logs should keep a shorter retention window rather than joining ADR-018's
  2-year security-event export.
- **D15** (owner, 2026-12-21, grilling Round 2 Q5, Opus consulted): accept that Cloud
  Armor backend security policies evaluate only on Cloud CDN cache misses (origin
  protection), letting Cloud CDN absorb cached public-read bursts at Google's edge
  without throttling shared corporate NAT readers.
- **D16** (owner, 2026-12-21, grilling Round 2, refining D3): split `STY-120` into five
  `Proposed` stories superseding `STY-120`:
  [STY-254](../../EPC-023-hosting-and-infrastructure-security/STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md),
  [STY-255](../../EPC-023-hosting-and-infrastructure-security/STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md),
  [STY-256](../../EPC-023-hosting-and-infrastructure-security/STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md),
  [STY-257](../../EPC-023-hosting-and-infrastructure-security/STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md)
  and
  [STY-258](../../EPC-023-hosting-and-infrastructure-security/STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md).
