# STY-257: Reusable edge Terraform module — HTTPS load balancer, DNS-01 TLS, Cloud Armor, CDN and restricted request logs

- **Status**: Proposed — split from `STY-120` (D3, D4, D6, D7, D10, D12, D14–D16) after Round 1–2 grilling with Opus
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-256](../_archive/EPC-023-hosting-and-infrastructure-security/STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md) (hard)
- **Binding ADRs**: ADR-016, ADR-018, ADR-020 §STY-120 amendments, ADR-021 §STY-120 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Adds the reusable edge Terraform module (`infra/modules/edge/`) and wires it into
`pre-prod`: IPv4 Global External Application Load Balancer, Certificate Manager DNS-01
TLS 1.2+ certificates and Cloud DNS records in `STY-240`'s delegated zone, host-based
routing with a catch-all `404` backend and `/health`/`/ready` blocks, Cloud Armor
decoded-path per-IP rate limits (with concrete thresholds strictly in untracked private
config), Cloud CDN caching for the public-read host, and a restricted `europe-west2` log
bucket capturing both load-balancer and Cloud Run request logs outside `_Default`. Runs
zero live GCP changes; live proof is `STY-258`.

## Scope

New reusable `infra/modules/edge/` module, edge wiring in `infra/envs/pre-prod/` (gated on
`service_image` being set), mocked `terraform test` suites, OWASP ASVS / API Security Top
10 / NCSC TLS mapping in the hosting runbook (plus manual emergency CDN invalidation and
virtual-patch WAF notes).

## Acceptance criteria

### S1: External HTTPS Load Balancer, Certificate Manager DNS-01 and delegated Cloud DNS records (STY-120 D4, D6)

**Given** `infra/modules/edge/` supplied with private hostnames and `STY-240`'s Cloud DNS
zone name
**When** `infra/ci/verify.sh` runs
**Then** the module provisions a global static IPv4 address (no IPv6 `AAAA` record,
matching D4's `A` records), Certificate Manager DNS-01 authorisations and Google-managed
certificates for the editor host and public-read host, matching `_acme-challenge` `CNAME`
and `A` record sets in `STY-240`'s delegated Cloud DNS zone (leaving the delegated apex
unassigned until `EPC-028`), an HTTP-to-HTTPS redirect proxy, and an HTTPS proxy bound to
a modern TLS 1.2+ SSL policy aligned with NCSC TLS guidance.

### S2: Host-based URL map isolates editor and public hosts, blocks probes and rejects unknown hosts (STY-120 D10)

**Given** `infra/modules/edge/`'s URL map and backend services
**When** `infra/ci/verify.sh` runs
**Then** the URL map routes only the named editor host to the editor Serverless NEG and
the named public-read host to the public-read Serverless NEG
**And** its default backend is a separate `deny` backend service pointing at the
public-read NEG under a Cloud Armor policy whose default rule is enforcing `deny(404)`
(`preview = false`, so unknown hosts return `404` at the edge, and still fail the API's
`Host` allow-list even if Cloud Armor is detached)
**And** both editor and public backend Cloud Armor policies place `deny(404)` rules
matching `request.path.urlDecode()` for `/health` and `/ready` ahead of every rate-limit
rule (`STY-118` D2).

### S3: Cloud Armor enforces decoded-path per-IP rate limits with private thresholds and no ModSecurity body WAF (STY-120 D6, D12, D15)

**Given** `infra/modules/edge/`'s Cloud Armor security policies
**When** `infra/ci/verify.sh` and `pnpm repo:test` run
**Then** the editor backend policy enforces per-`IP` (`enforce_on_key = "IP"`, never
`XFF_IP`) `throttle` rules (avoiding shared corporate NAT lockouts) matched via
`request.path.urlDecode()` on `/api/v1/auth/sign-in`, `/api/v1/auth/callback/` prefix,
`/api/v1/invitations/lookup` (`TM-36`), plus a global per-`IP` ceiling covering
`/api/v1/auth/providers`, `/me` and all other routes
**And** the public-read backend policy enforces a per-`IP` origin rate limit (evaluating
on Cloud CDN cache misses, `STY-120` D15)
**And** every concrete threshold and interval is supplied solely through private untracked
variables with zero thresholds committed to the repository, and no preconfigured
ModSecurity WAF rules are enabled by default (with an optional variable/documented hook
for an emergency virtual-patch rule in the runbook).

### S4: Cloud CDN caches public reads for 5 minutes with zero stale-serving and query-string normalisation (STY-120 D7)

**Given** the public-read backend service in `infra/modules/edge/`
**When** `infra/ci/verify.sh` runs
**Then** Cloud CDN is enabled with `cache_mode = "USE_ORIGIN_HEADERS"`,
`serve_while_stale = 0` (overriding Google's 86,400 s default), and cache-key policy
excluding query strings (`include_query_string = false`), with no runtime invalidation
wiring in the API.

### S5: Both Load Balancer and Cloud Run request logs route to a restricted `europe-west2` bucket excluded from `_Default` (STY-120 D14)

**Given** `infra/modules/edge/` and `infra/envs/pre-prod/`
**When** `infra/ci/verify.sh` runs
**Then** Load Balancer backend request logging is enabled (`sample_rate = 1.0`) and Cloud
Logging sinks route both Load Balancer HTTP request logs and Cloud Run
`run.googleapis.com/requests` logs (both of which record OIDC callback `code` and `state`
plus client IPs) to a dedicated `europe-west2` log bucket with 30-day unlocked retention
and restricted reader IAM, with matching exclusion filters on `_Default` so neither log
stream lands in `_Default`
**And** `docs/operations/google-cloud-hosting.md` documents the OWASP ASVS / API Security
Top 10 / NCSC TLS control mapping, the manual `gcloud compute url-maps invalidate-cdn-cache`
emergency redaction command purging `/*` on the public-read host (so percent-encoded path
variants cannot survive, while noting it does not clear end-user browser caches), and
emergency virtual-patch WAF procedure.

## Tests

- Mocked `terraform test` suites in `infra/modules/edge/tests/` and
  `infra/envs/pre-prod/tests/` covering input validation (rejecting non-positive or missing
  rate-limit thresholds, invalid hosts, wildcard hosts), enforcing (`preview = false`)
  default `deny(404)` catch-all attachment, decoded-path rule priority ordering (`/health`
  & `/ready` ahead of throttles), `serve_while_stale = 0` +
  `include_query_string = false`, and log-sink + `_Default` exclusion pairing.
- `pnpm infra:verify`, `pnpm repo:test` (including public-identifier / zero-threshold
  hygiene checks) and `pnpm test:docs`.

## Decisions

- **D1** (owner, 2026-12-21, `STY-120` D6, D12, D14, D15, Opus consulted): decoded-path
  per-`IP` `throttle` rules on the editor (shared corporate NAT), IPv4-only, OWASP ASVS /
  API Top 10 / NCSC TLS mapped without preconfigured ModSecurity rules, CDN cache hits
  bypassing backend rate limits accepted, and both LB + Cloud Run request logs routed to a
  restricted 30-day unlocked `europe-west2` bucket excluded from `_Default`.
- **D2** (owner, 2026-12-21, `STY-120` D7, Opus consulted): Cloud CDN `USE_ORIGIN_HEADERS`
  with existing `max-age=300`, `serve_while_stale = 0`, query string excluded, no `ETag`,
  and no runtime API invalidation.
- **D3** (agent, 2026-12-21, `STY-120` D10, Opus consulted): use a separate `deny` backend
  service on the public-read NEG with a Cloud Armor default `deny(404)` policy as the URL
  map's default backend (over an empty backend service whose Cloud Armor behaviour is
  undocumented).

## Out of scope

- External `NS` propagation check (`STY-264`), and live edge apply and proof (`STY-258`).
- `prod` edge instantiation (`STY-121`) and public site apex cut-over (`EPC-028`).
- 2-year security-event export and final request-log retention assessment (`STY-267`), and
  alerting on Cloud Armor denials / 429 spikes (`STY-268`).
