# STY-120: Custom domain, HTTPS load balancer, Cloud Armor rate limits and public-read CDN

- **Status**: Placeholder — waits on `STY-119`, DHCW DNS ownership for the editor's custom
  domain, and DHCW's pattern for public Cloud Run backends under
  `constraints/iam.allowedPolicyMemberDomains`
- **Type**: Feature + Docs
- **Area**: Infrastructure
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: [STY-119](STY-119-terraform-foundation-and-cloud-build-dev-pipeline.md) (hard)
- **Binding ADRs**: ADR-015 Option 2, ADR-016, ADR-017, ADR-020
- **Suggested model**: Opus — edge security architecture, Cloud Armor rate limits, host
  routing and CDN invalidation

## Summary

Adds the edge security layer that ADR-016 and ADR-020 require before any environment holds
real data (`pre-prod` and `prod`): the editor's custom domain with a Google-managed TLS
1.2+ certificate, an External HTTPS Load Balancer routing the editor host and public-read
host with no default backend (and Cloud Run `*.run.app` addresses disabled), Cloud Armor
per-address rate limits on sign-in and public-read routes, and Cloud CDN caching with
invalidation for the public-read host. Leaves `dev` on IAM-protected Cloud Run without a
load balancer.

## Why this is a placeholder

Four inputs must be confirmed before grilling scenarios:

1. **Custom domain & DNS ownership**: the registrable domain or subdomain for the editor
   and public read API, who controls its DNS (CAA records, DNSSEC, certificate validation),
   and whether HSTS preload applies.
2. **`constraints/iam.allowedPolicyMemberDomains` exception pattern**: DHCW's org policy
   currently blocks `allUsers` on `roles/run.invoker` (`EPC-023` F4). Platform confirmation
   is needed on how public/browser-facing Cloud Run backends behind an External HTTPS Load
   Balancer are authorised (e.g. a tag-based conditional org-policy exception on
   `allowedPolicyMemberDomains`, or Cloud Run's `invoker_iam_disabled` where org policy
   permits, paired with Cloud Run ingress restricted to `Internal and Cloud Load Balancing`
   and `default_uri_disabled = true`, or a dedicated internet-facing folder).
3. **Cloud Armor scope**: whether preconfigured WAF rules or Adaptive Protection are
   proportionate for this JSON API alongside per-address rate limits (note: concrete
   rate-limit thresholds stay in DHCW's private governance record and untracked runtime
   config, never in this public repository).
4. **Where the edge is first proven**: `dev` has no load balancer and `pre-prod` arrives in
   `STY-121`, which depends on this story, so the owner chooses whether this story applies
   the edge to fake-data `dev` or creates `pre-prod` (holding no real data) to prove it.
   On `dev` the edge keeps its no-public-endpoint rule (IAP at the load balancer, the
   invoker check on), so it cannot prove the public read or anonymous rate limits; on
   `pre-prod`, Phase 1 sign-off comes before its first exposure.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once the inputs above settle:_

- Reusable Terraform edge module (`infra/modules/edge/`): Global External Application Load
  Balancer, Google-managed TLS 1.2+ modern SSL policy, HTTP-to-HTTPS redirect, host-based
  URL map naming only the editor host and public-read host with no default backend, and
  blocking direct public routing to `/health` and `/ready` if decided in `STY-118` Q2.
- Cloud Run ingress tightened to internal + load balancing and default `*.run.app` URLs
  disabled once fronted by the load balancer (ADR-020).
- Cloud Armor security policy with per-address rate limits on `/api/v1/auth/*` and the
  public-read host plus a global per-address ceiling and request logging enabled (restricted
  access per ADR-018, since OIDC callback URLs carry single-use `code` and `state`).
- Cloud CDN on the public-read backend caching published roadmaps, with cache invalidation
  wired for publish, unpublish, redaction and tenant-list changes (ADR-015 Option 2).
- Egress decision recorded (VPC routing to pinned Google/Microsoft endpoints vs accepted
  risk).
