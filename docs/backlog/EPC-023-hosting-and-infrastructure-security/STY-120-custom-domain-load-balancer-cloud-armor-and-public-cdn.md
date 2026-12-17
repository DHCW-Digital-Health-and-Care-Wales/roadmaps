# STY-120: Custom domain, HTTPS load balancer, Cloud Armor rate limits and public-read CDN

- **Status**: Placeholder — DNS delegation split to `STY-240`; awaits edge backend-auth
  and Cloud Armor decisions plus owner's §7 Phase 1 sign-off entry (D2)
- **Type**: Feature + Docs
- **Area**: Infrastructure
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md) (hard),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (hard),
  [STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md) (hard — delegated
  Cloud DNS zones provisioned and external `NS` delegation submitted)
- **Binding ADRs**: ADR-021, ADR-018 §EPC-023 amendments, ADR-015 Option 2, ADR-016,
  ADR-017 §CHO-049 amendments, ADR-020
- **Suggested model**: Opus — private Cloud SQL with IAM auth, edge security architecture,
  Cloud Armor rate limits, host routing and CDN invalidation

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
balancer. Split into code, Terraform/CI and live-proof stories once grilling finishes (D3).

## Why this is a placeholder

Two external inputs remain to settle before splitting into `Proposed` stories (D3):

1. ~~**Custom domain & DNS ownership**~~ — settled in D4 and split to
   [STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md): a single
   delegated Cloud DNS zone in `prod` delegating a child zone to `pre-prod`, three-origin
   subdomain model (public site apex, dedicated editor+API host, dedicated public-read API
   host), Certificate Manager DNS-01 TLS certificates, and HSTS kept at `max-age=31536000`
   (no `includeSubDomains`/`preload` on the shared parent registrable domain).
2. **`constraints/iam.allowedPolicyMemberDomains` exception pattern**: DHCW's org policy
   currently blocks `allUsers` on `roles/run.invoker` (`EPC-023` F4). Grilling confirms
   DHCW's approved pattern for browser-facing Cloud Run backends behind the External HTTPS
   Load Balancer (e.g. Cloud Run's `invoker_iam_disabled = true` where org policy permits,
   paired with `INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER` and `default_uri_disabled = true`,
   versus a tag-based conditional exception on `allowedPolicyMemberDomains`).
3. **Cloud Armor scope**: whether preconfigured WAF rules or Adaptive Protection are
   proportionate for this JSON API alongside per-address rate limits (note: concrete
   rate-limit thresholds stay in DHCW's private governance record and untracked runtime
   config, never in this public repository).

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once the inputs above settle:_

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
  wired for publish, unpublish, redaction and tenant-list changes (ADR-015 Option 2).
- Egress decision recorded (VPC routing to pinned Google/Microsoft endpoints vs accepted
  risk).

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
  [STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md); `STY-120` owns
  verifying external `NS` publication (`dig +trace`) before its live `pre-prod` proof and
  provisioning `pre-prod`'s DNS-01 authorisation `CNAME` and `A` records in `STY-240`'s
  `pre-prod` zone.
