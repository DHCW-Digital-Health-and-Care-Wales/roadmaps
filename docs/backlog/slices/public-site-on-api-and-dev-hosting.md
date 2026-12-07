# Public site on the API and `dev` public hosting

- **Goal**: `apps/public-site` can build from the new unauthenticated public read API as an
  opt-in build-time source alongside Google Sheets (keeping live GitHub Pages on Sheets
  while validating the API data source), and a separate IAP-gated scale-to-zero public
  service in `dev` proves `ROADMAPS_SERVE_MODE=public` and the grilled `dev` public-site
  hosting approach ahead of production cut-over and Google Sheets removal.
- **Status**: Needs grilling — skeleton slice created (2026-12-07) following owner choices
  (1a, 2a, 3c); stories `STY-157`, `STY-158` and `STY-159` and the proposed epic-order
  bypass below await separate grilling
- **Spans**:
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md),
  [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)
- **Binding ADRs**:
  [ADR-008](../../adr/ADR-008-internationalisation-english-and-welsh.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-016](../../adr/ADR-016-one-pnpm-workspace-for-the-editor-public-site-and-api.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-018](../../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md),
  [ADR-021](../../adr/ADR-021-deployments-run-keyless-in-google-cloud-build-and-cloud-deploy.md)

## Already in place

- Production container image with `ROADMAPS_SERVE_MODE=editor|public` scaffolding
  ([STY-118](../_archive/EPC-023-hosting-and-infrastructure-security/STY-118-production-container-image-and-api-static-serving.md))
- Ephemeral IAP-gated scale-to-zero `dev` Cloud Run service, `dev` tools image, Terraform
  modules, keyless Cloud Build `dev` pipeline and `policy-check`
  ([STY-124](../_archive/EPC-023-hosting-and-infrastructure-security/STY-124-dev-api-mode-hosted-mock-oidc-ingress-proxy-and-tools-image.md),
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md))
- `publications` pinning v2 snapshots, atomic save-and-publish and editor API editing parity
  ([STY-140](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-140-publications-schema-publish-unpublish-routines-seeder-and-read-switch.md),
  [STY-148](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md),
  [STY-150](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md))

## Path

Build the unauthenticated public read API first (`STY-157`), then add the opt-in build-time
API sync source and canonical roadmap model in `apps/public-site` alongside Google Sheets
(`STY-158`), and finally add the separate IAP-gated scale-to-zero `dev` public service and
grilled `dev` public-site hosting (`STY-159`, following
[EPC-023's delivery notes](../EPC-023-hosting-and-infrastructure-security/delivery-notes.md)
and [Google Cloud hosting](../../operations/google-cloud-hosting.md)). Stories may split
further when grilled.

| Step | Epic                                                                                   | Story                                                                                                                                          | Scope to cover                                                                                                                                                |
| ---- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md) | [STY-157](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-157-unauthenticated-public-read-api-for-published-roadmaps.md) | Unauthenticated public read API under `ROADMAPS_SERVE_MODE=public` serving current publications with live tenant lists, open CORS and OGL v3.0 attribution    |
| 2    | [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md) | [STY-158](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-158-optional-api-data-source-for-the-public-site.md)           | Optional build-time API sync beside Google Sheets (Sheets default), adopting the API's roadmap/outline shape and proving the API-built public site in CI      |
| 3    | [EPC-023](../EPC-023-hosting-and-infrastructure-security/README.md)                    | [STY-159](../EPC-023-hosting-and-infrastructure-security/STY-159-dev-scale-to-zero-public-read-service-and-public-site-hosting.md)             | Separate IAP-gated `0..1` `dev` public-mode Cloud Run service with seeded PostgreSQL sidecar, multi-service `policy-check`/deploy and grilled `dev` site host |

## Bypassed by this slice

_Awaiting owner acceptance during grilling:_

- **Epic-order bypass (proposed)**: starts `EPC-028`'s public read API and optional
  public-site API sync (`STY-157`, `STY-158`) ahead of remaining `EPC-024` (`STY-104`),
  `EPC-025` (`STY-094`, `STY-110`–`STY-114`), non-MVP `EPC-026`/`EPC-027` stories and
  `EPC-023`'s `pre-prod`/`prod` edge and promotion (`STY-120`–`STY-122`, which wait on
  Phase 1 cyber sign-off, DNS ownership and org-policy confirmation). `EPC-023`'s
  `STY-159` depends on `STY-157` (and conditionally `STY-158`), so starting `STY-159`
  ahead of `STY-120`–`STY-122` relies on this bypass too. None of the bypassed work is a
  technical prerequisite for validating the public read API and public site locally, in CI
  and in fake-data `dev`.
- **Remaining `EPC-028` cut-over work (kept for later)**: Google Sheets quarantine import,
  Microsoft Entra ID spike/linking and Google sign-in retirement, penetration test,
  production switch-over and removal of Sheets code and adapters.

## Points to settle when grilling

- **Owner acceptance of the proposed epic-order bypass** above.
- **[STY-157](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-157-unauthenticated-public-read-api-for-published-roadmaps.md)**:
  API shape and granularity (bulk tenant snapshot JSON vs per-roadmap REST endpoints or
  both), URL layout, caching/ETag and open CORS headers, OGL v3.0 attribution, and
  unauthenticated tenant lookup (`ADR-015` amendment) and database role.
- **[STY-158](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-158-optional-api-data-source-for-the-public-site.md)**:
  build-time source selector (`ROADMAPS_SOURCE=sheets|api`) and fetch safety bounds,
  adopting independent `{ en, cy }` details outlines now for clean Sheets removal,
  single-tenant vs multi-tenant URL addressing for MVP, publish freshness and
  unpublish/redaction take-down latency (alongside
  [DEF-058](../defects/DEF-058-api-mode-says-the-public-site-shows-a-publish-after-its-next-nightly-update.md)),
  and production static hosting boundary (GitHub Pages vs `STY-120`'s public host/CDN).
- **[STY-159](../EPC-023-hosting-and-infrastructure-security/STY-159-dev-scale-to-zero-public-read-service-and-public-site-hosting.md)**:
  pros and cons of serving the built static `apps/public-site` bundle alongside the `dev`
  public-mode Cloud Run service (behind IAP, as a `dev`-only artifact) vs separate static
  serving vs API-only in `dev` + CI-built site; seed-only sidecar startup without
  `dev-oidc`; multi-service `policy-check` (including IAP `allow_http_options` off),
  `deploy-dev`, alert and bootstrap runbook updates; and `ADR-021` (plus any
  `ADR-019`/`ADR-020`) amendments.
