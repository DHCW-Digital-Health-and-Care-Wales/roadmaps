# STY-159: Scale-to-zero `dev` public-read service and public-site hosting

- **Status**: Placeholder — awaits grilling of `dev` static public-site hosting trade-offs, seed-only startup and multi-service guardrails
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + API + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md)
  (hard),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (hard),
  [STY-157](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-157-unauthenticated-public-read-api-for-published-roadmaps.md)
  (hard),
  [STY-158](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-158-optional-api-data-source-for-the-public-site.md)
  (hard if `dev` serves the built public site; confirmed at grilling)
- **Binding ADRs**: ADR-021, ADR-020 §Decision & §STY-118 amendments, ADR-018 §EPC-023 amendments, ADR-017 §The public read
- **Suggested model**: Opus — multi-service `dev` Terraform, IAP-gated Cloud Run security boundaries, `policy-check` and Cloud Build SLSA deploy updates

## Summary

Adds a second IAP-gated, scale-to-zero (`0..1`) ephemeral Cloud Run service to `dev` that runs the production image in public serving mode with its own deterministically seeded in-memory PostgreSQL sidecar (no mock sign-in, no OAuth or session routes), matching the `dev` editor service's security posture and proving two-service separation ahead of `pre-prod`. Also resolves at grilling whether and how `dev` serves the built static public site behind IAP so staff can browse the API-built site directly in `dev`. Holds fake seeded data only and does not wait on Phase 1 cyber sign-off. May split at grilling.

## Why this is a placeholder

Four design and infrastructure questions need grilling before scenarios are written:

1. **Public-site static hosting in `dev` (pros and cons to weigh at grilling)**:
   - _Option A — Serve the built `apps/public-site` static files from the `dev` public-mode Cloud Run service (behind IAP):_ lets DHCW staff open and inspect the API-built public site at a scale-to-zero `dev` URL and tests static serving in public mode if production later moves off GitHub Pages onto `STY-120`'s public host and CDN. Trade-offs: needs a Cloud Build step that runs a local seeded public-mode API to sync and build the static site (never granting CI IAP access to hosted `dev`), introduces public-site document/asset header tiers and CSP (including Simple Analytics handling) into the API or a static-serving sidecar, and couples static-site builds to container/service deploys.
   - _Option B — Host the built public site in a separate static container/service in `dev`, or keep `dev` Cloud Run to the public-read API alone and prove the built site in CI:_ keeps the production API image free of public-site assets and leaves production free to stay on GitHub Pages with no API static-serving surface for the public site. Trade-offs: either extra `dev` serving plumbing (another container/service to build, attest and guard) or no live browsable `dev` public-site URL for staff review.
2. **Seed-only startup for the `dev` public service**: today `apps/api/tools/dev_start.py` migrates and seeds the in-memory PostgreSQL sidecar and then starts the mock OIDC provider (`dev-oidc`). Public mode has no sign-in (`ADR-020` §STY-118 D3), so the `dev` tools image needs a seed-only start command (verifying how Cloud Run's container `depends_on` startup ordering behaves if the seeding container exits vs stays alive on a minimal `/health` probe).
3. **Multi-service `dev` guardrails, pipeline and bootstrap changes**: `infra/bootstrap/policy-check/policy_check.py` currently asserts exactly one Cloud Run service (`dev`) and checks one IAP target; supporting a second service requires updating `policy-check` to verify a declared list of services, extending `infra/envs/dev/` (`service.tf`, `access.tf`, `containers.json`, `variables.tf`), `deploy-dev` (SLSA verification, container updates and IAP smoke checks for both services), `infra/bootstrap/alerts.tf`, `dev.tfvars` and `docs/operations/google-cloud-hosting.md` (with an operator bootstrap apply).
4. **Public-mode ingress and `Host` allow-list behind IAP**: confirming `tools/dev_ingress` strips IAP identity headers and cookies for the public service without exposing `/__dev-oidc`, and verifying `ROADMAPS_ALLOWED_HOSTS` and open CORS headers behave cleanly under `ROADMAPS_SERVE_MODE=public`.
5. **`ADR-021` amendment**: [ADR-021](../../adr/ADR-021-deployments-run-keyless-in-google-cloud-build-and-cloud-deploy.md) currently describes `dev` as one Cloud Run service scaling to zero; grilling this story records the `ADR-021` amendment (and updates `EPC-023`'s Design bullet 1) for a second scale-to-zero `dev` public service.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once the questions above settle:_

- Seed-only startup mode in `apps/api/tools/` (excluded from the production image, shipped only in the `dev` tools image) that bootstraps, migrates and deterministically seeds the loopback PostgreSQL sidecar with no mock OIDC server.
- Second IAP-gated, `0..1` scale-to-zero Cloud Run service in `infra/envs/dev/` running the production image with `ROADMAPS_SERVE_MODE=public`, its own in-memory PostgreSQL sidecar and an IAP-stripping `ingress` container, plus the grilled static public-site serving approach (if hosted in `dev`, built from a locally seeded API in Cloud Build rather than via CI IAP access).
- Updated `infra/bootstrap/policy-check/` (declared service list), `infra/bootstrap/alerts.tf`, `infra/cloudbuild/deploy-dev.yaml`, `infra/envs/dev/containers.json`, `scripts/container/verify-dev-stack.sh`, Terraform tests and `docs/operations/google-cloud-hosting.md`.

## Decisions

- **D1** (owner, 2026-12-07, skeleton planning Q1 & Q2 → 2a): `dev` public hosting uses a separate IAP-gated scale-to-zero Cloud Run service with its own seeded in-memory PostgreSQL sidecar, over sharing `dev`'s editor service or adding Cloud SQL to `dev`, preserving `ADR-020` (`STY-118` D3) service separation and `ADR-021`'s ephemeral scale-to-zero `dev` model; whether and how `dev` serves the built `apps/public-site` static files stays open for grilling.
